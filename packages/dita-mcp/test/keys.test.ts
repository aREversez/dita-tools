import * as assert from 'node:assert';
import { join } from 'node:path';
import { keyLookup } from '../src/keys';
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

    it('is not defined by its bare name, and the definition is listed with the scope that hides it', async () => {
      const result = await keyLookup({ key: 'name', map: 'guide.ditamap', root }, undefined, process.cwd());
      assert.strictEqual(result.defined, false, 'the bare name is undefined outside the scope, as core reports');
      assert.strictEqual(result.definitions.length, 1);
      assert.deepStrictEqual(result.definitions[0].scopes, ['p']);
      assert.deepStrictEqual(result.uses.items.map((u) => [u.file, u.line]), [['uses.dita', 6]]);
      assert.strictEqual(result.undefinedUses, 1);
    });
  });
});
