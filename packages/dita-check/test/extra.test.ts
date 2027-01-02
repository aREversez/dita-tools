import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { check, checkMaps, type Finding } from '../src/check';

const HEAD_MAP = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd">\n';
const HEAD_TOPIC = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n';
const map = (...body: string[]): string => `${HEAD_MAP}<map><title>Guide</title>\n${body.join('\n')}\n</map>\n`;
const topic = (id: string, body = ''): string => `${HEAD_TOPIC}<topic id="${id}"><title>${id}</title><body>${body}</body></topic>\n`;

const created: string[] = [];
function project(files: Record<string, string>): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dita-check-extra-')));
  created.push(dir);
  for (const [path, text] of Object.entries(files)) {
    const full = join(dir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
  }
  return dir;
}
after(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});

const brief = (findings: Finding[]): string[] => findings.map((f) => `${f.file}:${f.line} ${f.severity} ${f.category}`);

describe('a conkeyref whose element id is not in the key target', () => {
  const setup = (): string =>
    project({
      'guide.ditamap': map('<keydef keys="k" href="lib.dita"/>', '<topicref href="a.dita"/>', '<topicref href="lib.dita"/>'),
      'lib.dita': topic('lib', '<p id="present">present</p>'),
      'a.dita': topic(
        'a',
        '\n<p conkeyref="k/present">ok</p>\n<p conkeyref="k/lib/present">ok by topic</p>\n<p conkeyref="k/missing-id">fallback</p>\n<p conkeyref="k/lib/missing-id">fallback</p>\n',
      ),
    });

  it('reports the path that is not there, and not the one that is', async () => {
    const dir = setup();
    const r = await check(join(dir, 'guide.ditamap'), { root: dir, checks: { checkDuplicateTopicIds: true } });
    const missing = r.findings.filter((f) => f.category === 'invalid-id-reference');
    assert.deepStrictEqual(brief(missing), ['a.dita:6 error invalid-id-reference', 'a.dita:7 error invalid-id-reference']);
    assert.strictEqual(missing[0].message, 'Referenced ID path "lib/missing-id" not found');
    assert.ok(!r.findings.some((f) => f.message.includes('present')));
  });

  it('reports nothing when every conkeyref resolves', async () => {
    const dir = project({
      'guide.ditamap': map('<keydef keys="k" href="lib.dita"/>', '<topicref href="a.dita"/>', '<topicref href="lib.dita"/>'),
      'lib.dita': topic('lib', '<p id="present">present</p>'),
      'a.dita': topic('a', '<p conkeyref="k/present">ok</p>'),
    });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir });
    assert.deepStrictEqual(r.findings, []);
  });

  it('goes through a key map, the way a reuse library is reached', async () => {
    const dir = project({
      'maps/keys.ditamap': map('<keydef keys="reuse-lib" href="../topics/library.dita"/>'),
      'maps/guide.ditamap': map('<mapref href="keys.ditamap"/>', '<topicref href="../topics/task.dita"/>'),
      'topics/library.dita': topic('library', '<p id="step-save">Save.</p>'),
      'topics/task.dita': topic('task', '<p conkeyref="reuse-lib/step-missing">Do it.</p>'),
    });
    const r = await check(join(dir, 'maps', 'guide.ditamap'), { root: dir });
    assert.deepStrictEqual(brief(r.findings), ['topics/task.dita:3 error invalid-id-reference']);
    assert.strictEqual(r.findings[0].message, 'Referenced ID path "library/step-missing" not found');
  });
});

