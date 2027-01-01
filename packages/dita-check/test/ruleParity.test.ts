import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { ProfilingPreferences } from '@dita-viewer/core';
import { checkMaps, type ChecksOverride } from '../src/check';

// The fixture ships with @dita-viewer/core (the exact pin here, the workspace core in the VS Code extension
// repository), so the rules and the expectations always belong to the same core version. There is no second
// copy to keep in sync; the extension's tests resolve the same files. See packages/core/CHECK-PARITY.md there.
const coreRequire = createRequire(__filename);
const fixtureDir = dirname(coreRequire.resolve('@dita-viewer/core/fixtures/rule-parity/expected.json'));

interface Expected {
  file: string;
  line: number;
  severity: string;
  category: string;
  message: string;
}

const expected = JSON.parse(readFileSync(join(fixtureDir, 'expected.json'), 'utf8')) as Record<'plain' | 'filtered', Expected[]>;

const key = (f: Expected): string => `${f.file}\t${f.line}\t${f.category}\t${f.severity}\t${f.message}`;
const sorted = (findings: Expected[]): Expected[] =>
  [...findings].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
const shape = (f: Expected): Expected => ({ file: f.file, line: f.line, severity: f.severity, category: f.category, message: f.message });

/** One rule-parity scenario: the maps with their DITAVAL bindings, and the shared configuration. */
interface Scenario {
  maps: Array<{ map: string; ditaval?: string }>;
  config: { preset?: string; checks?: ChecksOverride; profiling?: ProfilingPreferences };
}

describe('shared rule-parity fixture', () => {
  it('reports the expected findings with no DITAVAL', async () => {
    const result = await checkMaps([{ map: join(fixtureDir, 'guide.ditamap') }], { root: fixtureDir });
    assert.deepStrictEqual(sorted(result.findings.map(shape)), expected.plain);
  });

  it('reports the expected findings with hide.ditaval', async () => {
    const result = await checkMaps([{ map: join(fixtureDir, 'guide.ditamap'), ditaval: join(fixtureDir, 'hide.ditaval') }], { root: fixtureDir });
    assert.deepStrictEqual(sorted(result.findings.map(shape)), expected.filtered);
  });

  // Each scenario locks one orchestration semantics both products share: publication-scoped duplicates,
  // unreadable files, UTF-16 decoding, profiling preferences, several DITAVAL files, case-strict names.
  for (const name of readdirSync(join(fixtureDir, 'scenarios')).sort()) {
    it(`scenario ${name}: reports the locked findings`, async () => {
      const dir = join(fixtureDir, 'scenarios', name);
      const scenario = JSON.parse(readFileSync(join(dir, 'scenario.json'), 'utf8')) as Scenario;
      // The CLI's default preset is the one the fixture locks; a scenario for another preset needs its own adapter.
      assert.strictEqual(scenario.config.preset, 'build');
      const entries = scenario.maps.map((m) => ({
        map: join(dir, m.map),
        ...(m.ditaval === undefined ? {} : { ditaval: join(dir, m.ditaval) }),
      }));
      const result = await checkMaps(entries, { root: dir, checks: scenario.config.checks, profiling: scenario.config.profiling });
      const locked = JSON.parse(readFileSync(join(dir, 'expected.json'), 'utf8')) as Expected[];
      assert.deepStrictEqual(sorted(result.findings.map(shape)), locked);
    });
  }
});
