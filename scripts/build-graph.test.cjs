'use strict';

// The build order is no longer written in the build scripts: it is the "references" of the tsconfig files, which
// `tsc -b` follows. That order is only as good as the references, and a forgotten one does not show while dist is
// already there (a stale dist/ is enough for the compiler to find the types) but on a clean checkout, i.e. in CI.
// These tests hold the references to what the packages say they depend on.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const packagesDir = path.join(root, 'packages');

const packages = fs
  .readdirSync(packagesDir, { withFileTypes: true })
  .filter((e) => e.isDirectory() && fs.existsSync(path.join(packagesDir, e.name, 'package.json')))
  .map((e) => {
    const dir = path.join(packagesDir, e.name);
    return { dir, manifest: readJson(path.join(dir, 'package.json')), tsconfig: readJson(path.join(dir, 'tsconfig.json')) };
  });
const byName = new Map(packages.map((p) => [p.manifest.name, p]));

const referencesOf = (pkg) => (pkg.tsconfig.references || []).map((r) => path.resolve(pkg.dir, r.path));

test('a package that depends on another package of the workspace references its project', () => {
  for (const pkg of packages) {
    const used = Object.keys({ ...pkg.manifest.dependencies, ...pkg.manifest.devDependencies })
      .filter((name) => byName.has(name))
      .map((name) => byName.get(name).dir);
    assert.deepEqual(referencesOf(pkg).sort(), used.sort(), `${pkg.manifest.name}: tsconfig.json "references" and the workspace dependencies differ`);
  }
});

test('a project that is referenced is composite, which is what tsc -b asks of it', () => {
  const referenced = new Set(packages.flatMap(referencesOf));
  for (const pkg of packages.filter((p) => referenced.has(p.dir))) {
    assert.equal(pkg.tsconfig.compilerOptions.composite, true, `${pkg.manifest.name} is referenced but not composite`);
  }
});

test('the root tsconfig.json lists every package, so that `tsc -b` builds all of them', () => {
  const listed = readJson(path.join(root, 'tsconfig.json')).references.map((r) => path.resolve(root, r.path));
  assert.deepEqual(listed.sort(), packages.map((p) => p.dir).sort());
});

test('the build info stays in dist (it goes with it when dist is deleted) and is not published', () => {
  // tsc -b treats a project as up to date by its build info alone: with the file outside dist/, deleting dist/ and
  // building again would produce nothing.
  for (const pkg of packages) {
    assert.equal(pkg.tsconfig.compilerOptions.tsBuildInfoFile, './dist/tsconfig.tsbuildinfo', pkg.manifest.name);
    assert.ok(pkg.manifest.files.includes('!dist/**/*.tsbuildinfo'), `${pkg.manifest.name}: "files" must leave the build info out of the tarball`);
  }
});

test('no package builds another by hand any more', () => {
  for (const pkg of packages) {
    assert.doesNotMatch(pkg.manifest.scripts.build, /--prefix|npm run/, pkg.manifest.name);
    assert.match(pkg.manifest.scripts.build, /^tsc -b /, pkg.manifest.name);
  }
});

// `@dita-viewer/core/internal` carries no semver promise: any core release may rename or remove a name in it. A
// package that imports it is safe only while it depends on the one core version it was built and tested with.
test('a package that imports core internals pins core to an exact version', () => {
  const importsInternal = (dir) =>
    fs
      .readdirSync(path.join(dir, 'src'), { recursive: true })
      .filter((f) => f.endsWith('.ts'))
      .some((f) => /['"]@dita-viewer\/core\/internal['"]/.test(fs.readFileSync(path.join(dir, 'src', f), 'utf8')));
  const users = packages.filter((p) => importsInternal(p.dir));
  assert.ok(users.length > 0, 'no package imports core internals: drop this test with the last import');
  for (const pkg of users) {
    for (const section of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      const range = pkg.manifest[section]?.['@dita-viewer/core'];
      if (range !== undefined) assert.match(range, /^\d+\.\d+\.\d+$/, `${pkg.manifest.name} ${section}`);
    }
    assert.ok(pkg.manifest.dependencies?.['@dita-viewer/core'], `${pkg.manifest.name} does not depend on core`);
  }
});
