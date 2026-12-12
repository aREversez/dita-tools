import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parse } from 'yaml';

const packageDir = resolve(__dirname, '..', '..');
const runSh = join(packageDir, 'action', 'run.sh');
const actionYml = join(packageDir, 'action.yml');

describe('the GitHub Action', function () {
  describe('action/run.sh', function () {
    if (process.platform === 'win32') {
      before(function () {
        this.skip(); // the script is for the bash of a runner
      });
    }

    let tmp: string;
    beforeEach(() => {
      tmp = mkdtempSync(join(tmpdir(), 'dita-check-'));
      // A stand-in for npx: it records the arguments it was given, one per line, and exits as told.
      writeFileSync(join(tmp, 'npx'), '#!/usr/bin/env bash\nprintf \'%s\\n\' "$@" > "$STUB_OUT"\nexit "${STUB_EXIT:-0}"\n');
      chmodSync(join(tmp, 'npx'), 0o755);
    });
    afterEach(() => rmSync(tmp, { recursive: true, force: true }));

    function run(inputs: Record<string, string>, exit = 0): { code: number | null; args: string[] } {
      const out = join(tmp, 'args.txt');
      const r = spawnSync('bash', [runSh], {
        cwd: tmp,
        encoding: 'utf8',
        env: { PATH: `${tmp}:${process.env.PATH}`, STUB_OUT: out, STUB_EXIT: String(exit), ...inputs },
      });
      const args = existsSync(out) ? readFileSync(out, 'utf8').split('\n').slice(0, -1) : [];
      return { code: r.status, args };
    }

    it('runs the latest dita-check with the GitHub format when it is given nothing', () => {
      assert.deepStrictEqual(run({}), { code: 0, args: ['--yes', 'dita-check@latest', '--format', 'github'] });
    });

    it('passes every input as the option of the same name', () => {
      const { args } = run({
        INPUT_CONFIG: 'ci/dita-check.json',
        INPUT_ROOT: '.',
        INPUT_DITAVAL: 'docs/user.ditaval',
        INPUT_BASELINE: 'known.json',
        INPUT_FAIL_ON: 'warning',
        INPUT_VERSION: '0.1.0',
        INPUT_MAPS: 'docs/guide.ditamap',
      });
      assert.deepStrictEqual(args, [
        '--yes', 'dita-check@0.1.0',
        '--config', 'ci/dita-check.json',
        '--root', '.',
        '--ditaval', 'docs/user.ditaval',
        '--baseline', 'known.json',
        '--fail-on', 'warning',
        '--format', 'github',
        '--', 'docs/guide.ditamap',
      ]);
    });

    it('takes one map per line, ignoring blank lines, indentation and carriage returns', () => {
      const { args } = run({ INPUT_MAPS: '  docs/a.ditamap  \r\n\r\n\tdocs/b.ditamap\n\n' });
      assert.deepStrictEqual(args.slice(args.indexOf('--') + 1), ['docs/a.ditamap', 'docs/b.ditamap']);
    });

    it('takes a value as one argument whatever it contains, and runs nothing it is given', () => {
      const evil = 'a b; touch pwned $(touch pwned2) `touch pwned3` "q" \'s\'';
      const { args } = run({ INPUT_BASELINE: evil, INPUT_MAPS: `${evil}.ditamap` });
      assert.strictEqual(args[args.indexOf('--baseline') + 1], evil);
      assert.deepStrictEqual(args.slice(args.indexOf('--') + 1), [`${evil}.ditamap`]);
      for (const name of ['pwned', 'pwned2', 'pwned3']) assert.ok(!existsSync(join(tmp, name)), `${name} was created`);
    });

    it('puts the maps after --, so that a map named like an option is a map', () => {
      const { args } = run({ INPUT_MAPS: '--fail-on\n-x.ditamap' });
      assert.deepStrictEqual(args.slice(args.indexOf('--')), ['--', '--fail-on', '-x.ditamap']);
      assert.strictEqual(args.indexOf('--fail-on'), args.length - 2, 'only after the --');
    });

    it('leaves out the -- when there are no maps, so that the config file can supply them', () => {
      assert.ok(!run({ INPUT_CONFIG: 'c.json' }).args.includes('--'));
    });

    it('fails the step when dita-check does, with its exit code', () => {
      assert.strictEqual(run({}, 1).code, 1);
      assert.strictEqual(run({}, 2).code, 2);
    });
  });

  describe('action.yml', () => {
    interface ActionYml {
      name: string;
      inputs: Record<string, { description: string; required?: boolean; default?: string }>;
      runs: { using: string; steps: Array<{ shell: string; run: string; env: Record<string, string>; 'working-directory'?: string }> };
    }
    let doc: ActionYml;
    let script: string;
    let step: ActionYml['runs']['steps'][number];
    before(() => {
      doc = parse(readFileSync(actionYml, 'utf8')) as ActionYml;
      script = readFileSync(runSh, 'utf8');
      step = doc.runs.steps[0];
    });

    it('is a composite action with one bash step that runs the script', () => {
      assert.strictEqual(doc.runs.using, 'composite');
      assert.strictEqual(doc.runs.steps.length, 1);
      assert.strictEqual(step.shell, 'bash');
      assert.match(step.run, /action\/run\.sh/);
    });

    it('describes every input', () => {
      for (const [name, input] of Object.entries(doc.inputs)) assert.ok(input.description, `${name} has no description`);
    });

    it('hands each input to the script through the environment, under the name the script reads', () => {
      const wired = Object.entries(step.env)
        .filter(([key]) => key.startsWith('INPUT_'))
        .map(([key, value]) => {
          const name = key.slice('INPUT_'.length).toLowerCase().replace(/_/g, '-');
          assert.strictEqual(value, `\${{ inputs.${name} }}`, key);
          assert.ok(name in doc.inputs, `${key} names no input`);
          return name;
        });
      const read = [...script.matchAll(/INPUT_([A-Z_]+)/g)].map((m) => m[1].toLowerCase().replace(/_/g, '-'));
      assert.deepStrictEqual([...new Set(read)].sort(), [...new Set(wired)].sort(), 'what the script reads and what the action passes differ');
      // The folder to run in is the one input that is not an argument of the command.
      assert.deepStrictEqual(Object.keys(doc.inputs).filter((n) => !wired.includes(n)), ['working-directory']);
      assert.strictEqual(step['working-directory'], '${{ inputs.working-directory }}');
    });

    it('does not put an expression in the script text, where an input would be run as code', () => {
      assert.ok(!step.run.includes('${{'), step.run);
    });

    it('defaults to the latest version, so a project that wants a fixed one has to say so', () => {
      assert.strictEqual(doc.inputs.version.default, 'latest');
    });
  });
});