describe('a longdescref that names a file', () => {
  it('reports the attribute and the element when the file is not there, with the line of the reference', async () => {
    const dir = project({
      'guide.ditamap': map('<topicref href="a.dita"/>'),
      'a.dita': topic(
        'a',
        '\n<p><image href="pic.png" longdescref="missing-desc.png"/></p>\n<p><image href="pic.png"><longdescref href="missing-elem.png"/></image></p>\n<p><image href="pic.png" longdescref="desc.png"/></p>',
      ),
      'pic.png': '',
      'desc.png': '',
    });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir });
    assert.deepStrictEqual(brief(r.findings), [
      'a.dita:4 error missing-resource',
      'a.dita:5 error missing-resource',
    ]);
    assert.strictEqual(r.findings[0].message, 'Referenced resource not found: missing-desc.png');
    assert.strictEqual(r.findings[1].message, 'Referenced resource not found: missing-elem.png');
  });

  it('leaves out a longdescref inside content a DITAVAL excludes, and one that points into the topic itself', async () => {
    const dir = project({
      'guide.ditamap': map('<topicref href="a.dita"/>'),
      'a.dita': topic(
        'a',
        '\n<p><image href="pic.png" longdescref="#description"/></p>\n<p audience="internal"><image href="pic.png" longdescref="missing.png"/></p>\n<p id="description">About the picture.</p>',
      ),
      'pic.png': '',
      'internal.ditaval': '<val><prop action="exclude" att="audience" val="internal"/></val>',
    });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir, ditaval: join(dir, 'internal.ditaval') });
    assert.deepStrictEqual(r.findings, []);
  });
});

describe('duplicate ids and keys across publications', () => {
  const bilingual = (): Record<string, string> => ({
    'maps/en.ditamap': map(
      '<keydef keys="product" href="../topics/en/overview.dita"/>',
      '<topicref href="../topics/en/overview.dita"/>',
      '<topicref href="../topics/en/install.dita"/>',
    ),
    'maps/zh.ditamap': map(
      '<keydef keys="product" href="../topics/zh/overview.dita"/>',
      '<topicref href="../topics/zh/overview.dita"/>',
      '<topicref href="../topics/zh/install.dita"/>',
    ),
    'topics/en/overview.dita': topic('overview'),
    'topics/en/install.dita': topic('install'),
    'topics/zh/overview.dita': topic('overview'),
    'topics/zh/install.dita': topic('install'),
  });

  it('does not report the same id or key in two maps that never share a publication', async () => {
    const dir = project(bilingual());
    const r = await checkMaps(
      [{ map: join(dir, 'maps', 'en.ditamap') }, { map: join(dir, 'maps', 'zh.ditamap') }],
      { root: dir, checks: { checkDuplicateTopicIds: true } },
    );
    assert.deepStrictEqual(r.findings, []);
  });

  it('still reports the same id when one map reaches both topics', async () => {
    const dir = project(bilingual());
    writeFileSync(join(dir, 'maps', 'all.ditamap'), map('<topicref href="../topics/en/overview.dita"/>', '<topicref href="../topics/zh/overview.dita"/>'));
    const r = await check(join(dir, 'maps', 'all.ditamap'), { root: dir, checks: { checkDuplicateTopicIds: true } });
    assert.deepStrictEqual(
      r.findings.filter((f) => f.category === 'duplicate-id').map((f) => f.severity),
      ['error', 'error'],
    );
  });

  it('still reports a key defined twice in one publication', async () => {
    const dir = project({
      'guide.ditamap': map('<keydef keys="k" href="a.dita"/>', '<keydef keys="k" href="b.dita"/>', '<topicref href="a.dita"/>', '<topicref href="b.dita"/>'),
      'a.dita': topic('a'),
      'b.dita': topic('b'),
    });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir });
    assert.ok(r.findings.some((f) => f.category === 'duplicate-key'), `no duplicate-key in: ${brief(r.findings).join(', ')}`);
  });
});

