import * as assert from 'node:assert';
import { parseArgs, UsageError } from '../src/args';

describe('parseArgs', () => {
  it('takes one map and defaults to failing on errors, text output and no root', () => {
    assert.deepStrictEqual(parseArgs(['guide.ditamap']), { map: 'guide.ditamap', failOn: 'error', json: false, help: false, version: false });
  });

  it('reads every option', () => {
    const a = parseArgs(['--root', 'repo', 'docs/g.ditamap', '--ditaval', 'v.ditaval', '--fail-on', 'warning', '--json']);
    assert.deepStrictEqual(a, { map: 'docs/g.ditamap', root: 'repo', ditaval: 'v.ditaval', failOn: 'warning', json: true, help: false, version: false });
  });

  it('needs no map for --help or --version', () => {
    assert.strictEqual(parseArgs(['--help']).help, true);
    assert.strictEqual(parseArgs(['-h']).help, true);
    assert.strictEqual(parseArgs(['--version']).version, true);
  });

  const rejects: Array<[string, string[], RegExp]> = [
    ['no map', [], /no map/],
    ['two maps', ['a.ditamap', 'b.ditamap'], /one map at a time/],
    ['an unknown option', ['--nope', 'a.ditamap'], /unknown option --nope/],
    ['an option without its value', ['a.ditamap', '--root'], /--root needs a value/],
    ['a repeated option', ['a.ditamap', '--root', 'x', '--root', 'y'], /more than once/],
    ['a failing severity that is not one', ['a.ditamap', '--fail-on', 'info'], /--fail-on takes/],
  ];
  for (const [name, argv, message] of rejects) {
    it(`rejects ${name}`, () => {
      assert.throws(() => parseArgs(argv), (e: unknown) => e instanceof UsageError && message.test(e.message));
    });
  }
});
