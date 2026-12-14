import * as assert from 'node:assert';
import { refsOf } from '../src/refsOf';
import { projectConfig, projectDir } from './fixtures';

describe('the refs-of tool', () => {
  it('lists what a map points at, in the order the references are written', async () => {
    const result = await refsOf({ file: 'guide.ditamap' }, projectConfig(), projectDir);
    assert.strictEqual(result.known, true);
    assert.strictEqual(result.kind, 'map');
    assert.deepStrictEqual(result.refs.items.map((r) => [r.line, r.to, r.kind]), [
      [4, 'keys.ditamap', 'mapref'],
      [5, 'intro.dita', 'topicref'],
      [6, 'install.dita', 'topicref'],
      [7, 'usage.dita', 'topicref'],
    ]);
  });

  it('tells a reference to a missing file from one to a file that is there', async () => {
    const result = await refsOf({ file: 'install.dita' }, projectConfig(), projectDir);
    assert.deepStrictEqual(result.refs.items.map((r) => [r.line, r.to, r.kind]), [
      [7, 'images/overview.png', 'image'],
      [9, 'missing.dita', 'xref'],
    ]);
  });

  it('says how a reference was written, keyref included', async () => {
    const result = await refsOf({ file: 'intro.dita' }, projectConfig(), projectDir);
    assert.deepStrictEqual(result.refs.items.map((r) => [r.via, r.href, r.to]), [['keyref', 'usage.dita', 'usage.dita']]);
  });

  it('says plainly that a file the crawl never opened is not part of the project', async () => {
    const result = await refsOf({ file: 'orphan.dita' }, projectConfig(), projectDir);
    assert.strictEqual(result.known, false);
    assert.strictEqual(result.exists, true);
    assert.strictEqual(result.refs.total, 0);
  });

  it('pages the references', async () => {
    const result = await refsOf({ file: 'guide.ditamap', offset: 2, limit: 1 }, projectConfig(), projectDir);
    assert.strictEqual(result.refs.total, 4);
    assert.deepStrictEqual(result.refs.items.map((r) => r.line), [6]);
    assert.strictEqual(result.refs.hasMore, true);
    assert.strictEqual(result.refs.nextOffset, 3);
  });

  it('refuses a file outside the root', async () => {
    await assert.rejects(refsOf({ file: '../outside-root/secret.dita' }, projectConfig(), projectDir), /outside the root/);
  });
});
