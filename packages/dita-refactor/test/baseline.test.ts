import * as assert from 'node:assert';
import { join } from 'node:path';
import { baselineWarnings } from '../src';
import { project } from './helpers';

const baseline = (findings: Array<{ file: string; count: number }>): string =>
  JSON.stringify({
    version: 1,
    findings: findings.map(({ file, count }) => ({ file, category: 'missing-reference', message: `Referenced topic not found: ${file}`, count })),
  });

describe('the findings of the baseline under a renamed path', () => {
  it('counts a finding once, under the most specific old path when renames overlap', () => {
    const dir = project({
      'baseline.json': baseline([
        { file: 'sub/b.dita', count: 2 },
        { file: 'sub/c.dita', count: 1 },
      ]),
    });
    const warnings = baselineWarnings(dir, join(dir, 'baseline.json'), [
      { oldPath: join(dir, 'sub'), newPath: join(dir, 'other') },
      { oldPath: join(dir, 'sub', 'b.dita'), newPath: join(dir, 'other', 'x.dita') },
    ]);
    assert.deepStrictEqual(warnings, [
      'baseline.json lists 1 finding under sub; it is not changed, so dita-check will report it as new until that entry names the new path',
      'baseline.json lists 2 findings under sub/b.dita; it is not changed, so dita-check will report them as new until those entries name the new path',
    ]);
  });
});
