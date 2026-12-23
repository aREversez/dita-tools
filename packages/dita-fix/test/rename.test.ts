import * as assert from 'node:assert';
import fs, { existsSync, symlinkSync, writeFileSync, type PathOrFileDescriptor } from 'node:fs';
import { mock } from 'node:test';
import { basename, dirname, join } from 'node:path';
import { writePlan } from '../src/apply';
import { planLinks } from '../src/links';
import { planRename } from '../src/rename';
import { resolveScope } from '../src/scope';
import { loadConfig } from '../src/config';
import { MAP_HEAD, map, project, read, scopeOf, topic } from './helpers';

const rename = (dir: string, from: string, to: string): ReturnType<typeof planRename> => planRename(scopeOf(dir), join(dir, from), join(dir, to), dir);

/** Whether a write to `path` is writing the sibling temporary file that replaces `target`. */
const temporaryOf = (path: PathOrFileDescriptor, target: string): boolean =>
  typeof path === 'string' && dirname(path) === dirname(target) && basename(path).startsWith(`.${basename(target)}.dita-refactor-`);

describe('renaming a file', () => {
  const files = (): Record<string, string> => ({
    'guide.ditamap': map('intro.dita', 'usage.dita'),
    'intro.dita': topic('intro', '<xref href="usage.dita"/>'),
    'usage.dita': topic('usage'),
  });

  it('shows the references it would rewrite, and changes nothing', async () => {
    const dir = project(files());
    const plan = await rename(dir, 'usage.dita', 'using.dita');
    assert.deepStrictEqual(plan.edits.map((e) => [e.file, e.oldText, e.newText]), [
      ['guide.ditamap', 'usage.dita', 'using.dita'],
      ['intro.dita', 'usage.dita', 'using.dita'],
    ]);
    assert.ok(existsSync(join(dir, 'usage.dita')));
    assert.ok(!existsSync(join(dir, 'using.dita')));
  });

  it('moves the file and rewrites the references, so the project has no broken reference after it', async () => {
    const dir = project(files());
    const plan = await rename(dir, 'usage.dita', 'guides/using.dita');
    assert.strictEqual(plan.createsFolders, true);
    writePlan(plan.root, plan.files, plan.rename);
    assert.ok(!existsSync(join(dir, 'usage.dita')));
    assert.ok(existsSync(join(dir, 'guides', 'using.dita')));
    assert.ok(read(dir, 'guide.ditamap').includes('href="guides/using.dita"'));
    assert.ok(read(dir, 'intro.dita').includes('href="guides/using.dita"'));
    assert.strictEqual((await planLinks(scopeOf(dir))).brokenReferences, 0);
  });

  it('keeps the links of a moved file working: its own relative references change with its place', async () => {
    const dir = project({
      'guide.ditamap': map('intro.dita', 'usage.dita'),
      'intro.dita': topic('intro'),
      'usage.dita': topic('usage', '<xref href="intro.dita"/>'),
    });
    const plan = await rename(dir, 'usage.dita', 'deeper/usage.dita');
    writePlan(plan.root, plan.files, plan.rename);
    assert.ok(read(dir, 'deeper/usage.dita').includes('href="../intro.dita"'));
    assert.strictEqual((await planLinks(scopeOf(dir))).brokenReferences, 0);
  });

  it('creates the folders above the new path before it writes, so a blocked move writes nothing', async () => {
    const dir = project({ 'guide.ditamap': map('a.dita'), 'a.dita': topic('a') });
    const plan = await rename(dir, 'a.dita', 'sub/b.dita');
    writeFileSync(join(dir, 'sub'), 'a file takes the place of the folder after the plan');
    assert.throws(() => writePlan(plan.root, plan.files, plan.rename), /cannot be created/);
    assert.ok(read(dir, 'guide.ditamap').includes('href="a.dita"'), 'nothing was written');
    assert.ok(existsSync(join(dir, 'a.dita')), 'the file was not moved');
  });
});

