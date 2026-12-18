import * as assert from 'node:assert';
import { parseArgs } from '../src/args';
import type { CheckResult, Finding } from '../src/check';
import { formatText } from '../src/format';
import { fixCommand, repairLines } from '../src/repair';

const finding = (category: Finding['category'], file = 'a.dita'): Finding => ({ file, line: 1, severity: 'error', category, message: 'm' });
const result = (...categories: Array<Finding['category']>): CheckResult => ({ root: '/r', maps: ['guide.ditamap'], findings: categories.map((c) => finding(c)), refused: [] });
const args = (...argv: string[]) => parseArgs(argv);

describe('repairLines', () => {
  it('counts the references to a file that is not there, and no other category', () => {
    const lines = repairLines(
      result('missing-reference', 'missing-resource', 'incorrect-case-reference', 'undefined-key', 'duplicate-id', 'unreferenced-link', 'validation'),
      args('guide.ditamap'),
    );
    assert.strictEqual(lines.length, 2);
    assert.strictEqual(lines[0], 'note: 3 findings are broken file references that dita-fix links may be able to repair');
    assert.strictEqual(lines[1], '  see what it would change: dita-fix links --map guide.ditamap   (--write makes the changes)');
  });

  it('says "finding is" for one', () => {
    assert.match(repairLines(result('missing-reference'), args('g.ditamap'))[0], /^note: 1 finding is a broken file reference that/);
  });

  it('says nothing when none of the findings is one dita-fix links works on', () => {
    assert.deepStrictEqual(repairLines(result('undefined-key', 'duplicate-id', 'duplicate-key'), args('g.ditamap')), []);
    assert.deepStrictEqual(repairLines(result(), args('g.ditamap')), []);
  });
});

describe('fixCommand', () => {
  it('names the maps, root, config and DITAVAL of the run', () => {
    assert.strictEqual(fixCommand(args('a.ditamap', 'b.ditamap', '--root', 'docs')), 'dita-fix links --map a.ditamap --map b.ditamap --root docs');
    assert.strictEqual(fixCommand(args('a.ditamap', '--ditaval', 'x.ditaval', '--config', 'ci/dita-check.json')), 'dita-fix links --map a.ditamap --config ci/dita-check.json --ditaval x.ditaval');
  });

  it('names no map when they come from the config file, which dita-fix reads too', () => {
    assert.strictEqual(fixCommand(args()), 'dita-fix links');
  });

  it('quotes what a shell would split', () => {
    assert.strictEqual(fixCommand(args('my docs/guide.ditamap')), 'dita-fix links --map "my docs/guide.ditamap"');
  });
});

describe('formatText with the hint', () => {
  it('puts it after the summary and the baseline notes, before what was checked', () => {
    const r = result('missing-reference');
    const lines = formatText(r, { known: 1, stale: 0 }, repairLines(r, args('guide.ditamap')));
    assert.deepStrictEqual(lines.slice(1).map((l) => l.split(':')[0]), ['1 new issue', 'note', 'note', '  see what it would change']);
    assert.strictEqual(lines[0].startsWith('a.dita:1: error'), true);
  });

  it('is unchanged without it', () => {
    assert.deepStrictEqual(formatText(result('missing-reference')), ['a.dita:1: error: m [missing-reference]', '1 issue: 1 error']);
  });
});
