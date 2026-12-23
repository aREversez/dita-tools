import * as assert from 'node:assert';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ConfigError, CONFIG_FILE_NAME, findConfig, loadConfig, parseConfig } from '../src/config';

const file = resolve('/work/repo/ci/dita-check.json');
const parse = (value: unknown): ReturnType<typeof parseConfig> => parseConfig(JSON.stringify(value), file);
const rejects = (value: unknown | string, message: RegExp): void =>
  assert.throws(
    () => (typeof value === 'string' ? parseConfig(value, file) : parse(value)),
    (e: unknown) => e instanceof ConfigError && message.test(e.message) && e.message.startsWith(`${file}: `),
  );

describe('parseConfig', () => {
  it('reads every key and resolves paths against the folder of the file', () => {
    const c = parse({
      root: '..',
      failOn: 'warning',
      baseline: 'ci/known.json',
      maps: ['docs/guide.ditamap', { map: 'docs/admin.ditamap', ditaval: 'docs/admin.ditaval' }, { map: 'docs/user.ditamap' }],
      checks: { reportUnreferencedLinks: false, reportMultipleRefs: true },
    });
    assert.deepStrictEqual(c, {
      file,
      root: resolve('/work/repo'),
      failOn: 'warning',
      baseline: resolve('/work/repo/ci/ci/known.json'),
      maps: [
        { map: resolve('/work/repo/ci/docs/guide.ditamap') },
        { map: resolve('/work/repo/ci/docs/admin.ditamap'), ditaval: resolve('/work/repo/ci/docs/admin.ditaval') },
        { map: resolve('/work/repo/ci/docs/user.ditamap') },
      ],
      checks: { reportUnreferencedLinks: false, reportMultipleRefs: true },
    });
  });

  it('takes an empty object, and says nothing about what it does not set', () => {
    assert.deepStrictEqual(parse({}), { file });
  });

  describe('rejects what it cannot be sure to understand, naming the file and the key', () => {
    it('text that is not JSON', () => rejects('{ "maps": [ ', /not valid JSON/));
    it('JSON that is not an object', () => rejects([], /must be an object/));
    it('a key it does not know, which is most often a typo', () => rejects({ failon: 'error' }, /unknown key "failon"/));
    it('a failOn that is not a severity', () => rejects({ failOn: 'info' }, /failOn.*"error" or "warning"/));
    it('a root that is not a string', () => rejects({ root: 3 }, /root.*string/));
    it('a baseline that is not a path', () => rejects({ baseline: false }, /baseline.*path/));
    it('maps that are not a list', () => rejects({ maps: 'a.ditamap' }, /maps.*list/));
    it('an empty list of maps', () => rejects({ maps: [] }, /maps.*empty/));
    it('an entry that is neither a path nor an object with a map', () => rejects({ maps: ['a.ditamap', 7] }, /maps\[1\]/));
    it('an entry without a map', () => rejects({ maps: [{ ditaval: 'x.ditaval' }] }, /maps\[0\]\.map/));
    it('an entry with a key it does not know', () => rejects({ maps: [{ map: 'a.ditamap', ditval: 'x' }] }, /maps\[0\].*unknown key "ditval"/));
    it('a DITAVAL that is not a string', () => rejects({ maps: [{ map: 'a.ditamap', ditaval: true }] }, /maps\[0\]\.ditaval/));
    it('checks that are not an object', () => rejects({ checks: ['reportMultipleRefs'] }, /checks.*object/));
    it('a check it does not know, and lists the ones it does', () => rejects({ checks: { reportMultipleRef: true } }, /unknown check "reportMultipleRef".*reportMultipleRefs/));
    it('a check that is not true or false', () => rejects({ checks: { reportMultipleRefs: 'yes' } }, /reportMultipleRefs.*true or false/));
    it('useDitaval, and says why', () => rejects({ checks: { useDitaval: true } }, /useDitaval.*DITAVAL/));
    it('includeRemote: true, which would promise a test of web links', () => rejects({ checks: { includeRemote: true } }, /includeRemote.*not tested.*remove/));
    it('orphans that is not a boolean or an object', () => rejects({ orphans: 'yes' }, /orphans must be true, false or an object/));
    it('an orphans key it does not know, and lists the ones it does', () => rejects({ orphans: { ingore: [] } }, /orphans: unknown key "ingore" \(known: ignore\)/));
    it('an orphans.ignore that is not a list', () => rejects({ orphans: { ignore: 'templates' } }, /orphans\.ignore must be a list/));
    it('an orphans.ignore entry that is not a path', () => rejects({ orphans: { ignore: ['a', 3] } }, /orphans\.ignore\[1\] must be a path/));
  });
});