describe('renaming a folder', () => {
  it('moves it with the topics inside and rewrites every reference into and out of it', async () => {
    const dir = project({
      'guide.ditamap': map('topics/a.dita', 'topics/b.dita'),
      'topics/a.dita': topic('a', '<xref href="b.dita"/><xref href="../other.dita"/>'),
      'topics/b.dita': topic('b'),
      'other.dita': topic('other'),
    });
    const plan = await rename(dir, 'topics', 'docs/topics');
    assert.strictEqual(plan.isFolder, true);
    writePlan(plan.root, plan.files, plan.rename);
    assert.ok(existsSync(join(dir, 'docs', 'topics', 'a.dita')));
    assert.ok(read(dir, 'guide.ditamap').includes('href="docs/topics/a.dita"'));
    assert.ok(read(dir, 'docs/topics/a.dita').includes('href="../../other.dita"'));
    assert.ok(read(dir, 'docs/topics/a.dita').includes('href="b.dita"'), 'a reference between two moved files is left as it is');
    assert.strictEqual((await planLinks(scopeOf(dir))).brokenReferences, 0);
  });

  it('also fixes the relative links of a topic in the folder that no map reaches', async () => {
    const dir = project({
      'guide.ditamap': map('topics/a.dita'),
      'topics/a.dita': topic('a'),
      'topics/orphan.dita': topic('orphan', '<xref href="../other.dita"/>'),
      'other.dita': topic('other'),
    });
    const plan = await rename(dir, 'topics', 'docs/topics');
    writePlan(plan.root, plan.files, plan.rename);
    assert.ok(read(dir, 'docs/topics/orphan.dita').includes('href="../../other.dita"'));
  });

  it('warns about a map the run did not reach that holds references the rename would change, and changes nothing in it', async () => {
    const dir = project({
      'guide.ditamap': map('topics/a.dita'),
      'book.ditamap': map('topics/a.dita'),
      'topics/a.dita': topic('a'),
    });
    const plan = await rename(dir, 'topics/a.dita', 'topics/alpha.dita');
    assert.deepStrictEqual(plan.warnings, [
      '1 file not reached by the maps of this run holds a reference the rename would change, not rewritten: book.ditamap (1); name the maps that reach it to rewrite those references',
    ]);
    assert.deepStrictEqual(plan.edits.map((e) => e.file), ['guide.ditamap']);
    writePlan(plan.root, plan.files, plan.rename);
    assert.ok(read(dir, 'book.ditamap').includes('href="topics/a.dita"'), 'the map outside the run keeps the old path');
  });

  it('a name that differs in case only, where the file system ignores case', async () => {
    const dir = project({ 'guide.ditamap': map('topics/a.dita'), 'topics/a.dita': topic('a') });
    const plan = await rename(dir, 'topics', 'Topics');
    writePlan(plan.root, plan.files, plan.rename);
    assert.ok(existsSync(join(dir, 'Topics', 'a.dita')));
    assert.ok(read(dir, 'guide.ditamap').includes('href="Topics/a.dita"'));
  });
});

