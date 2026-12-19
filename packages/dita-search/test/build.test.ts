import * as assert from 'node:assert';
import { resolve } from 'node:path';
import { resolveScope } from 'dita-text';
import { buildSearchIndex } from '../src/build';
import { guide, map, project, topic } from './projectHelpers';

const scopeOf = (dir: string, mapFile = 'guide.ditamap') => resolveScope({ maps: [resolve(dir, mapFile)], root: dir }, undefined, dir);

describe('buildSearchIndex', () => {
  it('indexes the text of the project, code and reused text included', async () => {
    const { index, skipped } = await buildSearchIndex(scopeOf(guide()));
    assert.deepStrictEqual(skipped, []);
    const code = index.query('silent');
    assert.deepStrictEqual(code.hits.map((h) => [h.file, h.kind]), [['topics/install.dita', 'code']]);
    // the paragraph the Chinese topic conrefs is found there, where a reader meets it, and says where it is written
    const reused = index.query('back up', { in: 'topics/cn' });
    assert.deepStrictEqual(reused.hits.map((h) => [h.file, h.reuse?.file]), [['topics/cn.dita', 'topics/install.dita']]);
  });

  it('searches Chinese', async () => {
    const { index } = await buildSearchIndex(scopeOf(guide()));
    assert.deepStrictEqual(index.query('重新启动').hits.map((h) => h.file), ['topics/cn.dita']);
  });

  it('gives the language of text that names none the one it is told', async () => {
    const dir = project({ 'guide.ditamap': map('a.dita'), 'a.dita': topic('a', 'Plain', '<p>No language here.</p>') });
    assert.deepStrictEqual((await buildSearchIndex(scopeOf(dir))).index.query('here', { lang: 'en' }).hits, []);
    assert.strictEqual((await buildSearchIndex(scopeOf(dir), { lang: 'en-US' })).index.query('here', { lang: 'en' }).hits.length, 1);
  });

  it('reports a topic that could not be read, and indexes the rest', async () => {
    const dir = guide({ 'topics/cn.dita': '<topic id="cn"><title>坏' });
    const { index, skipped } = await buildSearchIndex(scopeOf(dir));
    assert.strictEqual(skipped.length, 1);
    assert.match(skipped[0], /cn\.dita/);
    assert.strictEqual(index.query('installer').hits.length, 1);
  });
});
