import * as assert from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkProject } from '../src/check';
import { loadConfig } from '../src/config';
import { projectDiagnostics } from '../src/diagnostics';
import { linksPreview } from '../src/links';
import { refsOf } from '../src/refsOf';
import { renamePreview } from '../src/rename';
import { findUnreferenced } from '../src/unreferenced';
import { whereUsed } from '../src/whereUsed';

describe('topicTitle as a publication shows it', () => {
  let dir: string;
  let args: { root: string; maps: string[] };
  const put = (name: string, text: string): void => writeFileSync(join(dir, name), text);
  const ph = (attributes: string, text = ''): string => `<ph class="- topic/ph " ${attributes}>${text}</ph>`;
  const product = ph('keyref="product"');
  const topic = (id: string, title: string, body = ''): string =>
    `<topic class="- topic/topic " id="${id}"><title class="- topic/title ">${title}</title><body class="- topic/body ">${body}</body></topic>`;
  const xref = (href: string, attributes = ''): string => `<p class="- topic/p " ${attributes}><xref class="- topic/xref " href="${href}">x</xref></p>`;
  const ref = (href: string): string => `<topicref class="- map/topicref " href="${href}"/>`;
  const map = (brand: string, inside: string): string =>
    `<bookmap class="- map/map bookmap/bookmap "><booktitle class="- topic/title bookmap/booktitle ">` +
    `<mainbooktitle class="- topic/ph bookmap/mainbooktitle ">${product} 手册</mainbooktitle></booktitle>` +
    `<keydef class="+ map/topicref mapgroup-d/keydef " keys="product"><topicmeta class="- map/topicmeta "><keywords class="- topic/keywords ">` +
    `<keyword class="- topic/keyword ">${brand}</keyword></keywords></topicmeta></keydef>${inside}</bookmap>`;
  const excluding = (platform: string): string => `<val><prop att="platform" val="${platform}" action="exclude"/></val>`;
  const title = `安装 ${product} ${ph('platform="pdf"', '印刷版')}${ph('platform="web"', '网页版')}`;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-mcp-publication-'));
    args = { root: dir, maps: ['guide.bookmap'] };
    put('guide.bookmap', map('云博', ref('a.dita') + ref('b.dita')));
    put('a.dita', topic('a', title, xref('b.dita') + xref('gone-pdf.dita', 'platform="pdf"') + xref('gone-web.dita', 'platform="web"')));
    put('b.dita', topic('b', `${product} 配置`));
    put('pdf.ditaval', excluding('web'));
    put('web.ditaval', excluding('pdf'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const titleIn = (found: Awaited<ReturnType<typeof checkProject>>, message: RegExp): string | undefined =>
    found.findings.items.find((f) => message.test(f.message))?.topicTitle;

  it('fills keys and applies the DITAVAL of the call, in every tool that crawls', async () => {
    const pdf = { ...args, ditaval: 'pdf.ditaval' };
    assert.strictEqual(titleIn(await checkProject(pdf, undefined, dir), /gone-pdf/), '安装 云博 印刷版');
    const overview = await projectDiagnostics(pdf, undefined, dir);
    assert.strictEqual(overview.analysis.findings?.examples.find((f) => f.file === 'a.dita')?.topicTitle, '安装 云博 印刷版');
    const used = await whereUsed({ ...pdf, file: 'b.dita' }, undefined, dir);
    assert.strictEqual(used.uses.items.find((u) => u.file === 'a.dita')?.topicTitle, '安装 云博 印刷版');
    assert.strictEqual(used.uses.items.find((u) => u.file === 'guide.bookmap')?.topicTitle, '云博 手册');
    const refs = await refsOf({ ...pdf, file: 'a.dita' }, undefined, dir);
    assert.strictEqual(refs.refs.items.find((r) => r.to === 'b.dita')?.topicTitle, '云博 配置');
    const renamed = await renamePreview({ ...pdf, renames: [{ from: 'b.dita', to: 'c.dita' }] }, undefined, dir);
    assert.strictEqual(renamed.edits.items.find((e) => e.file === 'a.dita')?.topicTitle, '安装 云博 印刷版');
  });

  it('gives one file the title of each publication asked about', async () => {
    put('other.bookmap', map('博创', ref('a.dita') + ref('b.dita')));
    const titleFor = async (maps: string, ditaval: string): Promise<string | undefined> =>
      (await whereUsed({ root: dir, maps: [maps], ditaval, file: 'b.dita' }, undefined, dir)).uses.items.find((u) => u.file === 'a.dita')?.topicTitle;
    assert.strictEqual(await titleFor('guide.bookmap', 'pdf.ditaval'), '安装 云博 印刷版');
    assert.strictEqual(await titleFor('other.bookmap', 'web.ditaval'), '安装 博创 网页版');
  });

  it('titles each finding by the run that reported it', async () => {
    put('other.bookmap', map('博创', ref('a.dita') + ref('b.dita')));
    put(
      'dita-check.json',
      JSON.stringify({ maps: [{ map: 'guide.bookmap', ditaval: 'pdf.ditaval' }, { map: 'other.bookmap', ditaval: 'web.ditaval' }] }),
    );
    const found = await checkProject({ root: dir }, loadConfig(join(dir, 'dita-check.json')), dir);
    assert.strictEqual(titleIn(found, /gone-pdf/), '安装 云博 印刷版');
    assert.strictEqual(titleIn(found, /gone-web/), '安装 博创 网页版');
  });

  it('falls back to the raw title for a file the crawl did not reach', async () => {
    // Nothing references the file the broken link is repaired to, so no publication has a title for it.
    put('a.dita', topic('a', title, xref('moved/target.dita')));
    put('target.dita', topic('t', `目标 ${product}`));
    const links = await linksPreview(args, undefined, dir);
    assert.strictEqual(links.fixes.items[0]?.topicTitle, '目标');
    assert.match(links.edits.items[0]?.topicTitle ?? '', /^安装 云博 /);
  });

  it('leaves the titles of unreferenced raw', async () => {
    put('orphan.dita', topic('o', `废弃 ${product}`));
    const found = await findUnreferenced({ ...args, include: '*.dita' }, undefined, dir);
    assert.deepStrictEqual(found.topicTitles, { 'orphan.dita': '废弃' });
  });
});
