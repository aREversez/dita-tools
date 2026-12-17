import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = join(__dirname, '..', '..', 'scripts', 'release-tag.cjs');
const { problems } = createRequire(__filename)(script) as { problems: (tag: string, version: string, changelog: string) => string[] };

const changelog = (...headings: string[]): string => `# Changelog\n\nText.\n\n${headings.map((h) => `## ${h}\n\n- something\n`).join('\n')}`;

describe('the check of a release tag', () => {
  it('accepts a tag that is dita-refactor- and the version, with a dated entry in the changelog', () => {
    assert.deepStrictEqual(problems('dita-refactor-0.1.0', '0.1.0', changelog('0.1.0 - 2026-12-15')), []);
  });

  it('refuses a tag for another version, and says what it expected', () => {
    const found = problems('dita-refactor-0.1.1', '0.1.0', changelog('0.1.0 - 2026-12-15'));
    assert.strictEqual(found.length, 1);
    assert.match(found[0], /dita-refactor-0\.1\.1.*0\.1\.0.*dita-refactor-0\.1\.0/);
  });

  it('refuses a tag that is only the version, or of another package', () => {
    assert.ok(problems('0.1.0', '0.1.0', changelog('0.1.0 - 2026-12-15')).length > 0);
    assert.ok(problems('dita-check-0.1.0', '0.1.0', changelog('0.1.0 - 2026-12-15')).length > 0);
    assert.ok(problems('dita-mcp-0.1.0', '0.1.0', changelog('0.1.0 - 2026-12-15')).length > 0);
  });

  it('refuses a changelog without an entry for the version', () => {
    const found = problems('dita-refactor-0.2.0', '0.2.0', changelog('0.1.0 - 2026-12-15'));
    assert.ok(found.some((p) => /no entry for 0\.2\.0/.test(p)), found.join('; '));
  });

  it('does not take 0.1.0 for an entry of 0x1x0 or 10.1.0 or 0.1.01', () => {
    assert.ok(problems('dita-refactor-0.1.0', '0.1.0', changelog('0x1x0 - 2026-12-15', '10.1.0 - 2026-12-15', '0.1.01 - 2026-12-15')).length > 0);
  });

  it('refuses an entry that has no date', () => {
    assert.ok(problems('dita-refactor-0.1.0', '0.1.0', changelog('0.1.0')).length > 0);
    assert.ok(problems('dita-refactor-0.1.0', '0.1.0', changelog('0.1.0 - soon')).length > 0);
  });

  it('refuses a changelog that still has an Unreleased section, whose notes would ship without a version', () => {
    const found = problems('dita-refactor-0.1.0', '0.1.0', changelog('Unreleased', '0.1.0 - 2026-12-15'));
    assert.ok(found.some((p) => /Unreleased/.test(p)), found.join('; '));
  });
});

describe('scripts/release-tag.cjs as a command', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'dita-refactor-'));
    mkdirSync(join(tmp, 'packages', 'dita-refactor'), { recursive: true });
    writeFileSync(join(tmp, 'packages', 'dita-refactor', 'package.json'), '{ "name": "dita-refactor", "version": "0.1.0" }');
    writeFileSync(join(tmp, 'packages', 'dita-refactor', 'CHANGELOG.md'), changelog('0.1.0 - 2026-12-15'));
  });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  const run = (tag: string | undefined): { code: number | null; stderr: string } => {
    const env = { ...process.env, GITHUB_REF_NAME: tag };
    if (tag === undefined) delete env.GITHUB_REF_NAME;
    const r = spawnSync(process.execPath, [script, join(tmp, 'packages', 'dita-refactor')], { encoding: 'utf8', env });
    return { code: r.status, stderr: r.stderr };
  };

  it('exits 0 when the tag of the run matches', () => {
    assert.strictEqual(run('dita-refactor-0.1.0').code, 0);
  });

  it('exits 1 and says what is wrong when it does not', () => {
    const r = run('dita-refactor-0.9.0');
    assert.strictEqual(r.code, 1);
    assert.match(r.stderr, /dita-refactor-0\.9\.0/);
  });

  it('exits 1 when it is not run for a tag at all', () => {
    const r = run(undefined);
    assert.strictEqual(r.code, 1);
    assert.match(r.stderr, /GITHUB_REF_NAME/);
  });
});
