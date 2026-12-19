import * as assert from 'node:assert';
import { parseArgs, UsageError } from '../src/args';

const base = ['--src-map', 'en/g.ditamap', '--tgt-map', 'zh/g.ditamap', '--src-root', 'en', '--tgt-root', 'zh', '--src-lang', 'en-US', '--tgt-lang', 'zh-CN'];

describe('the command line', () => {
  it('takes what each side needs, and the other options once each', () => {
    const args = parseArgs([...base, '--src-map', 'en/h.ditamap', '--src-ditaval', 'en/a.ditaval', '--tgt-ditaval', 'zh/a.ditaval', '--out', 'pairs.jsonl', '--report', 'unmatched.csv', '--fail-on-unmatched']);
    assert.deepStrictEqual(args, {
      srcMaps: ['en/g.ditamap', 'en/h.ditamap'],
      tgtMaps: ['zh/g.ditamap'],
      srcRoot: 'en',
      tgtRoot: 'zh',
      srcDitaval: 'en/a.ditaval',
      tgtDitaval: 'zh/a.ditaval',
      srcLang: 'en-US',
      tgtLang: 'zh-CN',
      out: 'pairs.jsonl',
      report: 'unmatched.csv',
      failOnUnmatched: true,
      help: false,
      version: false,
    });
  });

  it('asks for help and the version without the rest', () => {
    assert.strictEqual(parseArgs(['-h']).help, true);
    assert.strictEqual(parseArgs(['--version']).version, true);
  });

  for (const [option, why] of [
    ['--src-map', /--src-map is needed/],
    ['--tgt-map', /--tgt-map is needed/],
    ['--src-root', /--src-root is needed.*relative to/],
    ['--tgt-root', /--tgt-root is needed.*relative to/],
    ['--src-lang', /--src-lang is needed/],
    ['--tgt-lang', /--tgt-lang is needed/],
  ] as const) {
    it(`needs ${option}`, () => {
      const i = base.indexOf(option);
      assert.throws(() => parseArgs([...base.slice(0, i), ...base.slice(i + 2)]), why);
    });
  }

  it('refuses what it does not know, a missing value, a repeated option and a bare argument', () => {
    assert.throws(() => parseArgs([...base, '--write']), UsageError);
    assert.throws(() => parseArgs([...base, '--out']), /--out needs a value/);
    assert.throws(() => parseArgs([...base, '--out', 'a', '--out', 'b']), /--out given more than once/);
    assert.throws(() => parseArgs([...base, '--src-root', 'x']), /--src-root given more than once/);
    assert.throws(() => parseArgs([...base, 'guide.ditamap']), /name the maps with --src-map and --tgt-map/);
    assert.throws(() => parseArgs([...base.slice(0, -2), '--tgt-lang', ' ']), /--tgt-lang needs a language code/);
  });

  it('refuses two sides that are in the same language, since nothing could be a translation of anything', () => {
    assert.throws(() => parseArgs([...base.slice(0, -2), '--tgt-lang', 'en-GB']), /both sides are in en/);
  });

  it('refuses the same file for the feed and for the report', () => {
    assert.throws(() => parseArgs([...base, '--out', 'x.csv', '--report', 'x.csv']), /--out and --report name the same file/);
  });
});
