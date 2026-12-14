import * as assert from 'node:assert';
import { resolve } from 'node:path';
import { whereUsed } from '../src/whereUsed';
import { projectConfig, projectDir } from './fixtures';

describe('the where-used tool', () => {
  it('finds every reference that points at a topic, and how each one was written', async () => {
    const result = await whereUsed({ file: 'usage.dita' }, projectConfig(), projectDir);
    assert.strictEqual(result.known, true);
    assert.strictEqual(result.kind, 'topic');
    assert.strictEqual(result.reachable, true);
    assert.strictEqual(result.exists, true);
    const uses = new Map(result.uses.items.map((u) => [u.file, u]));
    assert.deepStrictEqual([...uses.keys()].sort(), ['guide.ditamap', 'intro.dita', 'keys.ditamap']);
    assert.strictEqual(uses.get('intro.dita')?.via, 'keyref');
    assert.strictEqual(uses.get('guide.ditamap')?.kind, 'topicref');
    assert.strictEqual(uses.get('keys.ditamap')?.kind, 'keydef');
  });

  it('knows a file that is referred to but missing, and says it is not on disk', async () => {
    const result = await whereUsed({ file: 'missing.dita' }, projectConfig(), projectDir);
    assert.strictEqual(result.known, true);
    assert.strictEqual(result.exists, false);
    assert.strictEqual(result.reachable, true, 'the reference to it is what puts it in the project');
    assert.deepStrictEqual(result.uses.items.map((u) => [u.file, u.line]), [['install.dita', 9]]);
  });

  it('says plainly that a file no map or reference names is not part of the project', async () => {
    const result = await whereUsed({ file: 'orphan.dita' }, projectConfig(), projectDir);
    assert.strictEqual(result.known, false);
    assert.strictEqual(result.exists, true);
    assert.strictEqual(result.reachable, false);
    assert.strictEqual(result.uses.total, 0);
  });

  it('pages the references', async () => {
    const result = await whereUsed({ file: 'usage.dita', offset: 1, limit: 1 }, projectConfig(), projectDir);
    assert.strictEqual(result.uses.total, 3);
    assert.strictEqual(result.uses.items.length, 1);
    assert.strictEqual(result.uses.offset, 1);
    assert.strictEqual(result.uses.hasMore, true);
  });

  it('takes the maps and the root of the call, without a config file', async () => {
    const result = await whereUsed({ file: 'usage.dita', root: projectDir, maps: ['guide.ditamap'] }, undefined, process.cwd());
    assert.strictEqual(result.root, resolve(projectDir));
    assert.strictEqual(result.uses.total, 3);
  });

  it('refuses a file outside the root', async () => {
    await assert.rejects(whereUsed({ file: '../outside-root/secret.dita' }, projectConfig(), projectDir), /outside the root/);
  });
});
