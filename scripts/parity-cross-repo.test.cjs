'use strict';

// The cross-repository parity job (.github/workflows/parity.yml) runs the extension's production runner and
// dita-check's checkMaps over the same core fixture with one core build. These hold the workflow and the
// script's version guard to what they should be; the script itself is exercised by the job it wires.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { parse } = require('yaml');

const root = path.resolve(__dirname, '..');

test('the parity workflow runs both adapters over one core build, on dev and on a schedule', () => {
  const workflow = parse(fs.readFileSync(path.join(root, '.github', 'workflows', 'parity.yml'), 'utf8'));
  assert.ok(workflow.on.push.branches.includes('dev'), 'runs on pushes to dev');
  assert.ok(workflow.on.pull_request.branches.includes('dev'), 'runs on PRs to dev');
  assert.ok(Array.isArray(workflow.on.schedule) && workflow.on.schedule.length > 0, 'a scheduled run catches drift between releases');
  const steps = workflow.jobs.parity.steps;
  const checkouts = steps.filter((s) => s.uses && s.uses.startsWith('actions/checkout@'));
  assert.equal(checkouts.length, 2, 'checks out both repositories');
  const ext = checkouts.find((s) => s.with && s.with.repository === 'aREversez/VS-Code-DITA-Viewer');
  assert.ok(ext, 'checks out the extension repository');
  assert.equal(ext.with.ref, 'dev');
  const own = checkouts.find((s) => s !== ext);
  assert.equal(own.with.ref, "${{ github.event_name == 'schedule' && 'dev' || '' }}", 'a scheduled run, which starts on the default branch, tests dev too');
  const runs = steps.map((s) => s.run).filter(Boolean);
  const joined = runs.join('\n');
  assert.match(joined, /npm pack -w @dita-viewer\/core/, 'packs the extension workspace core');
  const pin = joined.indexOf('node scripts/pin-local-core.mjs');
  assert.ok(pin >= 0 && pin < joined.indexOf('npm install'), 'replaces the exact pins with the packed core before installing');
  assert.match(joined, /npm run build/, 'builds dita-tools against that core');
  const diff = runs.findIndex((r) => /parity-cross-repo\.mjs/.test(r));
  const install = runs.findIndex((r) => /npm install/.test(r));
  assert.ok(diff > install && install >= 0, 'the diff runs after the install and build');
  assert.ok(fs.existsSync(path.join(root, 'scripts', 'parity-cross-repo.mjs')));
});

test('the parity script refuses to diff two different core versions', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dita-parity-guard-'));
  try {
    fs.mkdirSync(path.join(dir, 'packages', 'core'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'packages', 'core', 'package.json'), JSON.stringify({ name: '@dita-viewer/core', version: '0.0.0-parity-guard' }));
    let status = 0;
    let stderr = '';
    try {
      execFileSync(process.execPath, [path.join(root, 'scripts', 'parity-cross-repo.mjs'), '--extension', dir], { encoding: 'utf8' });
    } catch (error) {
      status = error.status;
      stderr = error.stderr;
    }
    assert.equal(status, 2, 'exits 2, not a diff result');
    assert.match(stderr, /core versions differ/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the pin script points every core dependency at the tarball and nothing else', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dita-parity-pin-'));
  try {
    const manifest = (name, fields) => {
      fs.mkdirSync(path.join(dir, 'packages', name), { recursive: true });
      fs.writeFileSync(path.join(dir, 'packages', name, 'package.json'), JSON.stringify({ name, ...fields }));
    };
    manifest('uses-core', { dependencies: { '@dita-viewer/core': '1.0.0', other: '2.0.0' } });
    manifest('core-in-dev', { devDependencies: { '@dita-viewer/core': '1.0.0', other: '2.0.0' } });
    manifest('core-in-optional', { optionalDependencies: { '@dita-viewer/core': '1.0.0' } });
    manifest('core-in-peer', { peerDependencies: { '@dita-viewer/core': '1.0.0' } });
    manifest('no-core', { dependencies: { other: '2.0.0' } });
    fs.writeFileSync(path.join(dir, 'core.tgz'), '');
    const script = path.join(root, 'scripts', 'pin-local-core.mjs');
    execFileSync(process.execPath, [script, 'core.tgz'], { cwd: dir });
    const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, 'packages', name, 'package.json'), 'utf8'));
    const tarball = `file:${path.join(fs.realpathSync(dir), 'core.tgz')}`;
    assert.deepEqual(read('uses-core').dependencies, { '@dita-viewer/core': tarball, other: '2.0.0' });
    assert.deepEqual(read('core-in-dev').devDependencies, { '@dita-viewer/core': tarball, other: '2.0.0' });
    assert.deepEqual(read('core-in-optional').optionalDependencies, { '@dita-viewer/core': tarball });
    assert.deepEqual(read('core-in-peer').peerDependencies, { '@dita-viewer/core': tarball });
    assert.deepEqual(read('no-core').dependencies, { other: '2.0.0' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
