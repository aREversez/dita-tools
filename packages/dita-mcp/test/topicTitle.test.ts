import * as assert from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkProject } from '../src/check';
import { projectDiagnostics } from '../src/diagnostics';
import { linksPreview } from '../src/links';
import { refsOf } from '../src/refsOf';
import { renamePreview } from '../src/rename';
import { findUnreferenced } from '../src/unreferenced';
import { whereUsed } from '../src/whereUsed';

describe('topicTitle in tool results', () => {
  let dir: string;
  let args: { root: string; maps: string[] };
  const put = (name: string, text: string): void => writeFileSync(join(dir, name), text);
  const topic = (id: string, title: string, body = ''): string =>
    `<topic class="- topic/topic " id="${id}"><title class="- topic/title ">${title}</title><body class="- topic/body "><p class="- topic/p ">${body}</p></body></topic>`;
  const xref = (href: string): string => `<xref class="- topic/xref " href="${href}">x</xref>`;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-mcp-title-'));
    args = { root: dir, maps: ['guide.ditamap'] };
    const ref = (href: string): string => `<topicref class="- map/topicref " href="${href}"/>`;
    put('guide.ditamap', `<map class="- map/map "><title class="- topic/title ">手册</title>${ref('a.dita')}${ref('b.dita')}</map>`);
    put('a.dita', topic('a', '安装指南', xref('b.dita') + xref('gone.dita')));
    put('b.dita', topic('b', '配置说明'));
    put('orphan.dita', topic('o', '废弃页面'));
    put('plain.txt', 'x');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('check and the diagnostics examples carry the title of the finding', async () => {
    const found = await checkProject(args, undefined, dir);
    assert.strictEqual(found.findings.items.find((f) => f.file === 'a.dita')?.topicTitle, '安装指南');
    const overview = await projectDiagnostics(args, undefined, dir);
    assert.strictEqual(overview.analysis.findings?.examples.find((f) => f.file === 'a.dita')?.topicTitle, '安装指南');
  });

  it('where_used names the file that holds the reference, refs_of the file it points at', async () => {
    const used = await whereUsed({ ...args, file: 'b.dita' }, undefined, dir);
    assert.strictEqual(used.uses.items.find((u) => u.file === 'a.dita')?.topicTitle, '安装指南');
    assert.strictEqual(used.uses.items.find((u) => u.file === 'guide.ditamap')?.topicTitle, '手册');
    const refs = await refsOf({ ...args, file: 'a.dita' }, undefined, dir);
    assert.strictEqual(refs.refs.items.find((r) => r.to === 'b.dita')?.topicTitle, '配置说明');
    const missing = refs.refs.items.find((r) => r.to === 'gone.dita');
    assert.ok(missing && !('topicTitle' in missing));
  });

  it('unreferenced keeps its list of paths and gives titles beside it', async () => {
    const found = await findUnreferenced(args, undefined, dir);
    assert.deepStrictEqual(found.unreferenced.items, ['orphan.dita', 'plain.txt']);
    assert.deepStrictEqual(found.topicTitles, { 'orphan.dita': '废弃页面' });
    const none = await findUnreferenced({ ...args, include: '*.txt' }, undefined, dir);
    assert.ok(!('topicTitles' in none));
  });

  it('rename and links previews carry titles, and the plan digest does not depend on them', async () => {
    const renames = [{ from: 'b.dita', to: 'c.dita' }];
    const first = await renamePreview({ ...args, renames }, undefined, dir);
    assert.strictEqual(first.edits.items.find((e) => e.file === 'a.dita')?.topicTitle, '安装指南');
    put('a.dita', topic('a', '安装指南', xref('b.dita') + xref('elsewhere/b2.dita')));
    put('b2.dita', topic('b2', '目标页面'));
    const links = await linksPreview(args, undefined, dir);
    assert.strictEqual(links.fixes.items[0]?.topicTitle, '目标页面');
    assert.strictEqual(links.edits.items[0]?.topicTitle, '安装指南');
    const before = (await renamePreview({ ...args, renames }, undefined, dir)).planDigest;
    put('guide.ditamap', `<map class="- map/map "><title class="- topic/title ">手册</title><topicref class="- map/topicref " href="a.dita"/><topicref class="- map/topicref " href="b.dita"/></map>`);
    assert.strictEqual((await renamePreview({ ...args, renames }, undefined, dir)).planDigest, before);
  });

  it('a malformed file gets no title, and diagnostics still leaves unreferenced out', async () => {
    put('b.dita', '<topic id="b"><title>配置说明</title><body>');
    const found = await checkProject(args, undefined, dir);
    const bad = found.findings.items.find((f) => f.file === 'b.dita');
    assert.ok(bad && !('topicTitle' in bad));
    const overview = await projectDiagnostics(args, undefined, dir);
    assert.strictEqual(overview.inventory.unreferenced, undefined);
    assert.ok(overview.warnings?.some((w) => w.startsWith('inventory.unreferenced is left out')));
  });
});
