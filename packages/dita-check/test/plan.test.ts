import * as assert from 'node:assert';
import { parseArgs, UsageError } from '../src/args';
import type { Config } from '../src/config';
import { plan } from '../src/plan';

const config: Config = {
  file: '/r/dita-check.json',
  root: '/r',
  failOn: 'warning',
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
    });
  });

  it('has nothing to run without a map from either place, and says where one can be given', () => {
    assert.throws(() => plan(parseArgs([]), undefined), (e: unknown) => e instanceof UsageError && /no map given.*dita-check\.json/.test(e.message));
    assert.throws(() => plan(parseArgs([]), { file: '/r/dita-check.json' }), UsageError);
  });
});