describe('findConfig and loadConfig', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dita-check-')));
  });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  it('finds dita-check.json in the folder it is given, and only there', () => {
    assert.strictEqual(findConfig(tmp), undefined);
    writeFileSync(join(tmp, CONFIG_FILE_NAME), '{}');
    assert.strictEqual(findConfig(tmp), join(tmp, CONFIG_FILE_NAME));
  });

  it('loads a file and names it when it cannot be read or parsed', () => {
    writeFileSync(join(tmp, CONFIG_FILE_NAME), '{ "maps": ["g.ditamap"] }');
    assert.deepStrictEqual(loadConfig(join(tmp, CONFIG_FILE_NAME)).maps, [{ map: join(tmp, 'g.ditamap') }]);
    assert.throws(() => loadConfig(join(tmp, 'absent.json')), /absent\.json/);
    writeFileSync(join(tmp, 'bad.json'), 'nope');
    assert.throws(() => loadConfig(join(tmp, 'bad.json')), (e: unknown) => e instanceof ConfigError && /bad\.json/.test(e.message));
  });
});

describe('parseConfig: orphans', () => {
  it('takes true as "look, with no exceptions", and false or nothing as "do not look"', () => {
    assert.deepStrictEqual(parse({ orphans: true }).orphans, { ignore: [] });
    assert.strictEqual(parse({ orphans: false }).orphans, undefined);
    assert.strictEqual(parse({}).orphans, undefined);
  });

  it('resolves the ignored paths against the folder of the file', () => {
    assert.deepStrictEqual(parse({ orphans: { ignore: ['templates', '../shared/x.dita'] } }).orphans, {
      ignore: [resolve('/work/repo/ci/templates'), resolve('/work/repo/shared/x.dita')],
    });
    assert.deepStrictEqual(parse({ orphans: {} }).orphans, { ignore: [] });
  });
});

describe('parseConfig: terms', () => {
  it('takes one path or a list, resolved against the folder of the file', () => {
    assert.deepStrictEqual(parse({ terms: 'terms.json' }).terms, [resolve('/work/repo/ci/terms.json')]);
    assert.deepStrictEqual(parse({ terms: ['terms.json', '../shared/words.json'] }).terms, [
      resolve('/work/repo/ci/terms.json'),
      resolve('/work/repo/shared/words.json'),
    ]);
    assert.strictEqual(parse({}).terms, undefined);
  });

  it('rejects what it cannot trust, naming the file and the key', () => {
    rejects({ terms: 3 }, /terms must be a path, or a list of paths/);
    rejects({ terms: '' }, /terms must be a path/);
    rejects({ terms: [] }, /terms is empty/);
    rejects({ terms: ['terms.json', 3] }, /terms\[1\] must be a path/);
  });
});

describe('includeRemote in a config file written for 0.3.0', () => {
  it('may stay when it is false', () => {
    assert.deepStrictEqual(parseConfig('{"checks":{"includeRemote":false,"reportMultipleRefs":true}}', '/p/dita-check.json').checks, { reportMultipleRefs: true });
  });
});
