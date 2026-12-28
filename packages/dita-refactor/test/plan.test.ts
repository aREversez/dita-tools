import * as assert from 'node:assert';
import { chmodSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { planLinks, planRename, writePlan } from '../src';
import { link, map, MAP_HEAD, project, read, scopeOf, TOPIC_HEAD, tools, topic } from './helpers';

describe('the plan of a repair, with the crawl of a tool', () => {
  const files = (): Record<string, string> => ({
    'guide.ditamap': map('intro.dita', 'usage.dita'),
    'intro.dita': topic('intro', '<xref href="usage.dita"/>'),
    'tasks/usage.dita': topic('usage'),
  });

  it('points a broken reference at the one file of that name, and writes it', async () => {
    const dir = project(files());
    const plan = await planLinks(scopeOf(dir), tools);
    assert.deepStrictEqual(plan.fixes.map((f) => [f.target, f.to, f.references]), [['usage.dita', 'tasks/usage.dita', 2]]);
    assert.strictEqual(plan.left.length, 0);
    writePlan(plan.root, plan.files);
    assert.ok(read(dir, 'guide.ditamap').includes('href="tasks/usage.dita"'));
    assert.ok(read(dir, 'intro.dita').includes('href="tasks/usage.dita"'));
  });

  it('lists a name that exists twice instead of guessing', async () => {
    const dir = project({ ...files(), 'other/usage.dita': topic('usage2') });
    const plan = await planLinks(scopeOf(dir), tools);
    assert.strictEqual(plan.fixes.length, 0);
    assert.deepStrictEqual(plan.left.map((l) => [l.target, l.candidates]), [['usage.dita', ['other/usage.dita', 'tasks/usage.dita']]]);
    assert.strictEqual(plan.files.length, 0);
  });

  describe('a broken reference into a git submodule', () => {
    const files = (): Record<string, string> => ({
      '.gitmodules': '[submodule "spec"]\n\tpath = deps/spec\n\turl = https://example.invalid/spec.git\n',
      'guide.ditamap': map('intro.dita'),
      'intro.dita': topic('intro', '<xref href="deps/spec/terminology.dita"/>'),
      'specification/terminology.dita': topic('terminology'),
    });

    it('is listed with its candidates, not pointed at a same-named file of this repository', async () => {
      const dir = project(files());
      const plan = await planLinks(scopeOf(dir), tools);
      assert.deepStrictEqual(plan.fixes, []);
      assert.deepStrictEqual(plan.left, [
        { target: 'deps/spec/terminology.dita', kind: 'submodule', candidates: ['specification/terminology.dita'], references: 1 },
      ]);
      assert.strictEqual(plan.files.length, 0);
    });

    it('is not repaired by case either, even with acceptCase', async () => {
      const dir = project({
        ...files(),
        'guide.ditamap': map('intro.dita'),
        'intro.dita': topic('intro', '<xref href="deps/spec/Terminology.dita"/>'),
      });
      const plan = await planLinks(scopeOf(dir), tools, { acceptCase: true });
      assert.deepStrictEqual(plan.fixes, []);
      assert.deepStrictEqual(plan.left.map((l) => [l.target, l.kind, l.candidates]), [
        ['deps/spec/Terminology.dita', 'submodule', ['specification/terminology.dita']],
      ]);
    });
  });

  it('finds the .gitmodules above the root of the run', async () => {
    const dir = project({
      '.gitmodules': '[submodule "spec"]\n\tpath = docs/deps/spec\n',
      'docs/guide.ditamap': map('intro.dita'),
      'docs/intro.dita': topic('intro', '<xref href="deps/spec/terminology.dita"/>'),
      'docs/specification/terminology.dita': topic('terminology'),
    });
    const plan = await planLinks(scopeOf(join(dir, 'docs')), tools);
    assert.deepStrictEqual(plan.fixes, []);
    assert.deepStrictEqual(plan.left.map((l) => [l.target, l.kind]), [['deps/spec/terminology.dita', 'submodule']]);
  });

  it('finds a submodule whose checkout has a .git directory', async () => {
    const dir = project({
      '.git/HEAD': 'ref: refs/heads/main\n',
      '.gitmodules': '[submodule "spec"]\n\tpath = deps/spec\n',
      'deps/spec/.git/HEAD': 'ref: refs/heads/main\n',
      'guide.ditamap': map('intro.dita'),
      'intro.dita': topic('intro', '<xref href="deps/spec/terminology.dita"/>'),
      'specification/terminology.dita': topic('terminology'),
    });
    const plan = await planLinks(scopeOf(dir), tools);
    assert.deepStrictEqual(plan.fixes, []);
    assert.deepStrictEqual(plan.left.map((l) => [l.target, l.kind]), [['deps/spec/terminology.dita', 'submodule']]);
  });

  it('does not count a conrefend beside a conkeyref as a reference of its own', async () => {
    const dir = project({
      'guide.ditamap': `${MAP_HEAD}<map><title>Guide</title>\n  <keydef keys="lib" href="lib.dita"/>\n  <topicref href="use.dita"/>\n</map>\n`,
      'lib.dita': `${TOPIC_HEAD}<topic id="lib"><title>lib</title><body><p id="a">A</p><p id="b">B</p></body></topic>\n`,
      'use.dita': `${TOPIC_HEAD}<topic id="use"><title>use</title><body><p conkeyref="lib/a" conrefend="missing.dita#lib/b"/></body></topic>\n`,
    });
    const plan = await planLinks(scopeOf(dir), tools);
    assert.strictEqual(plan.brokenReferences, 0);
    assert.deepStrictEqual(plan.left, []);
    assert.deepStrictEqual(plan.warnings, []);
  });

  it('still counts a conrefend without a conkeyref, or with a conref fallback', async () => {
    const dir = project({
      'guide.ditamap': `${MAP_HEAD}<map><title>Guide</title>\n  <keydef keys="lib" href="lib.dita"/>\n  <topicref href="use.dita"/>\n</map>\n`,
      'lib.dita': `${TOPIC_HEAD}<topic id="lib"><title>lib</title><body><p id="a">A</p><p id="b">B</p></body></topic>\n`,
      'use.dita':
        `${TOPIC_HEAD}<topic id="use"><title>use</title><body>\n` +
        '<p conref="lib.dita#lib/a" conrefend="missing.dita#lib/b"/>\n' +
        '<p conkeyref="lib/a" conref="lib.dita#lib/a" conrefend="missing.dita#lib/b"/>\n' +
        '</body></topic>\n',
    });
    const plan = await planLinks(scopeOf(dir), tools);
    assert.strictEqual(plan.brokenReferences, 2);
  });

  it('uses the root warning the tool brings, in its words', async () => {
    const dir = project({ 'maps/guide.ditamap': map('../topics/a.dita'), 'topics/a.dita': topic('a') });
    const scope = { root: join(dir, 'maps'), entries: [{ map: join(dir, 'maps', 'guide.ditamap') }], rootGuessed: true };
    const plan = await planLinks(scope, tools);
    assert.ok(plan.warnings.some((w) => /so the test tool says to pass a root$/.test(w)), plan.warnings.join('; '));
  });
});

describe('the plan of a rename, with the crawl of a tool', () => {
  const files = (): Record<string, string> => ({
    'guide.ditamap': map('intro.dita', 'usage.dita'),
    'intro.dita': topic('intro', '<xref href="usage.dita"/>'),
    'usage.dita': topic('usage', '<xref href="intro.dita"/>'),
  });

  it('rewrites the references to the file, and the relative references of the file that moves', async () => {
    const dir = project(files());
    const plan = await planRename(scopeOf(dir), tools, 'usage.dita', 'sub/usage.dita', dir);
    assert.deepStrictEqual(plan.edits.map((e) => [e.file, e.oldText, e.newText]), [
      ['guide.ditamap', 'usage.dita', 'sub/usage.dita'],
      ['intro.dita', 'usage.dita', 'sub/usage.dita'],
      ['usage.dita', 'intro.dita', '../intro.dita'],
    ]);
    assert.strictEqual(plan.createsFolders, true);
    writePlan(plan.root, plan.files, plan.rename);
    assert.ok(read(dir, 'sub/usage.dita').includes('href="../intro.dita"'));
  });

  it('refuses a name outside the root, one that exists, and one into itself', async () => {
    const dir = project({ ...files(), 'sub/x.dita': topic('x') });
    await assert.rejects(planRename(scopeOf(dir), tools, 'usage.dita', '../usage.dita', dir), /is outside the root/);
    await assert.rejects(planRename(scopeOf(dir), tools, 'usage.dita', 'intro.dita', dir), /already exists/);
    await assert.rejects(planRename(scopeOf(dir), tools, 'sub', 'sub/deeper', dir), /cannot move into itself/);
  });
});

// The real thing, where the host allows it: a process that runs as root, and Windows, read a folder with no permissions.
describe('a rename to a place that leaves the root through a symbolic link', function () {
  it('is refused by the plan, in the words of the problem, and not only by the write', async function () {
    const dir = project({ 'guide.ditamap': map('a.dita'), 'a.dita': topic('a') });
    const outside = project({});
    if (!link(outside, join(dir, 'out'))) this.skip(); // a link needs a privilege on Windows
    await assert.rejects(planRename(scopeOf(dir), tools, 'a.dita', 'out/b.dita', dir), /out\/b\.dita leads out of the root .* through a symbolic link/);
    // the same for a folder
    await assert.rejects(planRename(scopeOf(dir), tools, 'a.dita', 'out/deep/er/b.dita', dir), /leads out of the root/);
    assert.ok(existsSync(join(dir, 'a.dita')));
  });

  it('is still planned when the link stays inside the root', async function () {
    const dir = project({ 'guide.ditamap': map('a.dita'), 'a.dita': topic('a'), 'real/keep.txt': 'x' });
    if (!link(join(dir, 'real'), join(dir, 'alias'))) this.skip();
    const plan = await planRename(scopeOf(dir), tools, 'a.dita', 'alias/b.dita', dir);
    assert.strictEqual(plan.to, 'alias/b.dita');
  });
});

describe('a file the maps name through a link that leaves the root', function () {
  const setup = (): { root: string } | undefined => {
    const parent = project({
      'root/guide.ditamap': map('link/out.dita'),
      'root/topic.dita': topic('topic'),
      'outside/out.dita': topic('out', '<xref href="../root/topic.dita"/>'),
    });
    const root = join(parent, 'root');
    if (!link(join(parent, 'outside'), join(root, 'link'))) return undefined; // a link needs a privilege on Windows
    return { root };
  };

  it('warns in a rename that the file was not read, and leaves it alone', async function () {
    const made = setup();
    if (made === undefined) this.skip();
    const plan = await planRename(scopeOf(made.root), tools, 'topic.dita', 'renamed.dita', made.root);
    assert.deepStrictEqual(plan.warnings, [
      '1 file the project names lies outside the root and was not read (link/out.dita); references in it are not checked or rewritten',
    ]);
    assert.deepStrictEqual(plan.edits, []);
    assert.ok(read(made.root, '../outside/out.dita').includes('topic.dita'));
  });

  it('warns in a repair too, since the file is neither searched nor rewritten', async function () {
    const made = setup();
    if (made === undefined) this.skip();
    const plan = await planLinks(scopeOf(made.root), tools);
    assert.ok(plan.warnings.some((w) => w.includes('(link/out.dita); references in it are not checked or rewritten')), plan.warnings.join(' | '));
  });
});

describe('a folder of the project that the file system will not list', function () {
  before(function () {
    if (process.platform === 'win32' || (process.getuid !== undefined && process.getuid() === 0)) this.skip();
  });

  /** Runs `body` with the folder locked, and unlocks it again so that the test folder can be removed. */
  const locked = async <T,>(dir: string, folder: string, body: () => Promise<T>): Promise<T> => {
    chmodSync(join(dir, folder), 0o000);
    try {
      return await body();
    } finally {
      chmodSync(join(dir, folder), 0o755);
    }
  };

  describe('in a repair', () => {
    // `intro.dita` points at `tasks/usage.dita` by the wrong name `usage.dita`; `locked/` holds other files only here.
    const files = (): Record<string, string> => ({
      'guide.ditamap': map('intro.dita'),
      'intro.dita': topic('intro', '<xref href="usage.dita"/>'),
      'tasks/usage.dita': topic('usage'),
      'locked/other.dita': topic('other'),
    });

    it('is the control: with every folder readable the name found once is repaired', async () => {
      const plan = await planLinks(scopeOf(project(files())), tools);
      assert.deepStrictEqual(plan.fixes.map((f) => [f.target, f.to, f.kind]), [['usage.dita', 'tasks/usage.dita', 'unique']]);
      assert.deepStrictEqual(plan.warnings, []);
    });

    it('lists the name instead of repairing it, and says which folder was not read', async () => {
      const dir = project(files());
      const plan = await locked(dir, 'locked', () => planLinks(scopeOf(dir), tools));
      assert.deepStrictEqual(plan.fixes, []);
      assert.deepStrictEqual(plan.left.map((l) => [l.target, l.kind, l.candidates]), [['usage.dita', 'multiple', ['tasks/usage.dita']]]);
      assert.deepStrictEqual(plan.warnings, [
        '1 folder could not be read (EACCES): locked; the files in it are not in the index, so a name found once is not repaired, only listed',
      ]);
    });

    // The only file of the name is spelled `Usage.dita`: a repair by case, which --accept-case applies.
    const byCase = (): Record<string, string> => ({
      'guide.ditamap': map('intro.dita'),
      'intro.dita': topic('intro', '<xref href="tasks/usage.dita"/>'),
      'tasks/Usage.dita': topic('usage'),
      'locked/other.dita': topic('other'),
    });

    it('applies a name that differs in case only, with --accept-case, when every folder was listed', async () => {
      const plan = await planLinks(scopeOf(project(byCase())), tools, { acceptCase: true });
      assert.deepStrictEqual(plan.fixes.map((f) => [f.target, f.to, f.kind]), [['tasks/usage.dita', 'tasks/Usage.dita', 'case']]);
    });

    it('does not apply it with --accept-case either, since a file spelled as the reference may be in the folder it could not read', async () => {
      const dir = project(byCase());
      const plan = await locked(dir, 'locked', () => planLinks(scopeOf(dir), tools, { acceptCase: true }));
      assert.deepStrictEqual(plan.fixes, []);
      assert.deepStrictEqual(plan.left.map((l) => [l.target, l.kind, l.candidates]), [['tasks/usage.dita', 'case', ['tasks/Usage.dita']]]);
    });
  });

  describe('in a rename of a folder', () => {
    const files = (): Record<string, string> => ({
      'guide.ditamap': map('chap/a.dita'),
      'chap/a.dita': topic('a', '<xref href="../intro.dita"/>'),
      'chap/locked/b.dita': topic('b', '<xref href="../../intro.dita"/>'),
      'intro.dita': topic('intro'),
    });

    it('is the control: with every folder readable there is no such warning', async () => {
      const dir = project(files());
      const plan = await planRename(scopeOf(dir), tools, 'chap', 'part/chap', dir);
      assert.deepStrictEqual(plan.warnings.filter((w) => /could not be read/.test(w)), []);
    });

    it('warns that the files in the folder it could not read keep their relative references', async () => {
      const dir = project(files());
      const plan = await locked(dir, 'chap/locked', () => planRename(scopeOf(dir), tools, 'chap', 'part/chap', dir));
      assert.deepStrictEqual(
        plan.warnings.filter((w) => /could not be read/.test(w)),
        ['1 folder in chap could not be read (EACCES): chap/locked; the relative references of the files in it are not updated, and move with the folder as they are'],
      );
      assert.ok(plan.edits.some((e) => e.file === 'chap/a.dita'), 'the readable files are still planned');
    });

    it('warns when the folder holds more files than are read, and not when the limit is not reached', async () => {
      const dir = project({ ...files(), 'chap/c.dita': topic('c') });
      const limited = await planRename(scopeOf(dir), tools, 'chap', 'part/chap', dir, 2);
      assert.deepStrictEqual(
        limited.warnings.filter((w) => /holds more than/.test(w)),
        ['chap holds more than the 2 files that were read; the relative references of the others are not updated, and move with the folder as they are'],
      );
      const roomy = await planRename(scopeOf(dir), tools, 'chap', 'part/chap', dir, 3);
      assert.deepStrictEqual(roomy.warnings.filter((w) => /holds more than/.test(w)), []);
    });
  });
});
