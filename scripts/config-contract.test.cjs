'use strict';

// dita-check.json is one file read by five tools. Each tool has its own reader of it, and each one rejects a key or a
// check name it does not know, because a typo would otherwise switch off a check that someone meant to keep. The
// price of that strictness is that the readers must agree: a key that dita-check accepts and dita-mcp refuses makes
// the same file pass in a CI job and fail in an agent's session, with an error that blames the file.
//
// The readers are copies (project loading is shared in dita-project, the config reader is not, because each tool
// turns the keys it uses into its own types). So this test holds them to one contract:
//
//   - all five list the same top-level keys;
//   - a file that uses every key and every nested key is accepted by all five, and it does use every key that
//     dita-check lists, so a key added to dita-check without a line here fails this test, and once it is added here
//     the four other tools fail it until they accept the key too;
//   - for a table of files, valid and not, all five give the same verdict (not the same words: each tool says what to
//     do in its own terms).
//
// It reads the built readers (packages/<tool>/dist/config.js), so it runs after the build, as `npm run verify` does.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const TOOLS = ['dita-check', 'dita-fix', 'dita-mcp', 'dita-text', 'dita-search'];
const FILE = path.join(root, 'dita-check.json');

const readers = Object.fromEntries(
  TOOLS.map((tool) => {
    const built = path.join(root, 'packages', tool, 'dist', 'config.js');
    assert.ok(fs.existsSync(built), `${built} is missing: build first (npm run build)`);
    return [tool, require(built)];
  }),
);

