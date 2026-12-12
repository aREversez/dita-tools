import * as assert from 'node:assert';
import { parseArgs, UsageError } from '../src/args';

describe('parseArgs', () => {
  it('takes a map and leaves everything else unset, so that the config file can supply it', () => {
    assert.deepStrictEqual(parseArgs(['guide.ditamap']), { maps: ['guide.ditamap'], updateBaseline: false, format: 'text', help: false, version: false });
  });

  it('takes several maps, or none', () => {
    assert.deepStrictEqual(parseArgs(['a.ditamap', 'b.ditamap']).maps, ['a.ditamap', 'b.ditamap']);
    assert.deepStrictEqual(parseArgs([]).maps, []);
  });

  it('reads every option', () => {
    const a = parseArgs(['--root', 'repo', 'docs/g.ditamap', '--ditaval', 'v.ditaval', '--config', 'ci.json', '--baseline', 'b.json', '--update-baseline', '--fail-on', 'warning']);
    assert.deepStrictEqual(a, {
      maps: ['docs/g.ditamap'],
      root: 'repo',
      ditaval: 'v.ditaval',
      config: 'ci.json',
      baseline: 'b.json',
      updateBaseline: true,
      failOn: 'warning',
      format: 'text',
      help: false,
      version: false,
    });
  });

  it('takes --json as another name for --format json, in either order, and a format of the four', () => {
    assert.strictEqual(parseArgs(['a.ditamap', '--json']).format, 'json');
    assert.strictEqual(parseArgs(['a.ditamap', '--json', '--format', 'json']).format, 'json');
    assert.strictEqual(parseArgs(['a.ditamap', '--format', 'json', '--json']).format, 'json');
    for (const f of ['text', 'json', 'github', 'gitlab']) assert.strictEqual(parseArgs(['a.ditamap', '--format', f]).format, f);
  });

  it('takes a file for a json or gitlab report', () => {
    assert.strictEqual(parseArgs(['a.ditamap', '--format', 'gitlab', '--output', 'gl.json']).output, 'gl.json');
    assert.strictEqual(parseArgs(['a.ditamap', '--json', '--output', 'r.json']).output, 'r.json');
  });

  it('takes everything after -- for a map, whatever it starts with', () => {
    assert.deepStrictEqual(parseArgs(['--root', 'r', '--', '-odd.ditamap', '--json']).maps, ['-odd.ditamap', '--json']);
    assert.strictEqual(parseArgs(['--root', 'r', '--', '--json']).format, 'text');
  });

  it('needs no map for --help or --version, even with a DITAVAL', () => {
    assert.strictEqual(parseArgs(['--help']).help, true);
    assert.strictEqual(parseArgs(['-h']).help, true);
    assert.strictEqual(parseArgs(['--version']).version, true);
  });

  const rejects: Array<[string, string[], RegExp]> = [
    ['a DITAVAL with several maps', ['a.ditamap', 'b.ditamap', '--ditaval', 'v.ditaval'], /applies to one map.*dita-check\.json/],
    ['an update of the baseline together with --json', ['a.ditamap', '--baseline', 'b.json', '--update-baseline', '--json'], /--update-baseline.*--json/],
    ['a format it does not know', ['a.ditamap', '--format', 'xml'], /--format takes "text", "json", "github", "gitlab", not "xml"/],
    ['--json and another format', ['a.ditamap', '--json', '--format', 'github'], /--json and --format github ask for different formats/],
    ['another format and --json', ['a.ditamap', '--format', 'github', '--json'], /--format github and --json ask for different formats/],
    ['an output for the text format', ['a.ditamap', '--output', 'r.txt'], /--output writes the report of --format json or --format gitlab/],
    ['an output for the github format', ['a.ditamap', '--format', 'github', '--output', 'r.txt'], /--output/],
    ['an update of the baseline with a format', ['a.ditamap', '--baseline', 'b.json', '--update-baseline', '--format', 'gitlab'], /--update-baseline.*--format/],
    ['--baseline without a file', ['a.ditamap', '--baseline'], /--baseline needs a value/],
    ['a DITAVAL with no map to apply it to', ['--ditaval', 'v.ditaval'], /needs the map/],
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
