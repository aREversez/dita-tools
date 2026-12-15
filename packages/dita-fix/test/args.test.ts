import * as assert from 'node:assert';
import { parseArgs, UsageError } from '../src/args';

describe('the command line', () => {
  it('reads links with its options, and does not write unless told', () => {
    const args = parseArgs(['links', '--map', 'a.ditamap', '--map', 'b.ditamap', '--root', '.', '--accept-case']);
    assert.strictEqual(args.command, 'links');
    assert.deepStrictEqual(args.maps, ['a.ditamap', 'b.ditamap']);
    assert.strictEqual(args.acceptCase, true);
    assert.strictEqual(args.write, false);
  });

  it('reads rename with the two paths, wherever the options are', () => {
    const args = parseArgs(['--write', 'rename', 'old.dita', '--json', 'new.dita']);
    assert.deepStrictEqual([args.command, args.paths, args.write, args.json], ['rename', ['old.dita', 'new.dita'], true, true]);
  });

  it('says what is wrong', () => {
    assert.throws(() => parseArgs([]), UsageError);
    assert.throws(() => parseArgs(['fix']), /unknown command "fix"/);
    assert.throws(() => parseArgs(['links', 'a.ditamap']), /links takes no paths/);
    assert.throws(() => parseArgs(['rename', 'only.dita']), /old path and the new path/);
    assert.throws(() => parseArgs(['rename', 'a', 'b', '--accept-case']), /belongs to links/);
    assert.throws(() => parseArgs(['links', '--root']), /needs a value/);
    assert.throws(() => parseArgs(['links', '--root', 'a', '--root', 'b']), /more than once/);
    assert.throws(() => parseArgs(['links', '--nope']), /unknown option/);
  });

  it('lets help and version stand alone', () => {
    assert.strictEqual(parseArgs(['--help']).help, true);
    assert.strictEqual(parseArgs(['-v']).version, true);
  });
});
