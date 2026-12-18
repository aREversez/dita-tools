import * as assert from 'node:assert';
import { parseArgs, UsageError } from '../src/args';

describe('the command line', () => {
  it('takes any number of maps and the other options once each', () => {
    const args = parseArgs(['--map', 'a.ditamap', '--map', 'b.ditamap', '--root', '.', '--ditaval', 'x.ditaval', '--config', 'c.json', '--out', 'feed.jsonl', '--lang', ' en-US ']);
    assert.deepStrictEqual(args, {
      maps: ['a.ditamap', 'b.ditamap'],
      root: '.',
      ditaval: 'x.ditaval',
      config: 'c.json',
      out: 'feed.jsonl',
      lang: 'en-US',
      help: false,
      version: false,
    });
  });

  it('asks for help and the version', () => {
    assert.strictEqual(parseArgs(['-h']).help, true);
    assert.strictEqual(parseArgs(['--version']).version, true);
  });

  it('refuses what it does not know, a missing value, a repeated option and a bare argument', () => {
    assert.throws(() => parseArgs(['--write']), UsageError);
    assert.throws(() => parseArgs(['--map']), /--map needs a value/);
    assert.throws(() => parseArgs(['--out', 'a', '--out', 'b']), /--out given more than once/);
    assert.throws(() => parseArgs(['guide.ditamap']), /name the maps with --map/);
    assert.throws(() => parseArgs(['--lang', ' ']), /--lang needs a language code/);
  });
});