describe('what a rename refuses', () => {
  const dir = (): string => project({ 'guide.ditamap': map('a.dita', 'b.dita'), 'a.dita': topic('a'), 'b.dita': topic('b') });

  it('a file that is not there', async () => {
    const d = dir();
    await assert.rejects(rename(d, 'nope.dita', 'c.dita'), /nope\.dita: no such file or folder/);
  });

  it('a new path that is taken, so nothing is overwritten', async () => {
    const d = dir();
    await assert.rejects(rename(d, 'a.dita', 'b.dita'), /already exists; nothing is overwritten/);
  });

  it('a path outside the root', async () => {
    const d = dir();
    await assert.rejects(planRename(scopeOf(d), join(d, 'a.dita'), join(d, '..', 'elsewhere.dita'), d), /outside the root/);
  });

  it('a folder moved into itself', async () => {
    const d = project({ 'guide.ditamap': map('t/a.dita'), 't/a.dita': topic('a') });
    await assert.rejects(rename(d, 't', 't/inner'), /cannot move into itself/);
  });

  it('a file in the way of the new folders', async () => {
    const d = dir();
    await assert.rejects(rename(d, 'a.dita', 'b.dita/c.dita'), /the folders above it cannot be created: b\.dita is a file/);
    assert.ok(read(d, 'guide.ditamap').includes('href="a.dita"'), 'the plan changed nothing');
  });

  it('a rename to itself', async () => {
    const d = dir();
    await assert.rejects(rename(d, 'a.dita', 'a.dita'), /renamed to itself/);
  });
});

describe('renaming under a DITAVAL', () => {
  it('rewrites the references in content the DITAVAL leaves out: the rename is for every build', async () => {
    const dir = project({
      'guide.ditamap': `${MAP_HEAD}<map><title>Guide</title>\n  <topicref href="a.dita"/>\n  <topicref href="b.dita" audience="internal"/>\n</map>\n`,
      'a.dita': topic('a'),
      'b.dita': topic('b', '<xref href="a.dita"/>'),
      'internal.ditaval': '<val><prop action="exclude" att="audience" val="internal"/></val>',
    });
    const scope = resolveScope({ root: dir, maps: [join(dir, 'guide.ditamap')], ditaval: join(dir, 'internal.ditaval') }, undefined, dir);
    const plan = await planRename(scope, join(dir, 'a.dita'), join(dir, 'z.dita'), dir);
    assert.deepStrictEqual(plan.edits.map((e) => e.file), ['b.dita', 'guide.ditamap']);
    assert.ok(plan.warnings.some((w) => /DITAVAL was not applied/.test(w)));
    writePlan(plan.root, plan.files, plan.rename);
    assert.ok(read(dir, 'b.dita').includes('href="z.dita"'));
  });
});

describe('renaming a file that dita-check.json names', () => {
  const config = { maps: ['guide.ditamap'], baseline: 'baseline.json', orphans: { ignore: ['drafts'] }, terms: ['terms.json'] };
  const setup = (): string =>
    project({
      'dita-check.json': JSON.stringify(config),
      'baseline.json': '{}',
      'terms.json': '[]',
      'guide.ditamap': map('a.dita'),
      'a.dita': topic('a'),
      'drafts/x.dita': topic('x'),
    });
  const withConfig = (dir: string) => resolveScope({ root: dir }, loadConfig(join(dir, 'dita-check.json')), dir);

  it('says which key still names the old path, and does not rewrite the file', async () => {
    const dir = setup();
    const plan = await planRename(withConfig(dir), join(dir, 'guide.ditamap'), join(dir, 'manual.ditamap'), dir);
    assert.deepStrictEqual(plan.warnings, ['dita-check.json names guide.ditamap (maps[0]); it is not changed, so edit it to the new path']);
    const folder = await planRename(withConfig(dir), join(dir, 'drafts'), join(dir, 'old-drafts'), dir);
    assert.deepStrictEqual(folder.warnings, ['dita-check.json names drafts (orphans.ignore[0]); it is not changed, so edit it to the new path']);
    const terms = await planRename(withConfig(dir), join(dir, 'terms.json'), join(dir, 'words.json'), dir);
    assert.deepStrictEqual(terms.warnings, ['dita-check.json names terms.json (terms[0]); it is not changed, so edit it to the new path']);
    assert.deepStrictEqual((await planRename(withConfig(dir), join(dir, 'a.dita'), join(dir, 'b.dita'), dir)).warnings, []);
    assert.strictEqual(JSON.parse(read(dir, 'dita-check.json')).maps[0], 'guide.ditamap');
  });

  it('finds the key that names the file by another spelling of its path, because it compares where both lead', async function () {
    const dir = project({
      'dita-check.json': JSON.stringify({ maps: ['alias/guide.ditamap'] }),
      'real/guide.ditamap': map('a.dita'),
      'real/a.dita': topic('a'),
    });
    try {
      symlinkSync(join(dir, 'real'), join(dir, 'alias'), 'junction');
    } catch {
      return this.skip(); // Windows without the privilege to make a link
    }
    const plan = await planRename(withConfig(dir), join(dir, 'real/guide.ditamap'), join(dir, 'real/manual.ditamap'), dir);
    assert.deepStrictEqual(plan.warnings, ['dita-check.json names alias/guide.ditamap (maps[0]); it is not changed, so edit it to the new path']);
  });
});

