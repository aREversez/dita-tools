import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { discoverConfig, parseConfig } from '../src/config';

const file = resolve('project', 'dita-check.json');
const base = resolve('project');

describe('dita-check.json', () => {
  it('takes the root, the maps and a DITAVAL of one map, all made absolute against the file', () => {
    const config = parseConfig(JSON.stringify({ root: '.', maps: [{ map: 'guide.ditamap', ditaval: 'admin.ditaval' }] }), file);
    assert.strictEqual(config.root, base);
    assert.deepStrictEqual(config.maps, [{ map: resolve(base, 'guide.ditamap'), ditaval: resolve(base, 'admin.ditaval') }]);
  });

  it('takes the switches of the checks, by the names of core', () => {
    const config = parseConfig('{ "checks": { "reportUnreferencedLinks": false } }', file);
    assert.deepStrictEqual(config.checks, { reportUnreferencedLinks: false });
  });

  it('accepts the keys of dita-check, keeps baseline as a path and ignores failOn', () => {
    const config = parseConfig('{ "failOn": "warning", "baseline": "baseline.json", "maps": ["a.ditamap"] }', file);
    assert.strictEqual(config.baseline, resolve(base, 'baseline.json'));
    assert.deepStrictEqual(config.maps, [{ map: resolve(base, 'a.ditamap') }]);
  });

  it('accepts "orphans", which only dita-check uses, so that one file serves the CI job and the agent', () => {
    for (const orphans of ['true', 'false', '{}', '{ "ignore": ["templates", "draft.dita"] }']) {
      const config = parseConfig(`{ "maps": ["a.ditamap"], "orphans": ${orphans} }`, file);
      assert.deepStrictEqual(config.maps, [{ map: resolve(base, 'a.ditamap') }], orphans);
    }
  });

  it('refuses an "orphans" that dita-check would refuse', () => {
    assert.throws(() => parseConfig('{ "orphans": "yes" }', file), /orphans must be/);
    assert.throws(() => parseConfig('{ "orphans": { "skip": [] } }', file), /orphans: unknown key "skip"/);
    assert.throws(() => parseConfig('{ "orphans": { "ignore": "templates" } }', file), /orphans\.ignore must be a list/);
    assert.throws(() => parseConfig('{ "orphans": { "ignore": [1] } }', file), /orphans\.ignore must be a list/);
  });

  it('refuses a key it does not know, so that a typo cannot leave a switch on that someone meant to turn off', () => {
    for (const text of ['{ "failon": "warning" }', '{ "checks": { "reportUnreferencedLinks": false, "reportLinks": true } }']) {
      assert.throws(() => parseConfig(text, file), /unknown/, text);
    }
    // A DITAVAL is applied when a map names one, so there is nothing for this switch to say.
    assert.throws(() => parseConfig('{ "checks": { "useDitaval": true } }', file), /useDitaval cannot be set/);
  });

  it('refuses includeRemote: true, which tests nothing, and still takes false', () => {
    assert.throws(() => parseConfig('{ "checks": { "includeRemote": true } }', file), /includeRemote: web links are not tested/);
    assert.deepStrictEqual(parseConfig('{ "checks": { "includeRemote": false } }', file).checks, {});
  });

  it('refuses a value of the wrong shape', () => {
    assert.throws(() => parseConfig('{ "maps": [] }', file), /maps is empty/);
    assert.throws(() => parseConfig('{ "maps": [{}] }', file), /\.map is missing/);
    assert.throws(() => parseConfig('{ "failOn": "info" }', file), /failOn/);
    assert.throws(() => parseConfig('{ "checks": { "reportUnreferencedLinks": "no" } }', file), /true or false/);
    assert.throws(() => parseConfig('[]', file), /must be an object/);
  });

  it('says which file is wrong', () => {
    assert.throws(() => parseConfig('{', file), new RegExp(file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  });
});

describe('discovering a config below the root', () => {
  const made: string[] = [];
  const folder = (files: Record<string, string>): string => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-config-')));
    made.push(dir);
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    return dir;
  };

  after(() => {
    for (const dir of made) rmSync(dir, { recursive: true, force: true });
  });

  it('takes the only config in a subfolder when no map is named', () => {
    const dir = folder({ 'proj/dita-check.json': '{"maps":["book.ditamap"]}' });
    const found = discoverConfig(dir, undefined, undefined);
    assert.strictEqual(found.config?.file, join(dir, 'proj', 'dita-check.json'));
    assert.strictEqual(found.candidates, undefined);
  });

  it('lists the configs of several subprojects instead of picking one', () => {
    const dir = folder({
      'a/dita-check.json': '{"maps":["a.ditamap"]}',
      'b/dita-check.json': '{"maps":["b.ditamap"]}',
    });
    const found = discoverConfig(dir, undefined, undefined);
    assert.strictEqual(found.config, undefined);
    assert.deepStrictEqual(found.candidates, [join(dir, 'a', 'dita-check.json'), join(dir, 'b', 'dita-check.json')]);
  });

  it('does not search downward when a map is named', () => {
    const dir = folder({ 'proj/dita-check.json': '{"maps":["book.ditamap"]}' });
    const found = discoverConfig(dir, join(dir, 'other.ditamap'), undefined);
    assert.strictEqual(found.config, undefined);
    assert.strictEqual(found.candidates, undefined);
  });

  it('stops at the ceiling and at the depth limit', () => {
    const outside = folder({ 'b/dita-check.json': '{"maps":["b.ditamap"]}' });
    assert.deepStrictEqual(discoverConfig(outside, undefined, join(outside, 'a')), {});

    const deep = folder({ 'a/b/c/d/dita-check.json': '{"maps":["d.ditamap"]}' });
    assert.deepStrictEqual(discoverConfig(deep, undefined, undefined), {});
  });
});
