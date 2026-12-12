import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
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

  describe('the baseline', () => {
    const sample = fixture('sample');
    const map = `${sample}/guide.ditamap`;

    it('fails only on what the baseline does not cover', () => {
      const covered = run(map, '--root', sample, '--baseline', `${sample}/baseline.json`);
      assert.strictEqual(covered.code, 0);
      assert.match(covered.stdout, /^no new issues$/m);
      assert.match(covered.stdout, /^note: 2 known issues are in the baseline$/m);
      assert.doesNotMatch(covered.stdout, /troubleshooting\.dita \[/);

      const partial = run(map, '--root', sample, '--baseline', `${sample}/baseline-partial.json`);
      assert.strictEqual(partial.code, 1);
      assert.match(partial.stdout, /^install\.dita:15: error: Referenced topic not found: troubleshooting\.dita \[missing-reference\]$/m);
      assert.doesNotMatch(partial.stdout, /warning/);
      assert.match(partial.stdout, /^1 new issue: 1 error$/m);
      assert.match(partial.stdout, /^note: 1 known issue is in the baseline$/m);
    });

    it('says when the baseline lists issues that no longer occur', () => {
      const r = run(map, '--root', sample, '--baseline', `${sample}/baseline-stale.json`);
      assert.strictEqual(r.code, 0);
      assert.match(r.stdout, /^note: 2 known issues in the baseline no longer occur; --update-baseline removes them$/m);
    });

    it('prints the counts in the JSON, and only the new findings', () => {
      const r = run(map, '--root', sample, '--baseline', `${sample}/baseline-partial.json`, '--json');
      const json = JSON.parse(r.stdout);
      assert.deepStrictEqual(json.baseline, { known: 1, stale: 0 });
      assert.deepStrictEqual(json.findings.map((f: { category: string }) => f.category), ['missing-reference']);
    });

    it('has no baseline key in the JSON when none is used', () => {
      assert.strictEqual('baseline' in JSON.parse(run(map, '--root', sample, '--json').stdout), false);
    });

    it('takes the baseline from the config file, and lets --baseline override it', () => {
      assert.strictEqual(runIn(sample, '--config', 'with-baseline.json').code, 0);
      assert.strictEqual(runIn(sample, '--config', 'with-baseline.json', '--baseline', 'baseline-partial.json').code, 1);
    });

    it('exits 2 when the baseline is not there, and says how to make one', () => {
      const r = run(map, '--root', sample, '--baseline', `${sample}/absent.json`);
      assert.strictEqual(r.code, 2);
      assert.match(r.stderr, /absent\.json/);
      assert.match(r.stderr, /--update-baseline/);
      assert.strictEqual(r.stdout, '');
    });

    it('exits 2 when the baseline is not a baseline', () => {
      const r = run(map, '--root', sample, '--baseline', `${sample}/guide.ditamap`);
      assert.strictEqual(r.code, 2);
      assert.match(r.stderr, /guide\.ditamap: not valid JSON/);
    });

    describe('--update-baseline', () => {
      let tmp: string;
      beforeEach(() => {
        tmp = mkdtempSync(join(tmpdir(), 'dita-check-'));
      });
      afterEach(() => rmSync(tmp, { recursive: true, force: true }));

      it('writes the baseline, after which the same project passes', () => {
        const file = join(tmp, 'baseline.json');
        const written = run(map, '--root', sample, '--baseline', file, '--update-baseline');
        assert.strictEqual(written.code, 0);
        assert.match(written.stdout, /^wrote the baseline to .*baseline\.json: 2 findings in 2 entries$/m);
        assert.ok(readFileSync(file, 'utf8').endsWith('}\n'));
        assert.deepStrictEqual(JSON.parse(readFileSync(file, 'utf8')), JSON.parse(readFileSync(`${sample}/baseline.json`, 'utf8')));

        const again = run(map, '--root', sample, '--baseline', file);
        assert.strictEqual(again.code, 0);
        assert.match(again.stdout, /^no new issues$/m);
      });

      it('drops what no longer occurs', () => {
        const file = join(tmp, 'baseline.json');
        copyFileSync(`${sample}/baseline-stale.json`, file);
        assert.strictEqual(run(map, '--root', sample, '--baseline', file, '--update-baseline').code, 0);
        assert.ok(!readFileSync(file, 'utf8').includes('gone.dita'));
      });

      it('exits 2 without a baseline to write, and with --json', () => {
        const noFile = run(map, '--root', sample, '--update-baseline');
        assert.strictEqual(noFile.code, 2);
        assert.match(noFile.stderr, /--update-baseline needs a baseline/);
        const json = run(map, '--root', sample, '--baseline', join(tmp, 'b.json'), '--update-baseline', '--json');
        assert.strictEqual(json.code, 2);
        assert.match(json.stderr, /--json/);
      });
    });
  });
});