describe('a write that fails half-way', () => {
  const setup = (): string =>
    project({
      'guide.ditamap': map('a.dita', 'b.dita'),
      'a.dita': topic('a', '<xref href="b.dita"/>'),
      'b.dita': topic('b'),
    });

  afterEach(() => mock.restoreAll());

  it('puts back the files it had written, and says so', async () => {
    const dir = setup();
    const before = { map: read(dir, 'guide.ditamap'), a: read(dir, 'a.dita') };
    const plan = await rename(dir, 'b.dita', 'c.dita');
    assert.strictEqual(plan.files.length, 2);
    const real = fs.writeFileSync;
    const failing = join(dir, 'guide.ditamap');
    // Writing a.dita works, then the map fails: a.dita must not stay rewritten.
    mock.method(fs, 'writeFileSync', (path: PathOrFileDescriptor, ...rest: unknown[]) => {
      if (temporaryOf(path, failing) && rest[0] !== before.map) throw new Error('disk full');
      return (real as (...a: unknown[]) => void)(path, ...rest);
    });
    assert.throws(() => writePlan(plan.root, plan.files, plan.rename), /guide\.ditamap: cannot be written \(disk full\); the files written before it were put back/);
    mock.restoreAll();
    assert.strictEqual(read(dir, 'a.dita'), before.a);
    assert.strictEqual(read(dir, 'guide.ditamap'), before.map);
    assert.ok(existsSync(join(dir, 'b.dita')) && !existsSync(join(dir, 'c.dita')));
  });

  it('puts back every file when the move itself is refused', async () => {
    const dir = setup();
    const before = { map: read(dir, 'guide.ditamap'), a: read(dir, 'a.dita') };
    const plan = await rename(dir, 'b.dita', 'c.dita');
    const realRename = fs.renameSync;
    mock.method(fs, 'renameSync', (from: fs.PathLike, to: fs.PathLike) => {
      if (String(to) === plan.rename.newPath) throw new Error('EPERM');
      return realRename(from, to);
    });
    assert.throws(() => writePlan(plan.root, plan.files, plan.rename), /cannot be moved \(EPERM\); the files written before it were put back/);
    mock.restoreAll();
    assert.strictEqual(read(dir, 'a.dita'), before.a);
    assert.strictEqual(read(dir, 'guide.ditamap'), before.map);
  });

  it('does not call a file it could not write one it could not put back', async () => {
    const dir = setup();
    const plan = await rename(dir, 'b.dita', 'c.dita');
    assert.strictEqual(plan.files.length, 2);
    const before = new Map(plan.files.map((file) => [file.path, fs.readFileSync(file.path, 'utf8')]));
    const real = fs.writeFileSync;
    const failing = plan.files[1].path;
    // A locked file: the write is refused before anything of it changes, and a second attempt would be refused too.
    mock.method(fs, 'writeFileSync', (path: PathOrFileDescriptor, ...rest: unknown[]) => {
      if (temporaryOf(path, failing)) throw new Error('EPERM: operation not permitted');
      return (real as (...a: unknown[]) => void)(path, ...rest);
    });
    assert.throws(
      () => writePlan(plan.root, plan.files, plan.rename),
      /cannot be written \(EPERM: operation not permitted\); the files written before it were put back$/,
      'the file that was never written is not reported as one that could not be put back',
    );
    mock.restoreAll();
    for (const [path, text] of before) assert.strictEqual(fs.readFileSync(path, 'utf8'), text);
  });

  it('names a file it wrote and could not put back', async () => {
    const dir = setup();
    const plan = await rename(dir, 'b.dita', 'c.dita');
    assert.strictEqual(plan.files.length, 2);
    const before = new Map(plan.files.map((file) => [file.path, fs.readFileSync(file.path, 'utf8')]));
    const real = fs.writeFileSync;
    const first = plan.files[0].path;
    const failing = plan.files[1].path;
    // The first file is rewritten, the second fails, and putting the first one back fails too.
    mock.method(fs, 'writeFileSync', (path: PathOrFileDescriptor, ...rest: unknown[]) => {
      if (temporaryOf(path, failing)) throw new Error('disk full');
      if (temporaryOf(path, first) && rest[0] === before.get(first)) throw new Error('EPERM');
      return (real as (...a: unknown[]) => void)(path, ...rest);
    });
    assert.throws(
      () => writePlan(plan.root, plan.files, plan.rename),
      (err: unknown) => err instanceof Error && err.message.endsWith(`; these could not be put back: ${first}`),
      'the file that could not be put back is named',
    );
    mock.restoreAll();
  });

  describe('into folders it had to make', () => {
    const failOnMap = (dir: string, before: string, beforeWrite?: () => void): void => {
      const real = fs.writeFileSync;
      const failing = join(dir, 'guide.ditamap');
      mock.method(fs, 'writeFileSync', (path: PathOrFileDescriptor, ...rest: unknown[]) => {
        if (temporaryOf(path, failing) && rest[0] !== before) {
          beforeWrite?.();
          throw new Error('disk full');
        }
        return (real as (...a: unknown[]) => void)(path, ...rest);
      });
    };

    it('takes the new folders away again, and leaves the tree as it was', async () => {
      const dir = setup();
      const before = read(dir, 'guide.ditamap');
      const plan = await rename(dir, 'b.dita', 'new/deep/c.dita');
      failOnMap(dir, before);
      assert.throws(() => writePlan(plan.root, plan.files, plan.rename), /cannot be written \(disk full\); the files written before it were put back$/);
      mock.restoreAll();
      assert.ok(!existsSync(join(dir, 'new')), 'the outermost new folder is gone with the one inside it');
      assert.ok(existsSync(join(dir, 'b.dita')));
    });

    it('takes them away when the move itself is refused', async () => {
      const dir = setup();
      const plan = await rename(dir, 'b.dita', 'new/deep/c.dita');
      const realRename = fs.renameSync;
      mock.method(fs, 'renameSync', (from: fs.PathLike, to: fs.PathLike) => {
        if (String(to) === plan.rename.newPath) throw new Error('EPERM');
        return realRename(from, to);
      });
      assert.throws(() => writePlan(plan.root, plan.files, plan.rename), /cannot be moved \(EPERM\)/);
      mock.restoreAll();
      assert.ok(!existsSync(join(dir, 'new')));
    });

    it('leaves a folder that was there before, and what is in it, alone', async () => {
      const dir = project({ 'guide.ditamap': map('a.dita', 'b.dita'), 'a.dita': topic('a', '<xref href="b.dita"/>'), 'b.dita': topic('b'), 'sub/keep.txt': 'mine' });
      const before = read(dir, 'guide.ditamap');
      const plan = await rename(dir, 'b.dita', 'sub/deep/c.dita');
      failOnMap(dir, before);
      assert.throws(() => writePlan(plan.root, plan.files, plan.rename), /disk full/);
      mock.restoreAll();
      assert.strictEqual(read(dir, 'sub/keep.txt'), 'mine');
      assert.ok(!existsSync(join(dir, 'sub', 'deep')));
    });

    it('keeps a new folder that gained a file of someone else, and says so', async () => {
      const dir = setup();
      const before = read(dir, 'guide.ditamap');
      const plan = await rename(dir, 'b.dita', 'new/c.dita');
      failOnMap(dir, before, () => fs.writeFileSync(join(dir, 'new', 'foreign.txt'), 'not ours'));
      assert.throws(
        () => writePlan(plan.root, plan.files, plan.rename),
        (err: unknown) => err instanceof Error && /; the files written before it were put back; .*new was kept, it is not empty$/.test(err.message),
      );
      mock.restoreAll();
      assert.strictEqual(read(dir, 'new/foreign.txt'), 'not ours');
    });

    it('does not take away the folders of a write that succeeded', async () => {
      const dir = setup();
      const plan = await rename(dir, 'b.dita', 'new/deep/c.dita');
      writePlan(plan.root, plan.files, plan.rename);
      assert.ok(existsSync(join(dir, 'new', 'deep', 'c.dita')));
    });
  });

  it('warns that files outside a guessed root were not searched for references', async () => {
    const dir = project({ 'maps/book.ditamap': map('../topics/real.dita', 'old.dita'), 'maps/old.dita': topic('old'), 'topics/real.dita': topic('real') });
    const scope = resolveScope({ maps: [join(dir, 'maps/book.ditamap')] }, undefined, dir);
    const plan = await planRename(scope, 'maps/old.dita', 'maps/new.dita', dir);
    assert.strictEqual(plan.warnings.length, 1);
    assert.match(plan.warnings[0], /no repository was found/);
    assert.match(plan.warnings[0], /\.\.\/topics\/real\.dita/);
  });
});