const sourceOf = (tool) => fs.readFileSync(path.join(root, 'packages', tool, 'src', 'config.ts'), 'utf8');
const listIn = (source, name) => {
  const match = new RegExp(`const ${name}(?::[^=]+)? = \\[([^\\]]*)\\]`).exec(source);
  assert.ok(match, `${name} is not in the source any more: update this test`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
};

// The check names a config may switch: core's list less the two that cannot be set (see the readers).
const { CHECK_IDS } = require('@dita-viewer/core');
const SWITCHABLE = CHECK_IDS.filter((id) => id !== 'useDitaval' && id !== 'includeRemote');

/** Whether a reader takes the file: true, or the message it refused with. */
function verdict(tool, config) {
  try {
    readers[tool].parseConfig(typeof config === 'string' ? config : JSON.stringify(config), FILE);
    return true;
  } catch (err) {
    assert.ok(err instanceof readers[tool].ConfigError, `${tool} threw something that is not a ConfigError: ${err}`);
    return err.message;
  }
}

test('the five readers list the same top-level keys', () => {
  const keys = Object.fromEntries(TOOLS.map((tool) => [tool, listIn(sourceOf(tool), 'TOP_LEVEL_KEYS')]));
  for (const tool of TOOLS) assert.deepEqual(keys[tool], keys['dita-check'], `${tool} lists other keys than dita-check`);
});

test('the five readers list the same keys under "orphans"', () => {
  const keys = Object.fromEntries(TOOLS.map((tool) => [tool, listIn(sourceOf(tool), 'ORPHAN_KEYS')]));
  for (const tool of TOOLS) assert.deepEqual(keys[tool], keys['dita-check'], `${tool} lists other keys than dita-check`);
});

test('the five readers list the same keys under "profiling"', () => {
  const keys = Object.fromEntries(TOOLS.map((tool) => [tool, listIn(sourceOf(tool), 'PROFILING_KEYS')]));
  for (const tool of TOOLS) assert.deepEqual(keys[tool], keys['dita-check'], `${tool} lists other keys than dita-check`);
});

test('a file that uses every key is accepted by all five', () => {
  const full = {
    root: '.',
    failOn: 'warning',
    baseline: 'dita-check-baseline.json',
    maps: ['guide.ditamap', { map: 'other.ditamap', ditaval: 'web.ditaval' }],
    checks: { ...Object.fromEntries(SWITCHABLE.map((id) => [id, false])), includeRemote: false },
    profiling: { attributes: { audience: ['admin', 'user'], region: [] }, singleValue: ['platform'] },
    orphans: { ignore: ['drafts'] },
    terms: ['terms.json'],
  };
  // the file must really use every key dita-check lists, or a new key would never be tried here
  const listed = listIn(sourceOf('dita-check'), 'TOP_LEVEL_KEYS');
  assert.deepEqual(Object.keys(full).sort(), [...listed].sort(), 'dita-check lists a key this test does not use: add it to `full`');
  const nested = listIn(sourceOf('dita-check'), 'ORPHAN_KEYS');
  assert.deepEqual(Object.keys(full.orphans).sort(), [...nested].sort(), 'dita-check lists an orphans key this test does not use: add it to `full`');
  const profilingNested = listIn(sourceOf('dita-check'), 'PROFILING_KEYS');
  assert.deepEqual(Object.keys(full.profiling).sort(), [...profilingNested].sort(), 'dita-check lists a profiling key this test does not use: add it to `full`');
  for (const tool of TOOLS) assert.equal(verdict(tool, full), true, `${tool} refuses a file dita-check takes: ${verdict(tool, full)}`);
});

const CASES = [
  ['an empty object', {}, true],
  ['root only', { root: '..' }, true],
  ['maps as strings', { maps: ['a.ditamap', 'b.ditamap'] }, true],
  ['a map with a DITAVAL', { maps: [{ map: 'a.ditamap', ditaval: 'a.ditaval' }] }, true],
  ['failOn error', { failOn: 'error' }, true],
  ['orphans switched on or off', { orphans: true }, true],
  ['terms as one path', { terms: 'terms.json' }, true],
  ['terms as a list of paths', { terms: ['terms.json', 'more-terms.json'] }, true],
  ['includeRemote false, which says what is true', { checks: { includeRemote: false } }, true],
  ['profiling with attributes and singleValue', { profiling: { attributes: { audience: ['admin'] }, singleValue: ['audience'] } }, true],
  ['profiling with an empty value list, which allows any value', { profiling: { attributes: { region: [] } } }, true],
  ['profiling as an empty object', { profiling: {} }, true],

  ['an unknown top-level key', { foo: 1 }, false],
  ['a misspelled key', { failon: 'error' }, false],
  ['text that is not JSON', '{ not json', false],
  ['an array', [], false],
  ['a root that is not a path', { root: 5 }, false],
  ['a failOn that is not one of the two', { failOn: 'fatal' }, false],
  ['a baseline that is empty', { baseline: '' }, false],
  ['maps that is not a list', { maps: 'a.ditamap' }, false],
  ['maps that is empty', { maps: [] }, false],
  ['a map entry that is a number', { maps: [5] }, false],
  ['an unknown check', { checks: { noSuchCheck: true } }, false],
  ['a check that is not a boolean', { checks: { [SWITCHABLE[0]]: 'yes' } }, false],
  ['useDitaval, which cannot be set', { checks: { useDitaval: true } }, false],
  ['includeRemote true, since web links are not tested', { checks: { includeRemote: true } }, false],
  ['an unknown key under orphans', { orphans: { skip: [] } }, false],
  ['orphans.ignore that is not a list of paths', { orphans: { ignore: [''] } }, false],
  ['profiling that is not an object', { profiling: 5 }, false],
  ['an unknown key under profiling', { profiling: { attrs: {} } }, false],
  ['profiling.attributes that is not an object', { profiling: { attributes: [] } }, false],
  ['an attribute value list that is not a list of strings', { profiling: { attributes: { audience: [1] } } }, false],
  ['an empty attribute name', { profiling: { attributes: { '': ['x'] } } }, false],
  ['profiling.singleValue that is not a list of names', { profiling: { singleValue: [''] } }, false],
  ['profiling.singleValue that is not a list', { profiling: { singleValue: 'platform' } }, false],
  ['terms that is not a path or a list', { terms: 5 }, false],
  ['terms that is an empty path', { terms: '' }, false],
  ['terms that is an empty list', { terms: [] }, false],
  ['a term path that is empty', { terms: ['terms.json', ''] }, false],
];

test('all five accept a file that starts with a byte order mark', () => {
  const got = Object.fromEntries(TOOLS.map((tool) => [tool, verdict(tool, `\uFEFF${JSON.stringify({ maps: ['a.ditamap'] })}`)]));
  for (const tool of TOOLS) assert.equal(got[tool], true, `${tool} refused: ${got[tool]}`);
});

for (const [name, config, valid] of CASES) {
  test(`all five ${valid ? 'accept' : 'refuse'} ${name}`, () => {
    const got = Object.fromEntries(TOOLS.map((tool) => [tool, verdict(tool, config)]));
    for (const tool of TOOLS) {
      assert.equal(got[tool] === true, valid, `${tool} ${valid ? `refused: ${got[tool]}` : 'accepted it'} (${JSON.stringify(got)})`);
    }
  });
}
