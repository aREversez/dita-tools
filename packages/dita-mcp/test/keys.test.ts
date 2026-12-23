import * as assert from 'node:assert';
import { join } from 'node:path';
import { keyLookup, listKeys } from '../src/keys';
import { fixture, projectConfig, projectDir } from './fixtures';

describe('the key lookup tool', () => {
  it('finds a key through the map that defines it, with the target and the line', async () => {
    const result = await keyLookup({ key: 'usage-topic' }, projectConfig(), projectDir);
    assert.strictEqual(result.defined, true);
    assert.strictEqual(result.map, 'guide.ditamap');
    assert.deepStrictEqual(result.definitions, [
      { key: 'usage-topic', qualified: ['usage-topic'], scopes: [''], file: 'keys.ditamap', line: 4, href: 'usage.dita', target: 'usage.dita' },
    ]);
    assert.deepStrictEqual(result.uses.items, [{ file: 'intro.dita', line: 5, value: 'usage-topic', attribute: 'keyref', tag: 'xref' }]);
    assert.strictEqual(result.undefinedUses, 0);
  });

  it('says that a key nothing defines is not defined, rather than failing', async () => {
    const result = await keyLookup({ key: 'no-such-key' }, projectConfig(), projectDir);
    assert.strictEqual(result.defined, false);
    assert.deepStrictEqual(result.definitions, []);
    assert.strictEqual(result.uses.total, 0);
    assert.strictEqual(result.undefinedUses, 0);
  });

  it('needs the map when the config lists several', async () => {
    const config = { ...projectConfig(), maps: projectConfig().maps?.concat([{ map: join(projectDir, 'keys.ditamap') }]) };
    await assert.rejects(keyLookup({ key: 'usage-topic' }, config, projectDir), /several maps/);
    const named = await keyLookup({ key: 'usage-topic', map: 'keys.ditamap' }, config, projectDir);
    assert.strictEqual(named.map, 'keys.ditamap');
    assert.strictEqual(named.defined, true);
  });

  it('refuses a map that is not there', async () => {
    await assert.rejects(keyLookup({ key: 'usage-topic', map: 'nope.ditamap' }, undefined, projectDir), /no such file/);
  });

  describe('a key under a keyscope', () => {
    const root = fixture('scoped');

    it('is found by its qualified name, with the scope it lives in and its target', async () => {
      const result = await keyLookup({ key: 'p.name', map: 'guide.ditamap', root }, undefined, process.cwd());
      assert.strictEqual(result.defined, true);
      assert.deepStrictEqual(result.definitions, [
        { key: 'name', qualified: ['name', 'p.name'], scopes: ['p'], file: 'product.ditamap', line: 4, href: 'name.dita', target: 'name.dita' },
      ]);
      assert.deepStrictEqual(result.uses.items.map((u) => [u.file, u.line, u.value]), [['uses.dita', 5, 'p.name']]);
      assert.strictEqual(result.undefinedUses, 0);
    });

    it('is defined by its bare name only inside its scope, and the definition is listed with the scope that hides it', async () => {
      const result = await keyLookup({ key: 'name', map: 'guide.ditamap', root }, undefined, process.cwd());
      assert.strictEqual(result.defined, false, 'the bare name is undefined outside the scope, as core reports');
      assert.strictEqual(result.definitions.length, 1);
      assert.deepStrictEqual(result.definitions[0].scopes, ['p']);
      assert.deepStrictEqual(result.uses.items.map((u) => [u.file, u.line]), [['uses.dita', 6]]);
      assert.strictEqual(result.undefinedUses, 1);
    });
  });

  describe('the list of the keys of a map', () => {
    it('lists every definition with its target, sorted by key', async () => {
      const result = await listKeys({}, projectConfig(), projectDir);
      assert.strictEqual(result.map, 'guide.ditamap');
      assert.deepStrictEqual(result.keys.items.map((k) => [k.key, k.file, k.target]), [['usage-topic', 'keys.ditamap', 'usage.dita']]);
    });

    it('filters by prefix, on the bare name or on a qualified one', async () => {
      assert.strictEqual((await listKeys({ prefix: 'usage' }, projectConfig(), projectDir)).keys.total, 1);
      assert.strictEqual((await listKeys({ prefix: 'nope' }, projectConfig(), projectDir)).keys.total, 0);
      const scoped = await listKeys({ prefix: 'p.', map: 'guide.ditamap', root: fixture('scoped') }, undefined, process.cwd());
      assert.deepStrictEqual(scoped.keys.items.map((k) => [k.key, k.qualified, k.scopes]), [['name', ['name', 'p.name'], ['p']]]);
    });

    it('pages the list', async () => {
      const result = await listKeys({ limit: 1 }, projectConfig(), projectDir);
      assert.strictEqual(result.keys.total, 1);
      assert.strictEqual(result.keys.hasMore, false);
    });

    it('needs the map when the config lists several', async () => {
      const config = { ...projectConfig(), maps: projectConfig().maps?.concat([{ map: join(projectDir, 'keys.ditamap') }]) };
      await assert.rejects(listKeys({}, config, projectDir), /several maps/);
    });
  });
});

describe('what a key says', () => {
  const root = fixture('keytext');
  const list = async () => (await listKeys({ map: 'guide.ditamap', root }, undefined, process.cwd())).keys.items;

  it('gives the text of a text key, on the definition in effect only', async () => {
    assert.deepStrictEqual((await list()).filter((k) => k.key.startsWith('product')).map((k) => [k.key, k.line, k.text]), [
      ['product', 4, 'Yunbo'],
      ['product', 5, undefined],
      ['product_alias', 4, 'Yunbo'],
    ]);
    const looked = await keyLookup({ key: 'product', map: 'guide.ditamap', root }, undefined, process.cwd());
    assert.deepStrictEqual(looked.definitions.map((d) => d.text), ['Yunbo', undefined]);
  });

  it('gives the key a definition redirects to, and no text where there is none', async () => {
    const keys = await list();
    assert.strictEqual(keys.find((k) => k.key === 'redirect')?.keyref, 'product');
    assert.strictEqual(keys.find((k) => k.key === 'bare')?.text, undefined);
  });
});
