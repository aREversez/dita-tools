import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fixture } from './fixtures';

// The built command, run as a process: what matters to CI is the exit code and what is printed.
const cli = resolve(__dirname, '..', '..', 'dist', 'cli.js');

function run(...args: string[]): { code: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe('dita-check', () => {
  it('exits 1 and prints the findings when the project has an error', () => {
    const r = run(fixture('sample', 'guide.ditamap'), '--root', fixture('sample'));
    assert.strictEqual(r.code, 1);
    assert.match(r.stdout, /^install\.dita:15: error: Referenced topic not found: troubleshooting\.dita \[missing-reference\]$/m);
    assert.match(r.stdout, /^2 issues: 1 error, 1 warning$/m);
    assert.strictEqual(r.stderr, '');
  });

  it('exits 0 for a clean map', () => {
    const r = run(fixture('clean', 'guide.ditamap'), '--root', fixture('clean'));
    assert.strictEqual(r.code, 0);
    assert.strictEqual(r.stdout.trim(), 'no issues');
  });

  it('passes a project that has only warnings, unless --fail-on warning', () => {
    const map = fixture('warning-only', 'guide.ditamap');
    const root = fixture('warning-only');
    assert.strictEqual(run(map, '--root', root).code, 0);
    assert.strictEqual(run(map, '--root', root, '--fail-on', 'warning').code, 1);
  });

  it('prints JSON with --json', () => {
    const r = run(fixture('sample', 'guide.ditamap'), '--root', fixture('sample'), '--json');
    assert.strictEqual(r.code, 1);
    const json = JSON.parse(r.stdout);
    assert.deepStrictEqual(json.findings.map((f: { category: string }) => f.category), ['missing-reference', 'unreferenced-link']);
    assert.deepStrictEqual(json.refused, []);
  });

  it('applies --ditaval', () => {
    const dir = fixture('default-exclude');
    const r = run(`${dir}/guide.ditamap`, '--root', dir, '--ditaval', `${dir}/user.ditaval`);
    assert.strictEqual(r.code, 1);
    assert.doesNotMatch(r.stdout, /missing-for-admins/);
  });

  it('names the files it did not read', () => {
    const r = run(fixture('outside-root', 'repo', 'docs', 'guide.ditamap'), '--root', fixture('outside-root', 'repo'));
    assert.strictEqual(r.code, 1);
    assert.match(r.stdout, /not read:\n {2}\.\.\/outside\/secret\.dita/);
  });

  it('exits 2 when the tool cannot do its job, and prints why on stderr', () => {
    const missing = run(fixture('clean', 'absent.ditamap'));
    assert.strictEqual(missing.code, 2);
    assert.match(missing.stderr, /absent\.ditamap: no such file/);
    assert.strictEqual(missing.stdout, '');

    const badDitaval = run(fixture('clean', 'guide.ditamap'), '--root', fixture('clean'), '--ditaval', fixture('clean', 'broken.ditaval'));
    assert.strictEqual(badDitaval.code, 2);
    assert.match(badDitaval.stderr, /broken\.ditaval/);
  });

  it('exits 2 when the map or the root is the wrong kind of path', () => {
    const map = fixture('clean', 'guide.ditamap');
    const cases: Array<[string[], RegExp]> = [
      [[fixture('clean'), '--root', fixture('clean')], /clean: not a file/],
      [[map, '--root', map], /guide\.ditamap: the root is not a folder/],
      [[map, '--root', fixture('absent')], /absent: no such folder/],
    ];
    for (const [argv, message] of cases) {
      const r = run(...argv);
      assert.strictEqual(r.code, 2, `${argv.join(' ')}\n${r.stdout}`);
      assert.match(r.stderr, message);
      assert.strictEqual(r.stdout, '');
    }
  });

  it('exits 2 on a wrong command line and points at --help', () => {
    const r = run('--fail-on', 'nope', 'x.ditamap');
    assert.strictEqual(r.code, 2);
    assert.match(r.stderr, /--fail-on takes/);
    assert.match(r.stderr, /--help/);
  });

  it('prints the usage and the version', () => {
    const help = run('--help');
    assert.strictEqual(help.code, 0);
    assert.match(help.stdout, /^usage: dita-check <map>/);
    const version = run('--version');
    assert.strictEqual(version.code, 0);
    assert.match(version.stdout, /^\d+\.\d+\.\d+/);
  });
});
