const test = require('node:test');
const assert = require('node:assert');
const { resolve } = require('node:path');
const { readPackages, waves, release } = require('./release.cjs');

const pkg = (name, ...deps) => ({ name, dir: name, version: '1.0.0', deps: deps.map((d) => [d, '1.0.0']) });
const PACKAGES = [pkg('app', 'lib'), pkg('lib')];

/** git, npm and the clock, in memory. A pushed tag is published at the next sleep, unless it is in `fails`. */
function fake({ published = [], remote = {}, fails = [], dirty = [], changed = [] } = {}) {
  const there = new Set(published);
  const queued = [];
  const pushes = [];
  let time = 0;
  return {
    pushes,
    published: async (name, version) => there.has(`${name}-${version}`),
    head: () => 'head',
    treeProblems: () => dirty,
    tagProblems: () => [],
    remoteTag: (tag) => remote[tag] ?? null,
    localTag: () => null,
    changedSince: (tag) => changed.includes(tag),
    pushTag: (tag) => {
      pushes.push([tag, [...there]]);
      if (!fails.includes(tag)) queued.push(tag);
    },
    now: () => time,
    sleep: async (ms) => {
      time += ms;
      for (const tag of queued.splice(0)) there.add(tag);
    },
    log: () => {},
  };
}

test('a package comes after what it depends on', () => {
  assert.deepStrictEqual(waves(PACKAGES).map((g) => g.map((p) => p.name)), [['lib'], ['app']]);
  assert.throws(() => waves([pkg('a', 'b'), pkg('b', 'a')]), /circle/);
});

test('a dependent is tagged only when its dependency is on npm', async () => {
  const world = fake();
  await release(PACKAGES, world);
  assert.deepStrictEqual(world.pushes, [['lib-1.0.0', []], ['app-1.0.0', ['lib-1.0.0']]]);
});

test('a published package is left out, and a dry run pushes nothing', async () => {
  const world = fake({ published: ['lib-1.0.0'] });
  await release(PACKAGES, world, { dryRun: true });
  assert.deepStrictEqual(world.pushes, []);
  await release(PACKAGES, world);
  assert.deepStrictEqual(world.pushes.map(([tag]) => tag), ['app-1.0.0']);
});

test('nothing is pushed when a check fails', async () => {
  for (const world of [fake({ dirty: ['there are uncommitted changes'] }), fake({ remote: { 'app-1.0.0': 'older00' } })]) {
    await assert.rejects(release(PACKAGES, world), /nothing was pushed/);
    assert.deepStrictEqual(world.pushes, []);
  }
});

test('a published dependency whose source has changed since its release stops the release', async () => {
  const world = fake({ published: ['lib-1.0.0'], changed: ['lib-1.0.0'] });
  await assert.rejects(release(PACKAGES, world), /app depends on lib 1\.0\.0, whose source has changed/);
  assert.deepStrictEqual(world.pushes, []);
});

test('a release that does not appear stops before its dependents', async () => {
  const world = fake({ fails: ['lib-1.0.0'] });
  await assert.rejects(release(PACKAGES, world, { pollMs: 10, timeoutMs: 30 }), /not on npm.*lib-1\.0\.0/);
  assert.deepStrictEqual(world.pushes.map(([tag]) => tag), ['lib-1.0.0']);
});

test('a tag already pushed for this commit is waited for, not pushed again', async () => {
  const world = fake({ remote: { 'lib-1.0.0': 'head' } });
  await assert.rejects(release(PACKAGES, world, { pollMs: 10, timeoutMs: 30 }), /lib-1\.0\.0/);
  assert.deepStrictEqual(world.pushes, []);
});

test('the real workspace has an order', () => {
  const packages = readPackages(resolve(__dirname, '..'));
  assert.strictEqual(waves(packages).flat().length, packages.length);
});
