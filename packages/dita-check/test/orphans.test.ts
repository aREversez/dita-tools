import * as assert from 'node:assert';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkMaps, completenessOptions, type CheckResult } from '../src/check';
import { scopeLines } from '../src/format';
import { findOrphans, type ListFolder } from '../src/orphans';

const topic = (id: string, body = ''): string =>
  `<?xml version="1.0"?><!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd"><topic id="${id}"><title>${id}</title><body><p>x</p>${body}</body></topic>`;
const map = (body: string): string =>
  `<?xml version="1.0"?><!DOCTYPE map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd"><map><title>m</title>${body}</map>`;

describe('orphans', () => {
  let dir: string;
  const put = (name: string, text: string): void => {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  };
  const orphans = async (options: { ignore?: string[]; ditaval?: string } = {}): Promise<string[]> => {
    const r = await checkMaps([{ map: join(dir, 'root.ditamap'), ditaval: options.ditaval }], {
      root: dir,
      orphans: { ignore: (options.ignore ?? []).map((p) => join(dir, p)) },
    });
    return r.findings.filter((f) => f.category === 'unreferenced-file').map((f) => f.file);
  };

  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'dita-check-orphans-')));
    put('root.ditamap', map('<topicref href="listed.dita"/><keydef keys="k" href="by-key.dita"/>'));
    put('listed.dita', topic('listed', '<p><xref href="linked.dita"/></p>'));
    put('linked.dita', topic('linked'));
    put('by-key.dita', topic('bykey'));
    put('lonely.dita', topic('lonely'));
    put('sub/deep.dita', topic('deep'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reports a .dita file no map lists and nothing links to, at any depth', async () => {
    assert.deepStrictEqual(await orphans(), ['lonely.dita', 'sub/deep.dita']);
  });

  it('reports it as a warning on line 1, in its own category', async () => {
    const r = await checkMaps([{ map: join(dir, 'root.ditamap') }], { root: dir, orphans: { ignore: [] } });
    const f = r.findings.find((x) => x.file === 'lonely.dita');
    assert.deepStrictEqual(f && [f.line, f.severity, f.category], [1, 'warning', 'unreferenced-file']);
  });

  it('does not report a file that is linked to, or named by a key definition', async () => {
    const found = await orphans();
    assert.ok(!found.includes('linked.dita') && !found.includes('by-key.dita'));
  });

  it('is silent unless asked', async () => {
    const r = await checkMaps([{ map: join(dir, 'root.ditamap') }], { root: dir });
    assert.deepStrictEqual(r.findings.filter((f) => f.category === 'unreferenced-file'), []);
  });

  it('leaves out an ignored file, an ignored folder, node_modules and folders that start with a dot', async () => {
    put('node_modules/pkg/x.dita', topic('nm'));
    put('.hidden/y.dita', topic('hidden'));
    assert.deepStrictEqual(await orphans({ ignore: ['lonely.dita', 'sub'] }), []);
  });

  it('does not take a folder for an ignored one because its name starts the same', async () => {
    put('subway/z.dita', topic('z'));
    assert.deepStrictEqual(await orphans({ ignore: ['sub'] }), ['lonely.dita', 'subway/z.dita']);
  });

  it('does not report a topic that a DITAVAL leaves out of the build', async () => {
    put('root.ditamap', map('<topicref href="listed.dita"/><keydef keys="k" href="by-key.dita"/><topicref href="expert.dita" audience="expert"/>'));
    put('expert.dita', topic('expert'));
    put('novice.ditaval', '<val><prop att="audience" val="expert" action="exclude"/></val>');
    assert.ok(!(await orphans({ ditaval: join(dir, 'novice.ditaval') })).includes('expert.dita'));
    assert.deepStrictEqual(await orphans({ ditaval: join(dir, 'novice.ditaval') }), ['lonely.dita', 'sub/deep.dita']);
  });
});

