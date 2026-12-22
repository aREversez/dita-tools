'use strict';

// CI runs check:pack before a tag is pushed. It packs the workspace packages together and hands each package's
// check:pack the tarballs of the workspace packages it depends on, so a pin to a version that is not on npm yet is
// installed from the workspace instead of the registry. These hold the CI job and that hand-over to what they should be.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('yaml');
const { workspaceDependencyClosure, workspacePackages } = require('./check-pack.cjs');

const root = path.resolve(__dirname, '..');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

test('the root check:pack script packs and checks every workspace package', () => {
  const manifest = readJson(path.join(root, 'package.json'));
  assert.equal(manifest.scripts['check:pack'], 'node scripts/check-pack.cjs');
  assert.ok(fs.existsSync(path.join(root, 'scripts', 'check-pack.cjs')));
  assert.match(manifest.scripts.test, /scripts\/check-pack\.test\.cjs/, 'the test runs in npm test');
});

test('CI runs the workspace pack check after installing the repository, before a tag is pushed', () => {
  const workflow = parse(fs.readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8'));
  const job = workflow.jobs.pack;
  assert.ok(job, 'ci.yml has a pack job');
  const runs = job.steps.map((step) => step.run).filter(Boolean);
  const ci = runs.indexOf('npm ci');
  const pack = runs.indexOf('npm run check:pack');
  assert.ok(ci >= 0 && pack > ci, `the pack check runs after npm ci: ${JSON.stringify(runs)}`);
  assert.equal(job.steps.find((step) => step.uses?.startsWith('actions/setup-node@'))?.with?.['node-version'], 22);
});

test('every package check:pack installs the workspace tarballs that answer an unreleased pin', () => {
  for (const pkg of workspacePackages(root)) {
    const script = fs.readFileSync(path.join(pkg.dir, 'scripts', 'check-pack.cjs'), 'utf8');
    assert.match(script, /DITA_CHECK_PACK_WITH/, `${pkg.manifest.name}: reads the workspace tarball list`);
    assert.match(script, /\.\.\.extra/, `${pkg.manifest.name}: installs them beside its own tarball`);
    assert.match(script, /delimiter/, `${pkg.manifest.name}: splits the list by the platform delimiter`);
  }
});

test('the closure gives each package the other workspace packages it needs, directly or through another one', () => {
  const byName = new Map([
    ['a', { manifest: { name: 'a', dependencies: { b: '1.0.0', '@scope/ext': '2.0.0' } } }],
    ['b', { manifest: { name: 'b', dependencies: { c: '1.0.0' } } }],
    ['c', { manifest: { name: 'c', dependencies: {} } }],
  ]);
  assert.deepEqual(workspaceDependencyClosure('a', byName), ['b', 'c']);
  assert.deepEqual(workspaceDependencyClosure('b', byName), ['c']);
  assert.deepEqual(workspaceDependencyClosure('c', byName), []);

  const packages = workspacePackages(root);
  const actual = new Map(packages.map((pkg) => [pkg.manifest.name, pkg]));
  for (const pkg of packages) {
    assert.ok(!workspaceDependencyClosure(pkg.manifest.name, actual).includes(pkg.manifest.name), pkg.manifest.name);
  }
});
