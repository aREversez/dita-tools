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

function runWithEnv(cwd: string, env: Record<string, string>, ...args: string[]): { code: number | null; stdout: string; stderr: string } {
  // The CI variables are taken out of the environment of this process so that a test run inside a CI job is the same as one outside.
  const clean: NodeJS.ProcessEnv = { ...process.env, GITHUB_WORKSPACE: undefined, CI_PROJECT_DIR: undefined };
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', cwd, env: { ...clean, ...env } });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

function runIn(cwd: string, ...args: string[]): { code: number | null; stdout: string; stderr: string } {
  return runWithEnv(cwd, {}, ...args);
}

function run(...args: string[]): { code: number | null; stdout: string; stderr: string } {
  return runIn(packageDir, ...args);
}

/** The report without the lines that say what was looked at, which scope.test.ts covers. */
function report(stdout: string): string {
  return stdout.split('\n').filter((line) => !/^(checked|looked for|not checked):/.test(line)).join('\n').trim();
}

describe('dita-check', () => {
  it('exits 1 and prints the findings when the project has an error', () => {
    const r = run(fixture('sample', 'guide.ditamap'), '--root', fixture('sample'));
    assert.strictEqual(r.code, 1);
    assert.match(r.stdout, /^install\.dita:15: error: Referenced topic not found: troubleshooting\.dita \[missing-reference\]$/m);
    assert.match(r.stdout, /^2 issues: 1 error, 1 warning$/m);
    assert.strictEqual(r.stderr, '');
  });

  it('says how many findings dita-fix links may repair, and the command to run', () => {
    const map = fixture('sample', 'guide.ditamap');
    const r = run(map, '--root', fixture('sample'));
    assert.match(r.stdout, /^note: 1 finding is a broken file reference that dita-fix links may be able to repair$/m);
    assert.match(r.stdout, /^ {2}see what it would change: dita-fix links --map \S*guide\.ditamap --root \S*sample {3}\(--write makes the changes\)$/m);
  });

  it('leaves the hint out of the JSON report and out of a clean one', () => {
    const json = run(fixture('sample', 'guide.ditamap'), '--root', fixture('sample'), '--json');
    assert.doesNotMatch(json.stdout, /dita-fix/);
    assert.doesNotMatch(run(fixture('clean', 'guide.ditamap'), '--root', fixture('clean')).stdout, /dita-fix/);
    assert.doesNotMatch(run(fixture('undefined-key', 'guide.ditamap'), '--root', fixture('undefined-key')).stdout, /dita-fix/);
  });

  it('exits 0 for a clean map', () => {
    const r = run(fixture('clean', 'guide.ditamap'), '--root', fixture('clean'));
    assert.strictEqual(r.code, 0);
    assert.strictEqual(report(r.stdout), 'no issues');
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
      assert.strictEqual(report(r.stdout), 'no issues');
    });

    it('lists the maps in the JSON', () => {
      const r = run(`${multi}/a.ditamap`, `${multi}/b.ditamap`, '--root', multi, '--json');
      assert.deepStrictEqual(JSON.parse(r.stdout).maps, ['a.ditamap', 'b.ditamap']);
    });

    it('takes the maps from dita-check.json in the folder it runs in', () => {
      const r = runIn(multi);
      assert.strictEqual(r.code, 0);
      assert.strictEqual(report(r.stdout), 'no issues');
    });

    it('takes the config named with --config, and gives a map a DITAVAL of its own', () => {
      const r = runIn(packageDir, '--config', `${multi}/per-map-ditaval.json`);
      // The map with a DITAVAL is checked alone, so the topic the other map links to is in no map it can see.
      assert.strictEqual(r.code, 0);
      assert.match(r.stdout, /^a\.dita:5: warning: Link target is not referenced in any map: shared\.dita \[unreferenced-link\]$/m);
    });

    it('gives a map named on the command line the DITAVAL the config gives it, so that the run is the config\'s for it', () => {
      const named = run(`${multi}/b.ditamap`, '--config', `${multi}/per-map-ditaval.json`);
      assert.strictEqual(named.code, 0);
      assert.match(named.stdout, /^checked: .*starting from 1 map, filtered by DITAVAL$/m);
      // the map the config lists without one is not filtered, and a map it does not list is not either
      assert.doesNotMatch(run(`${multi}/a.ditamap`, '--config', `${multi}/per-map-ditaval.json`).stdout, /filtered by DITAVAL/);
      assert.doesNotMatch(run(`${multi}/b.ditamap`, '--root', multi).stdout, /filtered by DITAVAL/);
    });

    it('takes failOn from the config, and lets the command line override it', () => {
      const dir = fixture('warning-only');
      assert.strictEqual(runIn(dir).code, 1);
      assert.strictEqual(runIn(dir, '--fail-on', 'error').code, 0);
    });

    it('switches checks off with the config', () => {
      const r = runIn(fixture('warning-only'), '--config', 'quiet.json');
      assert.strictEqual(r.code, 0);
      assert.strictEqual(report(r.stdout), 'no issues');
    });

    it('uses the maps of the command line instead of the config\'s, and its root', () => {
      const clean = fixture('clean');
      const r = runIn(fixture('warning-only'), `${clean}/guide.ditamap`, '--root', clean);
      assert.strictEqual(r.code, 0, r.stdout);
      assert.strictEqual(report(r.stdout), 'no issues');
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

  describe('report formats', () => {
    const sample = fixture('sample');
    const map = `${sample}/guide.ditamap`;

    it('writes GitHub annotations with paths relative to the workspace, and the summary', () => {
      // The folder it runs in is not the workspace, so that the variable is what decides.
      const r = runWithEnv(sample, { GITHUB_WORKSPACE: packageDir }, map, '--root', sample, '--format', 'github');
      assert.strictEqual(r.code, 1);
      assert.deepStrictEqual(report(r.stdout).split('\n'), [
        '::error file=fixtures/sample/install.dita,line=15,title=missing-reference::Referenced topic not found: troubleshooting.dita',
        '::warning file=fixtures/sample/install.dita,line=15,title=unreferenced-link::Link target is not referenced in any map: troubleshooting.dita',
        '2 issues: 1 error, 1 warning',
      ]);
    });

    it('takes the current folder as the workspace when GITHUB_WORKSPACE is not set', () => {
      const r = runIn(sample, map, '--root', sample, '--format', 'github');
      assert.match(r.stdout, /^::error file=install\.dita,line=15,/m);
    });

    it('writes the GitLab Code Quality report to stdout, with paths relative to CI_PROJECT_DIR', () => {
      const r = runWithEnv(sample, { CI_PROJECT_DIR: packageDir }, map, '--root', sample, '--format', 'gitlab');
      assert.strictEqual(r.code, 1);
      const report = JSON.parse(r.stdout);
      assert.deepStrictEqual(
        report.map((e: { check_name: string; severity: string; location: { path: string; lines: { begin: number } } }) => [e.check_name, e.severity, e.location.path, e.location.lines.begin]),
        [
          ['missing-reference', 'major', 'fixtures/sample/install.dita', 15],
          ['unreferenced-link', 'minor', 'fixtures/sample/install.dita', 15],
        ],
      );
    });

    it('writes a report to the file --output names and the text report to stdout, so the log stays readable', () => {
      const tmp = mkdtempSync(join(tmpdir(), 'dita-check-'));
      try {
        const file = join(tmp, 'gl-code-quality-report.json');
        const r = run(map, '--root', sample, '--format', 'gitlab', '--output', file);
        assert.strictEqual(r.code, 1);
        assert.match(r.stdout, /^install\.dita:15: error: Referenced topic not found/m);
        assert.match(r.stdout, /^2 issues: 1 error, 1 warning$/m);
        assert.strictEqual(JSON.parse(readFileSync(file, 'utf8')).length, 2);

        const json = join(tmp, 'report.json');
        run(map, '--root', sample, '--format', 'json', '--output', json);
        assert.deepStrictEqual(JSON.parse(readFileSync(json, 'utf8')).maps, ['guide.ditamap']);
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    });

    it('writes the report file even when the build passes, since an empty report clears the old issues', () => {
      const tmp = mkdtempSync(join(tmpdir(), 'dita-check-'));
      try {
        const file = join(tmp, 'gl.json');
        const r = run(fixture('clean', 'guide.ditamap'), '--root', fixture('clean'), '--format', 'gitlab', '--output', file);
        assert.strictEqual(r.code, 0);
        assert.deepStrictEqual(JSON.parse(readFileSync(file, 'utf8')), []);
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    });

    it('applies the baseline to every format', () => {
      const r = run(map, '--root', sample, '--baseline', `${sample}/baseline.json`, '--format', 'github');
      assert.strictEqual(r.code, 0);
      assert.deepStrictEqual(report(r.stdout).split('\n'), ['no new issues', 'note: 2 known issues are in the baseline']);
      assert.deepStrictEqual(JSON.parse(run(map, '--root', sample, '--baseline', `${sample}/baseline.json`, '--format', 'gitlab').stdout), []);
    });

    it('keeps --json as another name for --format json', () => {
      assert.deepStrictEqual(JSON.parse(run(map, '--root', sample, '--json').stdout), JSON.parse(run(map, '--root', sample, '--format', 'json').stdout));
    });

    it('exits 2 for a format it does not know, for two that disagree, and for --output with a format that has no file', () => {
      assert.match(run(map, '--format', 'xml').stderr, /--format takes/);
      assert.strictEqual(run(map, '--format', 'xml').code, 2);
      assert.match(run(map, '--json', '--format', 'github').stderr, /--json.*--format github/);
      assert.strictEqual(run(map, '--output', 'x.json').code, 2);
      assert.match(run(map, '--format', 'github', '--output', 'x.json').stderr, /--output/);
    });

    it('takes a map whose name starts with a dash after --', () => {
      const tmp = mkdtempSync(join(tmpdir(), 'dita-check-'));
      try {
        copyFileSync(fixture('clean', 'guide.ditamap'), join(tmp, '-odd.ditamap'));
        copyFileSync(fixture('clean', 'one.dita'), join(tmp, 'one.dita'));
        assert.strictEqual(runIn(tmp, '--root', tmp, '-odd.ditamap').code, 2, 'without --, it is taken for an option');
        const r = runIn(tmp, '--root', tmp, '--', '-odd.ditamap');
        assert.strictEqual(r.code, 0, r.stderr);
        assert.strictEqual(report(r.stdout), 'no issues');
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    });
  });

  it('reports the topics no map reaches when dita-check.json asks for it, and leaves out what it ignores', () => {
    const dir = fixture('orphans');
    const r = runIn(dir);
    assert.strictEqual(r.code, 0, 'a warning does not fail the build');
    assert.match(r.stdout, /^stale\.dita:1: warning: File is not reached from the maps that were checked.* \[unreferenced-file\]$/m);
    assert.doesNotMatch(r.stdout, /templates/);
    assert.match(r.stdout, /^1 issue: 1 warning$/m);
    assert.strictEqual(runIn(dir, '--fail-on', 'warning').code, 1);
  });

  it('does not look for them without the setting', () => {
    const r = run(fixture('orphans', 'guide.ditamap'), '--root', fixture('orphans'));
    assert.strictEqual(r.code, 0);
    assert.strictEqual(report(r.stdout), 'no issues');
  });
});
