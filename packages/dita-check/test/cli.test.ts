import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fixture } from './fixtures';

// The built command, run as a process: what matters to CI is the exit code and what is printed.
const cli = resolve(__dirname, '..', '..', 'dist', 'cli.js');

// The package folder holds no dita-check.json, so a run without a cwd of its own finds no config.
const packageDir = resolve(__dirname, '..', '..');

function runIn(cwd: string, ...args: string[]): { code: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', cwd });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

function run(...args: string[]): { code: number | null; stdout: string; stderr: string } {
  return runIn(packageDir, ...args);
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
    assert.match(help.stdout, /^usage: dita-check \[<map>\.\.\.\]/);
    const version = run('--version');
    assert.strictEqual(version.code, 0);
    assert.match(version.stdout, /^\d+\.\d+\.\d+/);
  });

  describe('several maps and the config file', () => {
    const multi = fixture('multi');

    it('checks the maps it is given together', () => {
      const r = run(`${multi}/a.ditamap`, `${multi}/b.ditamap`, '--root', multi);
      assert.strictEqual(r.code, 0);
      assert.strictEqual(r.stdout.trim(), 'no issues');
    });

    it('lists the maps in the JSON', () => {
      const r = run(`${multi}/a.ditamap`, `${multi}/b.ditamap`, '--root', multi, '--json');
      assert.deepStrictEqual(JSON.parse(r.stdout).maps, ['a.ditamap', 'b.ditamap']);
    });

    it('takes the maps from dita-check.json in the folder it runs in', () => {
      const r = runIn(multi);
      assert.strictEqual(r.code, 0);
      assert.strictEqual(r.stdout.trim(), 'no issues');
    });

    it('takes the config named with --config, and gives a map a DITAVAL of its own', () => {
      const r = runIn(packageDir, '--config', `${multi}/per-map-ditaval.json`);
      // The map with a DITAVAL is checked alone, so the topic the other map links to is in no map it can see.
      assert.strictEqual(r.code, 0);
      assert.match(r.stdout, /^a\.dita:5: warning: Link target is not referenced in any map: shared\.dita \[unreferenced-link\]$/m);
    });

    it('takes failOn from the config, and lets the command line override it', () => {
      const dir = fixture('warning-only');
      assert.strictEqual(runIn(dir).code, 1);
      assert.strictEqual(runIn(dir, '--fail-on', 'error').code, 0);
    });

    it('switches checks off with the config', () => {
      const r = runIn(fixture('warning-only'), '--config', 'quiet.json');
      assert.strictEqual(r.code, 0);
      assert.strictEqual(r.stdout.trim(), 'no issues');
    });

    it('uses the maps of the command line instead of the config\'s, and its root', () => {
      const clean = fixture('clean');
      const r = runIn(fixture('warning-only'), `${clean}/guide.ditamap`, '--root', clean);
      assert.strictEqual(r.code, 0, r.stdout);
      assert.strictEqual(r.stdout.trim(), 'no issues');
    });

    it('exits 2 when the config is wrong, naming the file and the key', () => {
      const r = runIn(fixture('bad-config'));
      assert.strictEqual(r.code, 2);
      assert.match(r.stderr, /dita-check\.json: unknown key "failon"/);
      assert.strictEqual(r.stdout, '');
    });

    it('exits 2 when the config it was told to read is not there', () => {
      const r = run('--config', fixture('multi', 'absent.json'));
      assert.strictEqual(r.code, 2);
      assert.match(r.stderr, /absent\.json/);
    });

    it('exits 2 when no map is given anywhere, and says where one can be', () => {
      const r = run();
      assert.strictEqual(r.code, 2);
      assert.match(r.stderr, /no map given.*dita-check\.json/);
    });

    it('exits 2 for one DITAVAL and several maps', () => {
      const r = run(`${multi}/a.ditamap`, `${multi}/b.ditamap`, '--ditaval', `${multi}/b.ditaval`, '--root', multi);
      assert.strictEqual(r.code, 2);
      assert.match(r.stderr, /one map|config/);
    });
  });
});
