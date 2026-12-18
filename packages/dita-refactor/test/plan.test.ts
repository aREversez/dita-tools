import * as assert from 'node:assert';
import { join } from 'node:path';
import { planLinks, planRename, writePlan } from '../src';
import { map, project, read, scopeOf, tools, topic } from './helpers';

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
