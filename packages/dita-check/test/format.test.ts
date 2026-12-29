import * as assert from 'node:assert';
import type { CheckResult } from '../src/check';
import { formatJson, formatText } from '../src/format';

const result = (over: Partial<CheckResult>): CheckResult => ({ root: '/r', maps: [], findings: [], refused: [], ...over });

describe('formatText', () => {
  it('prints one line per finding and a count', () => {
    const lines = formatText(
      result({
        findings: [
          { file: 'a.dita', line: 3, severity: 'error', category: 'missing-reference', message: 'Referenced topic not found: b.dita' },
          { file: 'a.dita', line: 3, severity: 'warning', category: 'unreferenced-link', message: 'Link target is not referenced in any map: b.dita' },
        ],
      }),
    );
    assert.deepStrictEqual(lines, [
      'a.dita:3: error: Referenced topic not found: b.dita [missing-reference]',
      'a.dita:3: warning: Link target is not referenced in any map: b.dita [unreferenced-link]',
      '2 issues: 1 error, 1 warning',
    ]);
  });

  it('says so when there is nothing to report', () => {
    assert.deepStrictEqual(formatText(result({})), ['no issues']);
  });

  it('says what was not read, so a refusal is never silent', () => {
    const lines = formatText(result({ refused: ['../outside/secret.dita'] }));
    assert.deepStrictEqual(lines, ['no issues', 'note: 1 file outside the root was not read:', '  ../outside/secret.dita']);
  });

  it('says that the root was only guessed when files were refused, and how to widen it', () => {
    const lines = formatText(result({ refused: ['../topics/real.dita'], rootGuessed: true }));
    assert.strictEqual(lines.length, 4);
    assert.match(lines[3], /^note: no repository was found above the map and no root was named/);
    assert.match(lines[3], /--root/);
  });

  it('does not say it when nothing was refused, or when the root was named or is a repository', () => {
    assert.deepStrictEqual(formatText(result({ rootGuessed: true })), ['no issues']);
    assert.strictEqual(formatText(result({ refused: ['../x.dita'] })).length, 3);
  });
});

describe('formatText with a baseline', () => {
  const finding = { file: 'a.dita', line: 3, severity: 'error' as const, category: 'missing-reference' as const, message: 'Referenced topic not found: b.dita' };

  it('says "new" and what the baseline covered', () => {
    assert.deepStrictEqual(formatText(result({ findings: [finding] }), { known: 2, stale: 0 }), [
      'a.dita:3: error: Referenced topic not found: b.dita [missing-reference]',
      '1 new issue: 1 error',
      'note: 2 known issues are in the baseline',
    ]);
    assert.deepStrictEqual(formatText(result({}), { known: 1, stale: 0 }), ['no new issues', 'note: 1 known issue is in the baseline']);
  });

  it('says nothing about a baseline that covered nothing', () => {
    assert.deepStrictEqual(formatText(result({}), { known: 0, stale: 0 }), ['no new issues']);
  });

  it('tells what no longer occurs and how to clean it up', () => {
    assert.deepStrictEqual(formatText(result({}), { known: 0, stale: 1 }), [
      'no new issues',
      'note: 1 known issue in the baseline no longer occurs; --update-baseline removes it',
    ]);
    assert.ok(formatText(result({}), { known: 0, stale: 3 }).includes('note: 3 known issues in the baseline no longer occur; --update-baseline removes them'));
  });

  it('keeps the note about files that were not read after the baseline notes', () => {
    const lines = formatText(result({ refused: ['../x.dita'] }), { known: 1, stale: 0 });
    assert.deepStrictEqual(lines.slice(-3), ['note: 1 known issue is in the baseline', 'note: 1 file outside the root was not read:', '  ../x.dita']);
  });
});

describe('formatJson', () => {
  it('adds the baseline counts only when a baseline was used', () => {
    assert.strictEqual('baseline' in JSON.parse(formatJson(result({}))), false);
    assert.deepStrictEqual(JSON.parse(formatJson(result({}), { known: 4, stale: 1 })).baseline, { known: 4, stale: 1 });
  });

  it('holds the maps, the findings and the refused files and not the absolute root', () => {
    const json = JSON.parse(formatJson(result({ maps: ['docs/g.ditamap'], refused: ['../x.dita'] })));
    const summary = { total: 0, severity: { error: 0, warning: 0, info: 0 }, category: {} };
    assert.deepStrictEqual(json, { maps: ['docs/g.ditamap'], summary, findings: [], refused: ['../x.dita'] });
  });

  it('counts the findings by severity and by category, so a gate does not have to', () => {
    const finding = (severity: 'error' | 'warning' | 'info', category: 'missing-reference' | 'terminology') => ({ file: 'a.dita', line: 1, severity, category, message: 'm' });
    const findings = [finding('warning', 'terminology'), finding('error', 'missing-reference'), finding('warning', 'terminology'), finding('error', 'terminology')];
    assert.deepStrictEqual(JSON.parse(formatJson(result({ findings }))).summary, {
      total: 4,
      severity: { error: 2, warning: 2, info: 0 },
      category: { 'missing-reference': 1, terminology: 3 },
    });
  });
});

describe('formatJson scope', () => {
  it('says how many blocks the terminology check skipped', () => {
    const scope = { files: 3, checks: {} as never, orphans: false, filtered: false, terms: true, termsSkipped: 2 };
    assert.strictEqual(JSON.parse(formatJson(result({ scope }))).scope.termsSkipped, 2);
  });
});