// A process that runs as root reads every folder, so most of these give `findOrphans` a lister that fails for one.
describe('a folder that cannot be read', () => {
  let dir: string;
  const put = (name: string, text: string): void => {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  };
  const refusing =
    (bad: string, code = 'EACCES'): ListFolder =>
    (d) => {
      if (d === bad) throw Object.assign(new Error(`${code}: permission denied, scandir '${d}'`), { code });
      return readdirSync(d, { withFileTypes: true });
    };
  const reached = (): string[] => ['listed.dita'].map((f) => join(dir, f));

  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'dita-check-orphans-')));
    put('listed.dita', topic('listed'));
    put('lonely.dita', topic('lonely'));
    put('locked/hidden.dita', topic('hidden'));
    put('other/deep.dita', topic('deep'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const summary = (found: ReturnType<typeof findOrphans>): string[][] => found.map((f) => [f.file, f.severity, f.category]);

  it('does not stop the search: the files in the other folders are still reported, and the folder is a finding of its own', () => {
    const found = findOrphans(dir, reached(), { ignore: [] }, refusing(join(dir, 'locked')));
    assert.deepStrictEqual(summary(found), [
      ['locked', 'warning', 'orphan-scan-incomplete'],
      ['lonely.dita', 'warning', 'unreferenced-file'],
      ['other/deep.dita', 'warning', 'unreferenced-file'],
    ]);
    assert.strictEqual(found[0].line, 1);
    assert.strictEqual(found[0].message, 'Folder could not be read (EACCES): the .dita files in it were not checked for being unreferenced');
  });

  it('names the error code the folder gave', () => {
    const found = findOrphans(dir, reached(), { ignore: [] }, refusing(join(dir, 'other'), 'EPERM'));
    assert.match(found.find((f) => f.file === 'other')?.message ?? '', /\(EPERM\)/);
  });

  it('says nothing about a folder that was read, so a complete search has no such finding', () => {
    const found = findOrphans(dir, reached(), { ignore: [] });
    assert.deepStrictEqual(found.filter((f) => f.category === 'orphan-scan-incomplete'), []);
  });

  it('says nothing about a folder under an ignored path: nothing in it was meant to be found', () => {
    const found = findOrphans(dir, reached(), { ignore: [join(dir, 'locked')] }, refusing(join(dir, 'locked')));
    assert.deepStrictEqual(summary(found), [
      ['lonely.dita', 'warning', 'unreferenced-file'],
      ['other/deep.dita', 'warning', 'unreferenced-file'],
    ]);
  });

  it('is an error when the root itself cannot be read: there is no search, and a green run would say there is nothing', () => {
    assert.throws(() => findOrphans(dir, reached(), { ignore: [] }, refusing(dir)), (err: Error) => err.message === `${dir}: cannot be read (EACCES), so no file could be checked for being unreferenced`);
  });

  it('reaches the report of a run, which says the search was partial', async () => {
    put('root.ditamap', map('<topicref href="listed.dita"/>'));
    const r = await checkMaps([{ map: join(dir, 'root.ditamap') }], { root: dir, orphans: { ignore: [] } });
    assert.strictEqual(r.scope?.orphansSkipped, undefined, 'a complete search says nothing');
    const partial: CheckResult = { ...r, scope: { files: 1, checks: completenessOptions(undefined, []), orphans: true, orphansSkipped: 2, filtered: false } };
    assert.match(scopeLines(partial).join('\n'), /topics no map reaches \(partly: 2 folders could not be read\)/);
    assert.match(scopeLines({ ...partial, scope: { ...partial.scope!, orphansSkipped: undefined } }).join('\n'), /topics no map reaches(?! \()/);
  });

  // The real thing, where the host allows it: root and Windows read a folder with no permissions.
  it('is the same for a folder the file system refuses', async function () {
    if (process.platform === 'win32' || (process.getuid !== undefined && process.getuid() === 0)) this.skip();
    put('root.ditamap', map('<topicref href="listed.dita"/>'));
    chmodSync(join(dir, 'locked'), 0o000);
    try {
      const r = await checkMaps([{ map: join(dir, 'root.ditamap') }], { root: dir, orphans: { ignore: [] } });
      assert.deepStrictEqual(
        r.findings.filter((f) => f.category === 'orphan-scan-incomplete' || f.category === 'unreferenced-file').map((f) => f.file),
        ['locked', 'lonely.dita', 'other/deep.dita'],
      );
      assert.strictEqual(r.scope?.orphansSkipped, 1);
    } finally {
      chmodSync(join(dir, 'locked'), 0o755);
    }
  });
});
