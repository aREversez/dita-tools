import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkMaps } from '../src/check';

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
