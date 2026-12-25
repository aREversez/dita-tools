import * as assert from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyBaseline, createBaseline, serializeBaseline } from '../src/baseline';
import { check, checkMaps } from '../src/check';
import { exitCodeFor } from '../src/exitCodes';
import { formatJson, formatText } from '../src/format';
import { formatGitlab } from '../src/report';

describe('topicTitle in the JSON report', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-check-title-'));
    const put = (name: string, text: string): void => writeFileSync(join(dir, name), text);
    const xref = '<body><p><xref href="gone.dita">x</xref></p></body>';
    put('guide.ditamap', '<map class="- map/map "><title class="- topic/title ">手册</title><topicref class="- map/topicref " href="a.dita"/><topicref class="- map/topicref " href="bad.dita"/></map>');
    put('a.dita', `<topic class="- topic/topic " id="a"><title class="- topic/title ">安装指南</title><body class="- topic/body "><p class="- topic/p "><xref class="- topic/xref " href="gone.dita">x</xref></p></body></topic>`);
    put('bad.dita', `<topic id="b"><title>坏文件</title>${xref}`);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('adds the title last, and leaves it out for a malformed file', async () => {
    const result = await check(join(dir, 'guide.ditamap'), { root: dir });
    const json = JSON.parse(formatJson(result)) as { findings: Array<Record<string, unknown>> };
    const good = json.findings.find((f) => f.file === 'a.dita');
    const bad = json.findings.find((f) => f.file === 'bad.dita');
    assert.ok(good && bad, JSON.stringify(json.findings));
    assert.strictEqual(good.topicTitle, '安装指南');
    assert.deepStrictEqual(Object.keys(good), ['file', 'line', 'severity', 'category', 'message', 'topicTitle']);
    assert.ok(!('topicTitle' in bad));
    // Everything but the added field is what it was, in the same order.
    assert.deepStrictEqual(json.findings.map(({ topicTitle: _, ...f }) => f), result.findings);
  });

  it('leaves the baseline, the exit code, the text and the GitLab report alone', async () => {
    const result = await check(join(dir, 'guide.ditamap'), { root: dir });
    const before = serializeBaseline(createBaseline(result.findings));
    const exit = exitCodeFor(result.findings, 'error');
    formatJson(result);
    assert.strictEqual(serializeBaseline(createBaseline(result.findings)), before);
    assert.strictEqual(applyBaseline(result.findings, createBaseline(result.findings)).fresh.length, 0);
    assert.strictEqual(exitCodeFor(result.findings, 'error'), exit);
    assert.ok(!formatText(result).join('\n').includes('安装指南'));
    assert.ok(!formatGitlab(result, { base: dir }).includes('安装指南'));
  });
});

describe('topicTitle as a publication shows it', () => {
  let dir: string;
  const put = (name: string, text: string): void => writeFileSync(join(dir, name), text);
  const ph = (attributes: string, text = ''): string => `<ph class="- topic/ph " ${attributes}>${text}</ph>`;
  const topic = (id: string, title: string, body = ''): string =>
    `<topic class="- topic/topic " id="${id}"><title class="- topic/title ">${title}</title><body class="- topic/body ">${body}</body></topic>`;
  const xref = (href: string, platform: string): string =>
    `<p class="- topic/p " platform="${platform}"><xref class="- topic/xref " href="${href}">x</xref></p>`;
  const map = (brand: string): string =>
    `<map class="- map/map "><title class="- topic/title ">${ph('keyref="product"')} 手册</title>` +
    `<keydef class="+ map/topicref mapgroup-d/keydef " keys="product"><topicmeta class="- map/topicmeta "><keywords class="- topic/keywords ">` +
    `<keyword class="- topic/keyword ">${brand}</keyword></keywords></topicmeta></keydef><topicref class="- map/topicref " href="a.dita"/></map>`;
  const json = (result: Awaited<ReturnType<typeof checkMaps>>): Array<{ file: string; message: string; topicTitle?: string }> =>
    (JSON.parse(formatJson(result)) as { findings: Array<{ file: string; message: string; topicTitle?: string }> }).findings;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-check-publication-'));
    put('yb.ditamap', map('云博'));
    put('bs.ditamap', map('博创'));
    put('a.dita', topic('a', `安装 ${ph('keyref="product"')}`, xref('gone-pdf.dita', 'pdf') + xref('gone-web.dita', 'web')));
    put('pdf.ditaval', '<val><prop att="platform" val="web" action="exclude"/></val>');
    put('web.ditaval', '<val><prop att="platform" val="pdf" action="exclude"/></val>');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const entries = (): Array<{ map: string; ditaval: string }> => [
    { map: join(dir, 'yb.ditamap'), ditaval: join(dir, 'pdf.ditaval') },
    { map: join(dir, 'bs.ditamap'), ditaval: join(dir, 'web.ditaval') },
  ];

  it('titles each finding by the run that reported it', async () => {
    const found = json(await checkMaps(entries(), { root: dir }));
    assert.strictEqual(found.find((f) => f.message.includes('gone-pdf'))?.topicTitle, '安装 云博');
    assert.strictEqual(found.find((f) => f.message.includes('gone-web'))?.topicTitle, '安装 博创');
  });

  it('keeps the raw title of a topic no map reaches', async () => {
    put('orphan.dita', topic('o', `废弃 ${ph('keyref="product"')}`));
    const found = json(await checkMaps(entries(), { root: dir, orphans: { ignore: [] } }));
    assert.strictEqual(found.find((f) => f.file === 'orphan.dita')?.topicTitle, '废弃');
  });

  it('gives a finding that no run reported the title of a publication that has its file', async () => {
    put('yb.ditamap', map('云博').replace('<map ', '<map xml:lang="zh-CN" '));
    const terms = [{ lang: 'zh-CN', forbidden: ['安装'], use: '部署', case: false, allow: [], severity: 'warning' as const }];
    const found = json(await checkMaps([entries()[0]], { root: dir, terms }));
    const term = found.find((f) => f.file === 'a.dita' && f.message.includes('部署'));
    assert.strictEqual(term?.topicTitle, '安装 云博', JSON.stringify(found));
  });

  it('looks no title up when told not to', async () => {
    const result = await checkMaps(entries(), { root: dir, titles: false });
    assert.strictEqual(result.resolvedTitles?.size, 0);
  });
});
