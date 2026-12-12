import * as assert from 'node:assert';
import { resolve } from 'node:path';
import type { CheckResult, Finding } from '../src/check';
import { formatGithub, formatGitlab } from '../src/report';

const finding = (over: Partial<Finding> = {}): Finding => ({
  file: 'docs/a.dita',
  line: 12,
  severity: 'error',
  category: 'missing-reference',
  message: 'Referenced topic not found: b.dita',
  ...over,
});
const result = (findings: Finding[], over: Partial<CheckResult> = {}): CheckResult => ({
  root: resolve('/work/repo'),
  maps: ['docs/guide.ditamap'],
  findings,
  refused: [],
  ...over,
});
const repo = { base: resolve('/work/repo') };

describe('formatGithub', () => {
  it('writes one annotation per finding, with the category as its title, and the summary after them', () => {
    const lines = formatGithub(
      result([finding(), finding({ line: 3, severity: 'warning', category: 'unreferenced-link', message: 'Link target is not referenced in any map: b.dita' }), finding({ severity: 'info', category: 'duplicate-id', message: 'n' })]),
      repo,
    );
    assert.deepStrictEqual(lines, [
      '::error file=docs/a.dita,line=12,title=missing-reference::Referenced topic not found: b.dita',
      '::warning file=docs/a.dita,line=3,title=unreferenced-link::Link target is not referenced in any map: b.dita',
      '::notice file=docs/a.dita,line=12,title=duplicate-id::n',
      '3 issues: 1 error, 1 warning, 1 info',
    ]);
  });

  it('escapes what the workflow command syntax would otherwise cut short, with the percent sign first', () => {
    const [line] = formatGithub(result([finding({ file: 'a,b:c%d.dita', message: '100% sure\r\nnext: line, here' })]), repo);
    assert.strictEqual(line, '::error file=a%2Cb%3Ac%25d.dita,line=12,title=missing-reference::100%25 sure%0D%0Anext: line, here');
  });

  it('gives paths relative to the workspace, which is not the root when the root is a folder of the repository', () => {
    const lines = formatGithub(result([finding()], { root: resolve('/work/repo/docs') }), { base: resolve('/work/repo') });
    assert.ok(lines[0].startsWith('::error file=docs/docs/a.dita,'), lines[0]);
    const rootLevel = formatGithub(result([finding({ file: 'a.dita' })], { root: resolve('/work/repo/docs') }), repo);
    assert.ok(rootLevel[0].startsWith('::error file=docs/a.dita,'), rootLevel[0]);
  });

  it('keeps the path relative to the root when the root is outside the workspace', () => {
    const lines = formatGithub(result([finding({ file: 'a.dita' })], { root: resolve('/elsewhere/repo') }), repo);
    assert.ok(lines[0].startsWith('::error file=a.dita,'), lines[0]);
  });

  it('says "new" and what the baseline covered, and keeps the note about files that were not read', () => {
    const lines = formatGithub(result([finding()], { refused: ['../x.dita'] }), repo, { known: 4, stale: 0 });
    assert.deepStrictEqual(lines.slice(1), ['1 new issue: 1 error', 'note: 4 known issues are in the baseline', 'note: 1 file outside the root was not read:', '  ../x.dita']);
  });

  it('prints only the summary when there is nothing to annotate', () => {
    assert.deepStrictEqual(formatGithub(result([]), repo), ['no issues']);
  });
});

describe('formatGitlab', () => {
  const parse = (r: CheckResult, base = repo): Array<Record<string, unknown>> => JSON.parse(formatGitlab(r, base));

  it('is an array of Code Quality entries with the fields GitLab requires', () => {
    const [entry] = parse(result([finding()]));
    assert.deepStrictEqual(Object.keys(entry).sort(), ['check_name', 'description', 'fingerprint', 'location', 'severity']);
    assert.strictEqual(entry.description, 'Referenced topic not found: b.dita');
    assert.strictEqual(entry.check_name, 'missing-reference');
    assert.strictEqual(entry.severity, 'major');
    assert.deepStrictEqual(entry.location, { path: 'docs/a.dita', lines: { begin: 12 } });
    assert.match(String(entry.fingerprint), /^[0-9a-f]{64}$/);
  });

  it('maps the severities to the ones GitLab knows', () => {
    const severities = parse(result([finding(), finding({ severity: 'warning' }), finding({ severity: 'info' })])).map((e) => e.severity);
    assert.deepStrictEqual(severities, ['major', 'minor', 'info']);
  });

  it('is an empty array when there is nothing to report, and has no byte order mark', () => {
    const text = formatGitlab(result([]), repo);
    assert.deepStrictEqual(JSON.parse(text), []);
    assert.ok(!text.startsWith('\uFEFF'));
  });

  it('gives every finding its own fingerprint, which does not change when the finding moves to another line', () => {
    const [a, b] = parse(result([finding({ line: 3 }), finding({ line: 9 })]));
    assert.notStrictEqual(a.fingerprint, b.fingerprint, 'the same message twice in a file is two issues');
    const [moved] = parse(result([finding({ line: 70 })]));
    assert.strictEqual(moved.fingerprint, a.fingerprint, 'the first occurrence is the same issue after it moves');
  });

  it('gives paths relative to the project folder, and never starts one with ./', () => {
    const entries = parse(result([finding({ file: 'a.dita' })], { root: resolve('/work/repo/docs') }));
    assert.strictEqual((entries[0].location as { path: string }).path, 'docs/a.dita');
    const outside = parse(result([finding({ file: 'a.dita' })], { root: resolve('/elsewhere') }));
    assert.strictEqual((outside[0].location as { path: string }).path, 'a.dita');
  });
});
