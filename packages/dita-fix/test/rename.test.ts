import * as assert from 'node:assert';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writePlan } from '../src/apply';
import { planLinks } from '../src/links';
import { planRename } from '../src/rename';
import { map, project, read, scopeOf, topic } from './helpers';

const rename = (dir: string, from: string, to: string): ReturnType<typeof planRename> => planRename(scopeOf(dir), join(dir, from), join(dir, to), dir);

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
    writePlan(plan.files, plan.rename);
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
    writePlan(plan.files, plan.rename);
    assert.ok(read(dir, 'deeper/usage.dita').includes('href="../intro.dita"'));
    assert.strictEqual((await planLinks(scopeOf(dir))).brokenReferences, 0);
  });

  it('creates the folders above the new path before it writes, so a blocked move writes nothing', async () => {
    const dir = project({ 'guide.ditamap': map('a.dita'), 'a.dita': topic('a') });
    const plan = await rename(dir, 'a.dita', 'sub/b.dita');
    writeFileSync(join(dir, 'sub'), 'a file takes the place of the folder after the plan');
    assert.throws(() => writePlan(plan.files, plan.rename), /cannot be created/);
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
    writePlan(plan.files, plan.rename);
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
    writePlan(plan.files, plan.rename);
    assert.ok(read(dir, 'docs/topics/orphan.dita').includes('href="../../other.dita"'));
  });

  it('a name that differs in case only, where the file system ignores case', async () => {
    const dir = project({ 'guide.ditamap': map('topics/a.dita'), 'topics/a.dita': topic('a') });
    const plan = await rename(dir, 'topics', 'Topics');
    writePlan(plan.files, plan.rename);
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
