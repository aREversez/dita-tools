import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkMaps } from '../src/check';
import { fixture } from './fixtures';

// The same fixture and expected findings are copied verbatim to test-dita-file/rule-parity in the VS Code
// extension repository, where the extension's Validate harness runs on it with the same checks and DITAVAL.
const dir = fixture('rule-parity');
const map = fixture('rule-parity', 'guide.ditamap');
const ditaval = fixture('rule-parity', 'hide.ditaval');

interface Expected {
  file: string;
  line: number;
  severity: string;
  category: string;
  message: string;
}

const expected = JSON.parse(readFileSync(fixture('rule-parity', 'expected.json'), 'utf8')) as Record<'plain' | 'filtered', Expected[]>;

const key = (f: Expected): string => `${f.file}\t${f.line}\t${f.category}\t${f.severity}\t${f.message}`;
const sorted = (findings: Expected[]): Expected[] =>
  [...findings].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));

describe('shared rule-parity fixture', () => {
  it('reports the expected findings with no DITAVAL', async () => {
    const result = await checkMaps([{ map }], { root: dir });
    const found = result.findings.map((f) => ({ file: f.file, line: f.line, severity: f.severity, category: f.category, message: f.message }));
    assert.deepStrictEqual(sorted(found), expected.plain);
  });

  it('reports the expected findings with hide.ditaval', async () => {
    const result = await checkMaps([{ map, ditaval }], { root: dir });
    const found = result.findings.map((f) => ({ file: f.file, line: f.line, severity: f.severity, category: f.category, message: f.message }));
    assert.deepStrictEqual(sorted(found), expected.filtered);
  });
});
