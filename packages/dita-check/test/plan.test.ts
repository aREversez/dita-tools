import * as assert from 'node:assert';
import { parseArgs, UsageError } from '../src/args';
import type { Config } from '../src/config';
import { plan } from '../src/plan';

const config: Config = {
  file: '/r/dita-check.json',
  root: '/r',
  failOn: 'warning',
  baseline: '/r/known.json',
  maps: [{ map: '/r/a.ditamap' }, { map: '/r/b.ditamap', ditaval: '/r/b.ditaval' }],
  checks: { reportMultipleRefs: true },
};

describe('plan', () => {
  it('takes everything from the config when the command line names nothing', () => {
    assert.deepStrictEqual(plan(parseArgs([]), config), {
      entries: config.maps,
      root: '/r',
      failOn: 'warning',
      checks: { reportMultipleRefs: true },
      baseline: '/r/known.json',
      updateBaseline: false,
    });
  });

  it('lets the command line win', () => {
    const p = plan(parseArgs(['x.ditamap', '--root', 'other', '--fail-on', 'error']), config);
    assert.strictEqual(p.root, 'other');
    assert.strictEqual(p.failOn, 'error');
  });

  it('replaces the config\'s maps with the ones given, and does not merge the lists', () => {
    assert.deepStrictEqual(plan(parseArgs(['x.ditamap']), config).entries, [{ map: 'x.ditamap', ditaval: undefined }]);
  });

  it('gives the DITAVAL of the command line to the map of the command line', () => {
    assert.deepStrictEqual(plan(parseArgs(['x.ditamap', '--ditaval', 'v.ditaval']), config).entries, [{ map: 'x.ditamap', ditaval: 'v.ditaval' }]);
  });

  it('keeps the config\'s checks when the command line gives maps', () => {
    assert.deepStrictEqual(plan(parseArgs(['x.ditamap']), config).checks, { reportMultipleRefs: true });
  });

  it('fails on errors, with no root and no switches, when there is no config', () => {
    assert.deepStrictEqual(plan(parseArgs(['x.ditamap']), undefined), {
      entries: [{ map: 'x.ditamap', ditaval: undefined }],
      root: undefined,
      failOn: 'error',
      checks: undefined,
      baseline: undefined,
      updateBaseline: false,
    });
  });

  it('lets --baseline win over the config file\'s baseline', () => {
    assert.strictEqual(plan(parseArgs(['--baseline', 'mine.json']), config).baseline, 'mine.json');
  });

  it('updates the baseline the command line names, or the config file\'s, and has nothing to write without one', () => {
    assert.deepStrictEqual(
      [plan(parseArgs(['x.ditamap', '--baseline', 'b.json', '--update-baseline']), undefined).updateBaseline, plan(parseArgs(['--update-baseline']), config).baseline],
      [true, '/r/known.json'],
    );
    assert.throws(
      () => plan(parseArgs(['x.ditamap', '--update-baseline']), undefined),
      (e: unknown) => e instanceof UsageError && /--update-baseline needs a baseline.*"baseline"/.test(e.message),
    );
  });

  it('has nothing to run without a map from either place, and says where one can be given', () => {
    assert.throws(() => plan(parseArgs([]), undefined), (e: unknown) => e instanceof UsageError && /no map given.*dita-check\.json/.test(e.message));
    assert.throws(() => plan(parseArgs([]), { file: '/r/dita-check.json' }), UsageError);
  });

  it('hands on the orphan search from the config, and leaves the key out when there is none', () => {
    const withOrphans = plan(parseArgs([]), { ...config, orphans: { ignore: ['/r/templates'] } });
    assert.deepStrictEqual(withOrphans.orphans, { ignore: ['/r/templates'] });
    assert.ok(!('orphans' in plan(parseArgs([]), config)));
  });
});
