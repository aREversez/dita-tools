'use strict';

// The perf harness is not run at full size here (that is `npm run perf`), but it must not rot: the generator has to
// make the same project from the same seed, and the runner has to agree with the tools on a small one. Only counts
// are checked, never time, so this holds on every runner.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { generate, DEFECTS } = require('./perf/generate.cjs');
const { treeHash } = require('./perf.cjs');

function inTempDir(body) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'dita-perf-test-'));
  try {
    return body(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

const made = (options) => inTempDir((dir) => ({ manifest: generate(dir, options), hash: treeHash(dir) }));

test('the same seed makes the same project, byte for byte, and another seed another one', () => {
  const a = made({ seed: 7, topics: 60, maps: 5 });
  const b = made({ seed: 7, topics: 60, maps: 5 });
  assert.deepEqual(a.manifest, b.manifest);
  assert.equal(a.hash, b.hash);
  assert.notEqual(made({ seed: 8, topics: 60, maps: 5 }).hash, a.hash);
});

test('the manifest says what is on disk', () => {
  inTempDir((dir) => {
    const m = generate(dir, { seed: 1, topics: 60, maps: 5 });
    const files = [];
    const walk = (folder) => {
      for (const e of fs.readdirSync(folder, { withFileTypes: true })) (e.isDirectory() ? walk(path.join(folder, e.name)) : files.push(path.join(folder, e.name)));
    };
    walk(dir);
    assert.equal(files.length, m.files);
    assert.equal(m.topics, 60);
    assert.equal(m.defects.moved.length, DEFECTS.moved);
    assert.equal(m.defects.nowhere.length, DEFECTS.nowhere);
    assert.equal(m.defects.ambiguous.length, DEFECTS.ambiguous);
    assert.equal(m.defects.undefinedKeys.length, DEFECTS.undefinedKeys);
    assert.equal(files.map((f) => fs.readFileSync(f, 'utf8').split(' conref="').length - 1).reduce((a, b) => a + b, 0), m.conrefs);
    // No file is written with a carriage return: the bytes must not depend on the platform.
    for (const f of files) assert.ok(!fs.readFileSync(f).includes(13), `${f} has a carriage return`);
  });
});

test('a project too small to hold the defects is refused', () => {
  inTempDir((dir) => assert.throws(() => generate(dir, { topics: 10, maps: 4 }), /too small/));
});

test('the runner agrees with the tools on a small project', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'perf.cjs'), '--topics', '60', '--maps', '5', '--no-budget'], { encoding: 'utf8' });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /all counts as written/);
  for (const name of ['dita-check terms', 'dita-search index', 'dita-search query', 'dita-corpus']) assert.match(r.stdout, new RegExp(`^${name} +[0-9.]+ s`, 'm'));
});
