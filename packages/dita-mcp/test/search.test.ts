import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { search, SearchIndexes, signatureOf, type SearchArgs } from '../src/search';
import { fixture, projectConfig, projectDir } from './fixtures';

const MAP = (...refs: string[]): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<map class="- map/map " xml:lang="en"><title class="- topic/title ">Guide</title>\n${refs.map((r) => `<topicref class="- map/topicref " href="${r}"/>`).join('\n')}\n</map>\n`;
const TOPIC = (id: string, title: string, body: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<topic class="- topic/topic " id="${id}" xml:lang="en"><title class="- topic/title ">${title}</title><body class="- topic/body ">${body}</body></topic>\n`;
const P = (text: string, attrs = ''): string => `<p class="- topic/p "${attrs}>${text}</p>`;

const made: string[] = [];
function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'dita-mcp-search-'));
  made.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

const ask = (dir: string, indexes: SearchIndexes, args: Partial<SearchArgs> & { query: string }) =>
  search({ root: dir, maps: ['guide.ditamap'], ...args }, undefined, dir, indexes);
const files = (r: Awaited<ReturnType<typeof ask>>): string[] => r.hits.items.map((h) => h.file);

describe('the search tool', () => {
  it('finds the text of the project as a reader meets it, with file, line, topic and snippet', async () => {
    const result = await search({ query: 'menu' }, projectConfig(), projectDir, new SearchIndexes());
    assert.deepStrictEqual(result.maps, ['guide.ditamap']);
    assert.deepStrictEqual(
      result.hits.items.map((h) => [h.file, h.line, h.element, h.topic, h.snippet]),
      [['usage.dita', 5, 'p', 'Usage', 'Open a project and choose a task from the menu.']],
    );
    assert.strictEqual(result.rebuilt, true);
    assert.ok(result.blocks > 0);
    assert.strictEqual(result.warnings, undefined);
  });

  it('keeps the index: a second call does not build it again, and says when it was built', async () => {
    const indexes = new SearchIndexes();
    const first = await search({ query: 'menu' }, projectConfig(), projectDir, indexes);
    const second = await search({ query: 'introduction' }, projectConfig(), projectDir, indexes);
    assert.deepStrictEqual([first.rebuilt, second.rebuilt], [true, false]);
    assert.strictEqual(second.builtAt, first.builtAt);
    assert.match(first.builtAt, /^\d{4}-\d\d-\d\dT/);
  });

  it('builds it again when a file has changed, and the next call sees the new text and not the old', async () => {
    const dir = project({ 'guide.ditamap': MAP('a.dita'), 'a.dita': TOPIC('a', 'Alpha', P('Original wording.')) });
    const indexes = new SearchIndexes();
    assert.deepStrictEqual(files(await ask(dir, indexes, { query: 'original' })), ['a.dita']);
    writeFileSync(join(dir, 'a.dita'), TOPIC('a', 'Alpha', P('Replacement wording, a little longer.')));
    const after = await ask(dir, indexes, { query: 'replacement' });
    assert.strictEqual(after.rebuilt, true);
    assert.deepStrictEqual(files(after), ['a.dita']);
    assert.strictEqual((await ask(dir, indexes, { query: 'original' })).hits.total, 0);
    assert.strictEqual((await ask(dir, indexes, { query: 'replacement' })).rebuilt, false, 'and then it is kept again');
  });

  it('sees a change that keeps the size of a file, by its modification time', async () => {
    const dir = project({ 'guide.ditamap': MAP('a.dita'), 'a.dita': TOPIC('a', 'Alpha', P('Wording one.')) });
    const indexes = new SearchIndexes();
    await ask(dir, indexes, { query: 'one' });
    writeFileSync(join(dir, 'a.dita'), TOPIC('a', 'Alpha', P('Wording two.')));
    const later = new Date(Date.now() + 5000);
    utimesSync(join(dir, 'a.dita'), later, later);
    assert.deepStrictEqual(files(await ask(dir, indexes, { query: 'two' })), ['a.dita']);
  });

  it('sees a topic that is added to a map, and a change of a map', async () => {
    const dir = project({ 'guide.ditamap': MAP('a.dita'), 'a.dita': TOPIC('a', 'Alpha', P('First.')), 'b.dita': TOPIC('b', 'Beta', P('Second topic.')) });
    const indexes = new SearchIndexes();
    assert.strictEqual((await ask(dir, indexes, { query: 'second' })).hits.total, 0);
    writeFileSync(join(dir, 'guide.ditamap'), MAP('a.dita', 'b.dita'));
    assert.deepStrictEqual(files(await ask(dir, indexes, { query: 'second' })), ['b.dita']);
  });

  it('shows a change of a shared snippet in the topics that reuse it, which did not change themselves', async () => {
    const dir = project({
      'guide.ditamap': MAP('shared.dita', 'a.dita', 'b.dita'),
      'shared.dita': TOPIC('shared', 'Shared', P('Back up your files first.', ' id="warn"')),
      'a.dita': TOPIC('a', 'Alpha', `<p class="- topic/p " conref="shared.dita#shared/warn"/>`),
      'b.dita': TOPIC('b', 'Beta', `<p class="- topic/p " conref="shared.dita#shared/warn"/>`),
    });
    const indexes = new SearchIndexes();
    const before = await ask(dir, indexes, { query: 'back up' });
    assert.deepStrictEqual(files(before).sort(), ['a.dita', 'b.dita', 'shared.dita']);
    assert.ok(before.hits.items.filter((h) => h.file !== 'shared.dita').every((h) => h.reuse?.file === 'shared.dita'), 'the reused text says where it is written');

    writeFileSync(join(dir, 'shared.dita'), TOPIC('shared', 'Shared', P('Save a copy of your files first.', ' id="warn"')));
    assert.strictEqual((await ask(dir, indexes, { query: 'back up' })).hits.total, 0);
    assert.deepStrictEqual(files(await ask(dir, indexes, { query: 'save a copy' })).sort(), ['a.dita', 'b.dita', 'shared.dita']);
  });

  it('keeps one index for each DITAVAL, and applies it', async () => {
    const dir = project({
      'guide.ditamap': MAP('a.dita'),
      'a.dita': TOPIC('a', 'Alpha', P('Public notes.') + P('Admin secret notes.', ' audience="admin"')),
      'admin.ditaval': '<val><prop att="audience" val="admin" action="exclude"/></val>',
    });
    const indexes = new SearchIndexes();
    assert.strictEqual((await ask(dir, indexes, { query: 'secret' })).hits.total, 1);
    const filtered = await ask(dir, indexes, { query: 'secret', ditaval: 'admin.ditaval' });
    assert.strictEqual(filtered.hits.total, 0);
    assert.strictEqual((await ask(dir, indexes, { query: 'secret' })).rebuilt, false, 'the index without the DITAVAL was kept');
  });

  it('does not take text from outside the root', async () => {
    const repo = fixture('outside-root', 'repo');
    const result = await search({ root: repo, maps: ['docs/guide.ditamap'], query: 'secret' }, undefined, repo, new SearchIndexes());
    assert.strictEqual(result.hits.total, 0);
  });

  it('says which topics it could not read, and answers from the rest', async () => {
    const dir = project({ 'guide.ditamap': MAP('a.dita', 'b.dita'), 'a.dita': TOPIC('a', 'Alpha', P('Readable text.')), 'b.dita': '<topic id="b"><title>Broken' });
    const result = await ask(dir, new SearchIndexes(), { query: 'readable' });
    assert.deepStrictEqual(files(result), ['a.dita']);
    assert.strictEqual(result.notRead?.length, 1);
    assert.match(result.notRead?.[0] ?? '', /b\.dita/);
    assert.match(result.warnings?.[0] ?? '', /^1 topic could not be read, so their text is not searched$/);
  });

  it('filters by folder, kind and language, and pages', async () => {
    const dir = project({
      'guide.ditamap': MAP('docs/a.dita', 'other/b.dita'),
      'docs/a.dita': TOPIC('a', 'Alpha', P('Install first.') + '<codeblock class="+ topic/pre pr-d/codeblock ">install --now</codeblock>'),
      'other/b.dita': TOPIC('b', 'Beta', P('Install second.') + P('Install third.')),
    });
    const indexes = new SearchIndexes();
    assert.strictEqual((await ask(dir, indexes, { query: 'install' })).hits.total, 4);
    assert.deepStrictEqual(files(await ask(dir, indexes, { query: 'install', in: 'docs/', kind: 'code' })), ['docs/a.dita']);
    assert.strictEqual((await ask(dir, indexes, { query: 'install', lang: 'de' })).hits.total, 0);
    const page = (await ask(dir, indexes, { query: 'install', kind: 'prose', offset: 1, limit: 2 })).hits;
    assert.deepStrictEqual([page.total, page.items.length, page.offset, page.hasMore, page.nextOffset], [3, 2, 1, false, undefined]);
    const first = (await ask(dir, indexes, { query: 'install', kind: 'prose', limit: 2 })).hits;
    assert.deepStrictEqual([first.items.length, first.hasMore, first.nextOffset], [2, true, 2]);
  });

  it('refuses a query with no word in it, as a failure of the call', async () => {
    await assert.rejects(search({ query: '*' }, projectConfig(), projectDir, new SearchIndexes()), /no words/);
  });

  it('does not keep an index that failed to build', async () => {
    const dir = project({ 'guide.ditamap': MAP('a.dita'), 'a.dita': TOPIC('a', 'Alpha', P('Text.')) });
    const indexes = new SearchIndexes();
    await assert.rejects(ask(dir, indexes, { query: 'text', maps: ['missing.ditamap'] }));
    assert.deepStrictEqual(files(await ask(dir, indexes, { query: 'text' })), ['a.dita']);
  });
});

describe('the signature of a project', () => {
  it('is the same for the same files, and differs when a topic, a map or a DITAVAL changes, and not for a file that is neither', () => {
    const dir = project({ 'guide.ditamap': MAP('a.dita'), 'a.dita': TOPIC('a', 'Alpha', P('x')), 'x.ditaval': '<val/>', 'notes.txt': 'one' });
    const base = signatureOf(dir);
    assert.ok(base !== undefined);
    assert.strictEqual(signatureOf(dir), base);
    writeFileSync(join(dir, 'notes.txt'), 'something much longer');
    assert.strictEqual(signatureOf(dir), base, 'a text file is not watched');
    let last: string | undefined = base;
    for (const file of ['a.dita', 'guide.ditamap', 'x.ditaval']) {
      writeFileSync(join(dir, file), `<!-- changed -->${file}`);
      const now = signatureOf(dir);
      assert.notStrictEqual(now, last, `${file} changes it`);
      last = now;
    }
  });
});
