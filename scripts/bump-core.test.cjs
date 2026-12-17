'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { rewritePins, bump, dropCoreLockEntries, EXACT_VERSION } = require('./bump-core.cjs');

const manifest = (core, extra = '') => `{
  "name": "x",
  "version": "0.1.0",
  "dependencies": {
    "@dita-viewer/core": "${core}",
    "dita-project": "0.1.0"
  }${extra}
}
`;

function project(pins) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bump-core-')));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'root', private: true, workspaces: ['packages/*'] }));
  for (const [name, text] of Object.entries(pins)) {
    fs.mkdirSync(path.join(root, 'packages', name), { recursive: true });
    fs.writeFileSync(path.join(root, 'packages', name, 'package.json'), text);
  }
  return root;
}

test('only the version changes; the rest of the file is byte for byte the same', () => {
  const { text, changes } = rewritePins(manifest('1.5.0'), '1.6.0');
  assert.equal(text, manifest('1.6.0'));
  assert.deepEqual(changes, [{ section: 'dependencies', from: '1.5.0', to: '1.6.0' }]);
});

test('a pin that is already at the version is left alone and not reported as a change', () => {
  const { text, changes } = rewritePins(manifest('1.6.0'), '1.6.0');
  assert.equal(text, manifest('1.6.0'));
  assert.deepEqual(changes, []);
});

test('a mention of core outside the dependency sections is not touched', () => {
  const before = `{
  "name": "x",
  "config": {
    "@dita-viewer/core": "1.5.0"
  },
  "devDependencies": {
    "@dita-viewer/core": "1.5.0"
  }
}
`;
  const { text, changes } = rewritePins(before, '1.6.0');
  assert.match(text, /"config": \{\n {4}"@dita-viewer\/core": "1\.5\.0"/);
  assert.match(text, /"devDependencies": \{\n {4}"@dita-viewer\/core": "1\.6\.0"/);
  assert.equal(changes.length, 1);
});

test('a range is refused, because the pins are exact on purpose', () => {
  for (const bad of ['^1.6.0', '~1.6.0', '1.6', 'latest', '>=1.6.0', '']) {
    assert.equal(EXACT_VERSION.test(bad), false, bad);
  }
  for (const good of ['1.6.0', '2.0.0-rc.1', '1.6.0+build.5']) {
    assert.equal(EXACT_VERSION.test(good), true, good);
  }
  const root = project({ a: manifest('1.5.0') });
  assert.throws(() => bump(root, '^1.6.0'), /not an exact version/);
  assert.match(fs.readFileSync(path.join(root, 'packages/a/package.json'), 'utf8'), /"1\.5\.0"/);
});

test('every workspace that uses core is rewritten, others are skipped', () => {
  const root = project({
    a: manifest('1.5.0'),
    b: manifest('1.4.0'),
    c: '{\n  "name": "c",\n  "dependencies": {\n    "left-pad": "1.0.0"\n  }\n}\n',
  });
  const report = bump(root, '1.6.0');
  assert.deepEqual(report.map((r) => r.file.replace(/\\/g, '/')), ['packages/a/package.json', 'packages/b/package.json']);
  for (const name of ['a', 'b']) {
    assert.equal(fs.readFileSync(path.join(root, 'packages', name, 'package.json'), 'utf8'), manifest('1.6.0'));
  }
  assert.match(fs.readFileSync(path.join(root, 'packages/c/package.json'), 'utf8'), /left-pad/);
});

test('--dry-run reports the changes and writes nothing', () => {
  const root = project({ a: manifest('1.5.0') });
  const report = bump(root, '1.6.0', { dryRun: true });
  assert.equal(report[0].changes.length, 1);
  assert.equal(fs.readFileSync(path.join(root, 'packages/a/package.json'), 'utf8'), manifest('1.5.0'));
});

test('the lockfile entries of core are dropped, hoisted and nested, and nothing else in the lockfile changes', () => {
  const root = project({ a: manifest('1.5.0') });
  const lock = {
    name: 'root',
    lockfileVersion: 3,
    packages: {
      '': { name: 'root' },
      'node_modules/@dita-viewer/core': { version: '1.5.0' },
      'node_modules/sax': { version: '1.4.1' },
      'packages/a': { version: '0.1.0', dependencies: { '@dita-viewer/core': '1.5.0' } },
      'packages/a/node_modules/@dita-viewer/core': { version: '1.4.0' },
      'node_modules/@dita-viewer/core-extra': { version: '1.0.0' },
    },
  };
  fs.writeFileSync(path.join(root, 'package-lock.json'), `${JSON.stringify(lock, null, 2)}\n`);
  const removed = dropCoreLockEntries(root);
  assert.deepEqual(removed.sort(), ['node_modules/@dita-viewer/core', 'packages/a/node_modules/@dita-viewer/core']);
  const after = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.deepEqual(Object.keys(after.packages), ['', 'node_modules/sax', 'packages/a', 'node_modules/@dita-viewer/core-extra']);
  assert.equal(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8').endsWith('}\n'), true);
});

test('a project without a lockfile, or a lockfile without core, is left alone', () => {
  const root = project({ a: manifest('1.5.0') });
  assert.deepEqual(dropCoreLockEntries(root), []);
  const text = `${JSON.stringify({ lockfileVersion: 3, packages: { '': {} } })}`;
  fs.writeFileSync(path.join(root, 'package-lock.json'), text);
  assert.deepEqual(dropCoreLockEntries(root), []);
  assert.equal(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'), text);
});
