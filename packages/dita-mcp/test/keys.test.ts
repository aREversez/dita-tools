import * as assert from 'node:assert';
import { join } from 'node:path';
import { keyLookup } from '../src/keys';
import { projectConfig, projectDir } from './fixtures';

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
});
