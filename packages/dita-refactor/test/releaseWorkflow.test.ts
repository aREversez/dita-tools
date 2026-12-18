import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parse } from 'yaml';

const file = join(resolve(__dirname, '..', '..', '..', '..'), '.github', 'workflows', 'release-dita-refactor.yml');

interface Step {
  name?: string;
  uses?: string;
  run?: string;
  'working-directory'?: string;
  with?: Record<string, unknown>;
}
interface Workflow {
  on: { push: { tags: string[]; branches?: string[] } };
  permissions: Record<string, string>;
  jobs: Record<string, { steps: Step[] }>;
}

describe('the release workflow', () => {
  let text: string;
  let workflow: Workflow;
  let steps: Step[];
  before(() => {
    text = readFileSync(file, 'utf8');
    workflow = parse(text) as Workflow;
    steps = workflow.jobs.publish.steps;
  });

  const indexOf = (pattern: RegExp): number => steps.findIndex((s) => pattern.test(s.run ?? ''));

  it('runs when a tag dita-refactor-<version> is pushed, and for nothing else', () => {
    assert.deepStrictEqual(workflow.on.push.tags, ['dita-refactor-[0-9]+.[0-9]+.[0-9]+']);
    assert.strictEqual(workflow.on.push.branches, undefined);
    assert.deepStrictEqual(Object.keys(workflow.on), ['push']);
    // GitHub reads + as "one or more of the character before it" and . as itself.
    const re = new RegExp(`^${workflow.on.push.tags[0].replace(/\./g, '\\.')}$`);
    assert.ok(re.test('dita-refactor-0.1.0') && re.test('dita-refactor-12.3.45'));
    assert.ok(!re.test('dita-refactor-0.1') && !re.test('dita-refactor-0.1.0-rc.1') && !re.test('dita-check-0.1.0') && !re.test('v0.1.0'));
  });

  it('publishes with OIDC trusted publishing: it may write its identity token and nothing else, and no token is stored', () => {
    assert.deepStrictEqual(workflow.permissions, { contents: 'read', 'id-token': 'write' });
    assert.ok(!/secrets\.|NODE_AUTH_TOKEN|NPM_TOKEN/.test(text.replace(/^\s*#.*$/gm, '')), 'a token is used');
  });

  it('checks out, installs with npm ci and uses Node 22 with the npm registry', () => {
    assert.ok(steps.some((s) => s.uses?.startsWith('actions/checkout@')));
    const node = steps.find((s) => s.uses?.startsWith('actions/setup-node@'));
    assert.strictEqual(node?.with?.['node-version'], 22);
    assert.strictEqual(node?.with?.['registry-url'], 'https://registry.npmjs.org');
    assert.ok(indexOf(/^npm ci$/) >= 0);
  });

  it('checks the tag and the changelog, runs the whole gate and the pack check, all before it publishes', () => {
    const publish = indexOf(/npm publish/);
    assert.ok(publish > 0);
    for (const [name, pattern] of [
      ['the tag check', /release-tag\.cjs/],
      ['the gate', /^npm run verify$/],
      ['the pack check', /^npm run check:pack$/],
    ] as const) {
      const at = indexOf(pattern);
      assert.ok(at >= 0 && at < publish, `${name} is not before the publish`);
    }
    assert.ok(indexOf(/release-tag\.cjs/) < indexOf(/^npm run verify$/), 'the cheap check goes first');
  });

  it('upgrades npm first, since trusted publishing needs 11.5.1 or later', () => {
    assert.ok(indexOf(/npm install --global npm@/) >= 0 && indexOf(/npm install --global npm@/) < indexOf(/npm publish/));
  });

  it('publishes from the package folder, with provenance, and does not fail when the version is already there', () => {
    const publish = steps[indexOf(/npm publish/)];
    assert.strictEqual(publish['working-directory'], 'packages/dita-refactor');
    assert.match(publish.run ?? '', /npm publish --provenance --access public/);
    assert.match(publish.run ?? '', /npm view "dita-refactor@\$version" version/);
    assert.match(publish.run ?? '', /exit 0/);
  });

  it('runs the pack check in the package folder', () => {
    assert.strictEqual(steps[indexOf(/^npm run check:pack$/)]['working-directory'], 'packages/dita-refactor');
  });

  describe('the publish step, run against a stand-in for npm', function () {
    if (process.platform === 'win32') {
      before(function () {
        this.skip(); // the step is bash, for the runner
      });
    }

    let tmp: string;
    beforeEach(() => {
      tmp = mkdtempSync(join(tmpdir(), 'dita-refactor-'));
      writeFileSync(join(tmp, 'package.json'), '{ "name": "dita-refactor", "version": "0.1.0" }');
      // `npm view` succeeds when the stand-in says the version is on the registry; every call is recorded.
      writeFileSync(join(tmp, 'npm'), '#!/usr/bin/env bash\necho "$*" >> "$CALLS"\nif [ "$1" = view ]; then exit "${ON_REGISTRY:-1}"; fi\nexit 0\n');
      chmodSync(join(tmp, 'npm'), 0o755);
    });
    afterEach(() => rmSync(tmp, { recursive: true, force: true }));

    const publish = (onRegistry: boolean): { code: number | null; calls: string[] } => {
      const calls = join(tmp, 'calls.txt');
      writeFileSync(calls, '');
      const r = spawnSync('bash', ['-e', '-c', steps[indexOf(/npm publish/)].run ?? ''], {
        cwd: tmp,
        encoding: 'utf8',
        env: { PATH: `${tmp}:${process.env.PATH}`, CALLS: calls, ON_REGISTRY: onRegistry ? '0' : '1' },
      });
      return { code: r.status, calls: readFileSync(calls, 'utf8').split('\n').filter(Boolean) };
    };

    it('publishes a version that is not on the registry, with provenance', () => {
      assert.deepStrictEqual(publish(false), { code: 0, calls: ['view dita-refactor@0.1.0 version', 'publish --provenance --access public'] });
    });

    it('does not publish, and does not fail, when the version is already there, so that a rerun of a tag stays green', () => {
      assert.deepStrictEqual(publish(true), { code: 0, calls: ['view dita-refactor@0.1.0 version'] });
    });
  });
});