describe('renaming a file that the baseline lists findings in', () => {
  const entry = (file: string): object => ({ file, category: 'missing-reference', message: 'Referenced topic not found: x.dita', count: 2 });
  const setup = (baseline: string): string =>
    project({
      'dita-check.json': JSON.stringify({ maps: ['guide.ditamap'], baseline: 'baseline.json' }),
      'baseline.json': baseline,
      'guide.ditamap': map('a.dita', 'sub/b.dita'),
      'a.dita': topic('a'),
      'sub/b.dita': topic('b'),
    });
  const warnings = async (dir: string, from: string, to: string): Promise<string[]> =>
    (await planRename(resolveScope({ root: dir }, loadConfig(join(dir, 'dita-check.json')), dir), join(dir, from), join(dir, to), dir)).warnings;
  const listed = JSON.stringify({ version: 1, findings: [entry('a.dita'), entry('sub/b.dita')] });

  it('says that the findings of a renamed file will count as new, and leaves the baseline alone', async () => {
    const dir = setup(listed);
    assert.deepStrictEqual(await warnings(dir, 'a.dita', 'z.dita'), [
      'baseline.json lists 2 findings under a.dita; it is not changed, so dita-check will report them as new until those entries name the new path',
    ]);
    assert.strictEqual(read(dir, 'baseline.json'), listed);
  });

  it('counts the findings of every file in a renamed folder', async () => {
    assert.deepStrictEqual(await warnings(setup(listed), 'sub', 'other'), [
      'baseline.json lists 2 findings under sub; it is not changed, so dita-check will report them as new until those entries name the new path',
    ]);
  });

  it('says nothing for a file without entries, or a baseline that cannot be read as one', async () => {
    assert.deepStrictEqual(await warnings(setup(JSON.stringify({ version: 1, findings: [entry('sub/b.dita')] })), 'a.dita', 'z.dita'), []);
    for (const broken of ['{}', 'not json', 'null', '{"findings":[null]}']) {
      assert.deepStrictEqual(await warnings(setup(broken), 'a.dita', 'z.dita'), []);
    }
  });
});
