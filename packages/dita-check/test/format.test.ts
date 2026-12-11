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
});

describe('formatJson', () => {
  it('holds the maps, the findings and the refused files and not the absolute root', () => {
    const json = JSON.parse(formatJson(result({ maps: ['docs/g.ditamap'], refused: ['../x.dita'] })));
    assert.deepStrictEqual(json, { maps: ['docs/g.ditamap'], findings: [], refused: ['../x.dita'] });
  });
});
