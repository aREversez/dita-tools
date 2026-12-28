import * as assert from 'node:assert';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildFeed, formatFeed } from '../src/feed';
import { resolveScope } from '../src/scope';
import { MAP_HEAD, TOPIC_HEAD, map, project, scopeOf, topic } from './helpers';

const t = (body: string, id = 't'): string => `${TOPIC_HEAD}<topic id="${id}"><title>${id}</title><body>${body}</body></topic>\n`;
const texts = (feed: { records: { file: string; element: string; text: string }[] }): string[] => feed.records.map((r) => `${r.file} ${r.element}: ${r.text}`);

describe('the feed of a project', () => {
  it('is every topic the map reaches, in the order of their paths, with paths relative to the root and written with "/"', async () => {
    const dir = project({ 'guide.ditamap': map('topics/b.dita', 'topics/a.dita'), 'topics/a.dita': topic('a', 'Alpha'), 'topics/b.dita': topic('b', 'Beta') });
    const feed = await buildFeed(scopeOf(dir));
    assert.deepStrictEqual(texts(feed), ['topics/a.dita title: a', 'topics/a.dita p: Alpha', 'topics/b.dita title: b', 'topics/b.dita p: Beta']);
    assert.strictEqual(feed.topics, 2);
    assert.deepStrictEqual([feed.skipped, feed.unresolved], [[], []]);
  });

  it('keeps the order of the paths when several maps are read, not the order of the maps', async () => {
    const dir = project({ 'one.ditamap': map('z.dita'), 'two.ditamap': map('a.dita'), 'z.dita': topic('z', 'Zed'), 'a.dita': topic('a', 'Aye') });
    const scope = resolveScope({ root: dir, maps: [join(dir, 'one.ditamap'), join(dir, 'two.ditamap')] }, undefined, dir);
    const feed = await buildFeed(scope);
    assert.deepStrictEqual(texts(feed), ['a.dita title: a', 'a.dita p: Aye', 'z.dita title: z', 'z.dita p: Zed']);
  });

  it('reports reused text once, where it is written, and nothing for the element that reuses it', async () => {
    const dir = project({
      'guide.ditamap': map('a.dita', 'shared.dita'),
      'shared.dita': t('<p id="warn">Do not remove the mesh.</p>', 'shared'),
      'a.dita': t('<p>Before.</p><p conref="shared.dita#shared/warn"/><p>After.</p>', 'a'),
    });
    const feed = await buildFeed(scopeOf(dir));
    const warnings = feed.records.filter((r) => r.text === 'Do not remove the mesh.');
    assert.deepStrictEqual(warnings.map((r) => [r.file, r.id]), [['shared.dita', 'warn']]);
    assert.deepStrictEqual(feed.records.filter((r) => r.file === 'a.dita').map((r) => r.text), ['a', 'Before.', 'After.']);
  });

  it('leaves out code-like inline elements when asked, and keeps them by default', async () => {
    const dir = project({
      'guide.ditamap': map('a.dita'),
      'a.dita': t('<p>Run <codeph>master</codeph> and <option>legacy</option> click <uicontrol>OK</uicontrol>.</p>', 'a'),
    });
    const keep = await buildFeed(scopeOf(dir));
    assert.ok(keep.records.some((r) => r.text === 'Run master and legacy click OK.'));
    const omit = await buildFeed(scopeOf(dir), { inlineCode: 'omit' });
    assert.ok(omit.records.some((r) => r.text === 'Run \uFFFC and \uFFFC click OK.'));
  });

  it('fills in the keys of the map and names them', async () => {
    const dir = project({
      'guide.ditamap': `${MAP_HEAD}<map><title>G</title><keydef keys="product"><topicmeta><keywords><keyword>Acme Solver</keyword></keywords></topicmeta></keydef><topicref href="a.dita"/></map>\n`,
      'a.dita': t('<p>Open <ph keyref="product"/>.</p>', 'a'),
    });
    const feed = await buildFeed(scopeOf(dir));
    const p = feed.records.find((r) => r.element === 'p');
    assert.deepStrictEqual([p?.text, p?.keys], ['Open Acme Solver.', ['product']]);
  });

  it('reads a topic in the keys of each map that publishes it, and reports a block that comes out the same only once', async () => {
    const keymap = (name: string): string =>
      `${MAP_HEAD}<map><title>G</title><keydef keys="product"><topicmeta><keywords><keyword>${name}</keyword></keywords></topicmeta></keydef><topicref href="a.dita"/></map>\n`;
    const dir = project({ 'one.ditamap': keymap('Acme'), 'two.ditamap': keymap('Bolt'), 'a.dita': t('<p>Open <ph keyref="product"/>.</p><p>Same.</p>', 'a') });
    const feed = await buildFeed(resolveScope({ root: dir, maps: [join(dir, 'one.ditamap'), join(dir, 'two.ditamap')] }, undefined, dir));
    assert.deepStrictEqual(feed.records.filter((r) => r.element === 'p').map((r) => r.text), ['Open Acme.', 'Same.', 'Open Bolt.']);
    assert.deepStrictEqual(feed.records.filter((r) => r.copy === true).map((r) => r.text), ['Open Bolt.']);
    assert.ok(feed.records.filter((r) => r.text !== 'Open Bolt.').every((r) => !('copy' in r)));
    assert.strictEqual(feed.topics, 1);
  });

  it('takes the text of a key from a definition the DITAVAL keeps', async () => {
    const keydef = (name: string, word: string, product: string): string =>
      `<keydef keys="${name}" product="${product}"><topicmeta><keywords><keyword>${word}</keyword></keywords></topicmeta></keydef>`;
    const dir = project({
      'guide.ditamap': `${MAP_HEAD}<map><title>G</title>${keydef('product', 'Xeno', 'x')}${keydef('product', 'Yarn', 'y')}${keydef('only', 'Xtra', 'x')}<topicref href="a.dita"/></map>\n`,
      'a.dita': t('<p>Open <ph keyref="product"/>.</p>\n<p product="x">Excluded <ph keyref="only"/><ph conref="gone.dita#g/h"/>.</p>\n<p>Kept <ph keyref="only"/>.</p>', 'a'),
      'y.ditaval': '<val><prop att="product" val="x" action="exclude"/></val>\n',
    });
    const scope = resolveScope({ root: dir, maps: [join(dir, 'guide.ditamap')], ditaval: join(dir, 'y.ditaval') }, undefined, dir);
    const feed = await buildFeed(scope);
    assert.deepStrictEqual(feed.records.filter((r) => r.element === 'p').map((r) => r.text), ['Open Yarn.', 'Kept .']);
    // The kept paragraph lacks a word and says so; what is inside the excluded one is not missing text.
    assert.deepStrictEqual(feed.unresolved, ['a.dita:5: keyref "only" filled in nothing (undefinedKey)']);
  });

  it('leaves out what the DITAVAL of the run excludes, and the topics it keeps out of the map', async () => {
    const dir = project({
      'guide.ditamap': `${MAP_HEAD}<map><title>G</title><topicref href="a.dita"/><topicref href="admin.dita" audience="admin"/></map>\n`,
      'a.dita': t('<p>Everyone.</p><p audience="admin">Admins.</p><ul><li audience="admin">Admin item</li><li>Item</li></ul>', 'a'),
      'admin.dita': t('<p>Admin topic.</p>', 'admin'),
      'admin.ditaval': '<val><prop att="audience" val="admin" action="exclude"/></val>\n',
    });
    const scope = resolveScope({ root: dir, maps: [join(dir, 'guide.ditamap')], ditaval: join(dir, 'admin.ditaval') }, undefined, dir);
    assert.deepStrictEqual(texts(await buildFeed(scope)), ['a.dita title: a', 'a.dita p: Everyone.', 'a.dita li: Item']);
    const all = await buildFeed(scopeOf(dir));
    assert.ok(all.records.some((r) => r.text === 'Admins.') && all.records.some((r) => r.text === 'Admin topic.'));
  });

  it('takes the language of the map for topics that give none, and the run\'s for a map that gives none', async () => {
    const dir = project({
      'zh.ditamap': `${MAP_HEAD}<map xml:lang="zh-CN"><title>G</title><topicref href="a.dita"/></map>\n`,
      'none.ditamap': map('b.dita'),
      'a.dita': topic('a'),
      'b.dita': topic('b'),
    });
    const both = resolveScope({ root: dir, maps: [join(dir, 'zh.ditamap'), join(dir, 'none.ditamap')] }, undefined, dir);
    const feed = await buildFeed(both, { lang: 'en-US' });
    assert.deepStrictEqual([...new Set(feed.records.filter((r) => r.file === 'a.dita').map((r) => r.lang))], ['zh-CN']);
    assert.deepStrictEqual([...new Set(feed.records.filter((r) => r.file === 'b.dita').map((r) => r.lang))], ['en-US']);
    assert.strictEqual((await buildFeed(scopeOf(dir, 'none.ditamap'))).records[0].lang, null);
  });

  it('lists a reference that filled in nothing, and still reports the text around it', async () => {
    const dir = project({ 'guide.ditamap': map('a.dita'), 'a.dita': t('<p>See <ph keyref="nokey"/>here.</p><p conref="gone.dita#x/y"/>', 'a') });
    const feed = await buildFeed(scopeOf(dir));
    assert.deepStrictEqual(feed.unresolved, ['a.dita:3: conref "gone.dita#x/y" filled in nothing (notFound)', 'a.dita:3: keyref "nokey" filled in nothing (undefinedKey)']);
    assert.ok(feed.records.some((r) => r.text === 'See here.'));
  });

  it('says which topic it could not read, and goes on with the rest', async () => {
    const dir = project({ 'guide.ditamap': map('bad.dita', 'good.dita'), 'bad.dita': '<topic id="x"><title>Oops</topic>', 'good.dita': topic('good') });
    const feed = await buildFeed(scopeOf(dir));
    assert.strictEqual(feed.skipped.length, 1);
    assert.match(feed.skipped[0], /^bad\.dita: /);
    assert.ok(feed.records.some((r) => r.file === 'good.dita'));
  });

  it('does not read a topic that is not UTF-8: its text would be replacement characters, and the feed would look complete', async () => {
    const dir = project({ 'guide.ditamap': map('legacy.dita', 'wide.dita', 'good.dita'), 'good.dita': topic('good', 'Fine') });
    // 测试标题 in GBK, and a UTF-16 topic with its byte order mark.
    writeFileSync(join(dir, 'legacy.dita'), Buffer.concat([Buffer.from('<topic id="l"><title>'), Buffer.from([0xb2, 0xe2, 0xca, 0xd4]), Buffer.from('</title></topic>\n')]));
    writeFileSync(join(dir, 'wide.dita'), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('<topic id="w"><title>wide</title></topic>\n', 'utf16le')]));
    const feed = await buildFeed(scopeOf(dir));
    assert.deepStrictEqual(feed.skipped.map((s) => s.split(':')[0]), ['legacy.dita', 'wide.dita']);
    assert.match(feed.skipped[0], /is not valid UTF-8/);
    assert.ok(feed.records.every((r) => !r.text.includes('\uFFFD')), 'no record holds a replacement character');
    assert.deepStrictEqual([...new Set(feed.records.map((r) => r.file))], ['good.dita']);
    assert.strictEqual(feed.topics, 1);
  });

  it('reads a topic that holds U+FFFD written as UTF-8', async () => {
    const dir = project({ 'guide.ditamap': map('a.dita'), 'a.dita': topic('a', 'a \uFFFD b') });
    const feed = await buildFeed(scopeOf(dir));
    assert.deepStrictEqual(feed.skipped, []);
    assert.ok(feed.records.some((r) => r.text === 'a \uFFFD b'));
  });

  it('does not report a topic the map names and the project does not have; that is for dita-check', async () => {
    const dir = project({ 'guide.ditamap': map('gone.dita', 'a.dita'), 'a.dita': topic('a') });
    const feed = await buildFeed(scopeOf(dir));
    assert.deepStrictEqual(feed.skipped, []);
    assert.deepStrictEqual([...new Set(feed.records.map((r) => r.file))], ['a.dita']);
  });

  it('does not read a topic outside the root, and does not report its text', async () => {
    const dir = project({ 'repo/guide.ditamap': map('a.dita', '../outside.dita'), 'repo/a.dita': topic('a'), 'outside.dita': topic('outside', 'Secret') });
    const feed = await buildFeed(resolveScope({ root: join(dir, 'repo'), maps: [join(dir, 'repo', 'guide.ditamap')] }, undefined, dir));
    assert.ok(!feed.records.some((r) => /Secret|outside/.test(r.text)));
  });

  it('writes one JSON object per line, with a line feed after the last, and nothing for no records', () => {
    const line = { file: 'a.dita', line: 3, element: 'p', lang: null, text: 'Hi "there" ' };
    assert.strictEqual(formatFeed([line, { ...line, line: 4 }]), `${JSON.stringify(line)}\n${JSON.stringify({ ...line, line: 4 })}\n`);
    assert.strictEqual(formatFeed([]), '');
    assert.strictEqual(formatFeed([line]).split('\n').length, 2);
  });

  describe('when no root is named and there is no repository', () => {
    const layout = (): Record<string, string> => ({ 'maps/book.ditamap': map('../topics/a.dita'), 'topics/a.dita': topic('a', 'Hello') });
    const guessed = (dir: string): ReturnType<typeof resolveScope> => resolveScope({ maps: [join(dir, 'maps/book.ditamap')] }, undefined, dir);

    it('says that the root is a guess and that the topics outside it are not in the feed, instead of a feed that looks complete', async () => {
      const feed = await buildFeed(guessed(project(layout())));
      assert.deepStrictEqual(feed.records, []);
      assert.strictEqual(feed.notes.length, 1);
      assert.match(feed.notes[0], /no repository was found/);
      assert.match(feed.notes[0], /\.\.\/topics\/a\.dita/);
      assert.match(feed.notes[0], /--root/);
    });

    it('has no note when the root is named, when it is a repository, or when nothing lies outside the folder of the map', async () => {
      const dir = project(layout());
      const named = await buildFeed(resolveScope({ root: dir, maps: [join(dir, 'maps/book.ditamap')] }, undefined, dir));
      assert.deepStrictEqual([named.notes, named.records.length], [[], 2]);
      const repo = await buildFeed(guessed(project({ ...layout(), '.git/HEAD': 'ref: refs/heads/main\n' })));
      assert.deepStrictEqual(repo.notes, []);
      const inside = await buildFeed(guessed(project({ 'maps/book.ditamap': map('a.dita'), 'maps/a.dita': topic('a') })));
      assert.deepStrictEqual(inside.notes, []);
    });
  });
});
