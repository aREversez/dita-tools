import * as assert from 'node:assert';
import { parseArgs, UsageError } from '../src/args';

describe('the arguments of the server', () => {
  it('takes the maps positionally, and --map more than once', () => {
    assert.deepStrictEqual(parseArgs(['a.ditamap', '--map', 'b.ditamap', '--map', 'c.ditamap']).maps, ['a.ditamap', 'b.ditamap', 'c.ditamap']);
  });

  it('takes a root and a config file', () => {
    const args = parseArgs(['--root', 'docs', '--config', 'ci/dita-check.json']);
    assert.strictEqual(args.root, 'docs');
    assert.strictEqual(args.config, 'ci/dita-check.json');
  });

  it('requires explicit opt-in for write tools', () => {
    assert.strictEqual(parseArgs([]).allowWrite, false);
    assert.strictEqual(parseArgs(['--allow-write']).allowWrite, true);
  });

  it('takes everything after -- as a map, even what looks like an option', () => {
    assert.deepStrictEqual(parseArgs(['--', '--odd.ditamap']).maps, ['--odd.ditamap']);
  });

  it('refuses an option it does not know, and one given twice', () => {
    assert.throws(() => parseArgs(['--depth', '2']), UsageError);
    assert.throws(() => parseArgs(['--root', 'a', '--root', 'b']), /more than once/);
    assert.throws(() => parseArgs(['--root']), /needs a value/);
  });

  it('reads --help and --version without needing anything else', () => {
    assert.strictEqual(parseArgs(['--help']).help, true);
    assert.strictEqual(parseArgs(['-v']).version, true);
  });
});