describe('a conref loop between two topics', () => {
  it('reports both references as errors, where they are written', async () => {
    const dir = project({
      'guide.ditamap': map('<topicref href="a.dita"/>', '<topicref href="b.dita"/>'),
      'a.dita': topic('a', '\n<p id="pa" conref="b.dita#b/pb"/>'),
      'b.dita': topic('b', '\n<p id="pb" conref="a.dita#a/pa"/>'),
    });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir });
    const cycles = r.findings.filter((f) => f.category === 'conref-cycle');
    assert.deepStrictEqual(brief(cycles), ['a.dita:4 error conref-cycle', 'b.dita:4 error conref-cycle']);
    assert.strictEqual(cycles[0].message, 'Content reference closes a cycle: b.dita#b/pb');
  });

  it('reports a loop through conkeyrefs as well', async () => {
    const dir = project({
      'guide.ditamap': map(
        '<keydef keys="ka" href="a.dita"/>',
        '<keydef keys="kb" href="b.dita"/>',
        '<topicref href="a.dita"/>',
        '<topicref href="b.dita"/>',
      ),
      'a.dita': topic('a', '\n<p id="pa" conkeyref="kb/pb"/>'),
      'b.dita': topic('b', '\n<p id="pb" conkeyref="ka/pa"/>'),
    });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir });
    assert.deepStrictEqual(brief(r.findings.filter((f) => f.category === 'conref-cycle')), [
      'a.dita:4 error conref-cycle',
      'b.dita:4 error conref-cycle',
    ]);
  });

  it('reports a loop inside one topic file', async () => {
    const dir = project({
      'guide.ditamap': map('<topicref href="a.dita"/>'),
      'a.dita': topic('a', '\n<p id="pa" conref="#a/pb"/>\n<p id="pb" conref="#a/pa"/>'),
    });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir });
    assert.deepStrictEqual(brief(r.findings.filter((f) => f.category === 'conref-cycle')), [
      'a.dita:4 error conref-cycle',
      'a.dita:5 error conref-cycle',
    ]);
  });

  it('reports nothing when the references do not close a loop', async () => {
    const dir = project({
      'guide.ditamap': map('<topicref href="a.dita"/>', '<topicref href="b.dita"/>', '<topicref href="c.dita"/>'),
      'a.dita': topic('a', '\n<p id="pa" conref="b.dita#b/pb"/>'),
      'b.dita': topic('b', '\n<p id="pb" conref="c.dita#c/pc"/>'),
      'c.dita': topic('c', '\n<p id="pc">end</p>'),
    });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir });
    assert.deepStrictEqual(r.findings, []);
  });

  it('leaves out a loop inside content the DITAVAL excludes', async () => {
    const dir = project({
      'guide.ditamap': map('<topicref href="a.dita"/>', '<topicref href="b.dita"/>'),
      'a.dita': topic('a', '\n<p id="pa" audience="internal" conref="b.dita#b/pb"/>'),
      'b.dita': topic('b', '\n<p id="pb" audience="internal" conref="a.dita#a/pa"/>'),
      'hide.ditaval': '<val><prop action="exclude" att="audience" val="internal"/></val>',
    });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir, ditaval: join(dir, 'hide.ditaval') });
    assert.deepStrictEqual(r.findings.filter((f) => f.category === 'conref-cycle'), []);
  });
});

describe('a link to a topic a DITAVAL removes from the maps', () => {
  it('says the filter removed it, not that no map names it', async () => {
    const dir = project({
      'guide.ditamap': map('<topicref href="a.dita"/>', '<topicref href="b.dita" audience="internal"/>'),
      'a.dita': topic('a', '\n<p><xref href="b.dita">B</xref></p>'),
      'b.dita': topic('b'),
      'hide.ditaval': '<val><prop action="exclude" att="audience" val="internal"/></val>',
    });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir, ditaval: join(dir, 'hide.ditaval') });
    const links = r.findings.filter((f) => f.category === 'unreferenced-link');
    assert.deepStrictEqual(brief(links), ['a.dita:4 warning unreferenced-link']);
    assert.strictEqual(links[0].message, 'Link target is removed from the maps by the profiling filters: b.dita');
  });

  it('says no map names a target that only an excluded reltable row names', async () => {
    const dir = project({
      'guide.ditamap': map(
        '<topicref href="a.dita"/>',
        '<reltable><relrow><relcell><topicref href="a.dita"/></relcell><relcell><topicref href="b.dita" audience="internal"/></relcell></relrow></reltable>',
      ),
      'a.dita': topic('a', '\n<p><xref href="b.dita">B</xref></p>'),
      'b.dita': topic('b'),
      'hide.ditaval': '<val><prop action="exclude" att="audience" val="internal"/></val>',
    });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir, ditaval: join(dir, 'hide.ditaval') });
    const links = r.findings.filter((f) => f.category === 'unreferenced-link');
    assert.deepStrictEqual(brief(links), ['a.dita:4 warning unreferenced-link']);
    assert.strictEqual(links[0].message, 'Link target is not referenced in any map: b.dita');
  });
});
