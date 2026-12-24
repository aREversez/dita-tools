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

  it('gives each hit its breadcrumbs for every map that publishes it, with the section alongside', async () => {
    const dir = project({
      'guide.ditamap': map('topics/a.dita'),
      'admin.ditamap': map('topics/a.dita'),
      'topics/a.dita': topic('a', 'Saving documents', '<section><title>Procedure</title><p>Select Save.</p></section>'),
    });
    const scope = resolveScope({ maps: [resolve(dir, 'guide.ditamap'), resolve(dir, 'admin.ditamap')], root: dir }, undefined, dir);
    const [hit] = (await buildSearchIndex(scope)).index.query('select save').hits;
    assert.deepStrictEqual(hit.breadcrumbs, [
      { map: 'admin.ditamap', path: ['Guide', 'Saving documents'] },
      { map: 'guide.ditamap', path: ['Guide', 'Saving documents'] },
    ]);
    assert.deepStrictEqual(hit.section, ['Procedure']);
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
  describe('keys', () => {
    const MAP_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
    const keyMap = (name: string) =>
      `${MAP_HEAD}<map><title>G</title><keydef keys="product-name"><topicmeta><keywords><keyword>${name}</keyword></keywords></topicmeta></keydef>` +
      '<keydef keys="support" href="https://example.com/support" scope="external"><topicmeta><linktext>Northstar support portal</linktext></topicmeta></keydef>' +
      '<topicref href="k.dita"/></map>\n';
    const keyed = () =>
      project({
        'user.ditamap': keyMap('Northstar Workspace'),
        'admin.ditamap': keyMap('Northstar Workspace Admin'),
        'k.dita': topic('k', 'Licensing', '<p>Sign in to <keyword keyref="product-name"/> with your key.</p><p>Ask the <xref keyref="support"/>.</p>'),
      });

    it('finds the text a key fills in, where the topic uses it', async () => {
      const dir = keyed();
      const { index } = await buildSearchIndex(scopeOf(dir, 'user.ditamap'));
      const hits = index.query('"northstar workspace"').hits;
      assert.deepStrictEqual(hits.map((h) => [h.file, h.line]), [['k.dita', 3]]);
      assert.strictEqual(index.query('support portal').hits.length, 1);
    });

    it('gives each map the value its own key has', async () => {
      const dir = keyed();
      const user = (await buildSearchIndex(scopeOf(dir, 'user.ditamap'))).index;
      const admin = (await buildSearchIndex(scopeOf(dir, 'admin.ditamap'))).index;
      assert.strictEqual(user.query('"workspace admin"').hits.length, 0);
      assert.strictEqual(admin.query('"workspace admin"').hits.length, 1);
    });
  });
});
