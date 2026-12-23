import * as assert from 'node:assert';
import { chunksOf, serializeChunks, CHUNKS_FORMAT, CHUNKS_VERSION, DEFAULT_MAX_CHARS, type Chunk, type ChunkBlock } from '../src/chunks';

/** A block with what a test does not care about filled in. */
const b = (text: string, over: Partial<ChunkBlock> = {}): ChunkBlock => ({
  file: 'a.dita',
  line: 1,
  element: 'p',
  kind: 'prose',
  lang: 'en',
  text,
  topic: { id: 't', title: 'Topic' },
  section: [],
  map: 'guide.ditamap',
  ...over,
});
const head = (over: Partial<ChunkBlock> = {}): ChunkBlock[] => [b('Topic', { element: 'title', line: 1, ...over }), b('What it is.', { element: 'shortdesc', line: 2, ...over })];
const sec = (title: string, ...texts: string[]): ChunkBlock[] => [
  b(title, { element: 'title', section: [title] }),
  ...texts.map((t, i) => b(t, { section: [title], line: 10 + i })),
];
const texts = (chunks: Chunk[]): string[] => chunks.map((c) => c.text);

describe('chunksOf', () => {
  describe('where a chunk begins and ends', () => {
    it('makes the title and the short description of a topic one chunk of kind topic', () => {
      const [first, ...rest] = chunksOf([...head(), ...sec('Setup', 'Run it.')]);
      assert.deepStrictEqual([first.kind, first.text], ['topic', 'Topic\nWhat it is.']);
      assert.strictEqual(rest.length, 1);
    });

    it('makes a title alone a topic chunk when there is no short description', () => {
      const [first] = chunksOf([b('Topic', { element: 'title' }), ...sec('Setup', 'Run it.')]);
      assert.deepStrictEqual([first.kind, first.text], ['topic', 'Topic']);
    });

    it('makes each section one chunk, with the title of the section first, and says which section it is', () => {
      const chunks = chunksOf([...head(), ...sec('Setup', 'Run it.', 'Wait.'), ...sec('Options', 'Pick one.')]);
      assert.deepStrictEqual(texts(chunks), ['Topic\nWhat it is.', 'Setup\nRun it.\nWait.', 'Options\nPick one.']);
      assert.deepStrictEqual(chunks.map((c) => c.section), [[], ['Setup'], ['Options']]);
      assert.deepStrictEqual(chunks.map((c) => c.kind), ['topic', 'section', 'section']);
    });

    it('makes the body of a topic with no section one chunk, apart from the title and the short description', () => {
      const chunks = chunksOf([...head(), b('One.', { line: 3 }), b('Two.', { line: 4 })]);
      assert.deepStrictEqual(texts(chunks), ['Topic\nWhat it is.', 'One.\nTwo.']);
      assert.deepStrictEqual(chunks.map((c) => c.kind), ['topic', 'section']);
    });

    it('starts a new chunk where the topic changes, and the title of a nested topic opens its own topic chunk', () => {
      const nested = { topic: { id: 'n', title: 'Nested' }, section: ['Topic'] };
      const chunks = chunksOf([...head(), b('Body.'), b('Nested', { element: 'title', ...nested }), b('Nested body.', nested)]);
      assert.deepStrictEqual(texts(chunks), ['Topic\nWhat it is.', 'Body.', 'Nested', 'Nested body.']);
      assert.deepStrictEqual(chunks.map((c) => c.kind), ['topic', 'section', 'topic', 'section']);
    });

    it('starts a new chunk at each of two sibling nested topics, which share the same section path', () => {
      const one = { topic: { id: 'n1', title: 'First nested' }, section: ['Topic'] };
      const two = { topic: { id: 'n2', title: 'Second nested' }, section: ['Topic'] };
      const chunks = chunksOf([b('First nested', { element: 'title', ...one }), b('One body.', one), b('Second nested', { element: 'title', ...two }), b('Two body.', two)]);
      assert.deepStrictEqual(texts(chunks), ['First nested', 'One body.', 'Second nested', 'Two body.']);
      assert.deepStrictEqual(chunks.map((c) => c.topic.id), ['n1', 'n1', 'n2', 'n2']);
    });

    it('makes two chunks of two sibling sections that have the same title, which a section path alone cannot tell apart', () => {
      const chunks = chunksOf([...head(), ...sec('Advanced diagnostics', 'Collect the log.'), ...sec('Advanced diagnostics', 'Check the clock.')]);
      assert.deepStrictEqual(texts(chunks).slice(1), ['Advanced diagnostics\nCollect the log.', 'Advanced diagnostics\nCheck the clock.']);
      assert.strictEqual(new Set(chunks.map((c) => c.id)).size, 3);
      assert.strictEqual(chunks[2].prev, chunks[1].id);
    });

    it('does not split a section at a table whose title is the section title, or at the title of a section that follows another', () => {
      const table = [b('Settings', { element: 'title', section: ['Settings'], group: { kind: 'table', line: 20 }, line: 20 }), b('A', { element: 'entry', section: ['Settings'], group: { kind: 'table', line: 20 }, line: 20 })];
      assert.deepStrictEqual(texts(chunksOf([...head(), ...sec('Settings', 'Intro.'), ...table])).slice(1), ['Settings\nIntro.\nSettings\nA']);
      assert.deepStrictEqual(texts(chunksOf([...head(), ...sec('One', 'a.'), ...sec('Two', 'b.')])).slice(1), ['One\na.', 'Two\nb.']);
    });

    it('does not mix the blocks of two files or two maps', () => {
      const chunks = chunksOf([b('A.', { file: 'a.dita' }), b('B.', { file: 'b.dita' }), b('A.', { file: 'a.dita', map: 'other.ditamap' })]);
      assert.deepStrictEqual(chunks.map((c) => [c.file, c.text, c.maps]), [['a.dita', 'A.', ['guide.ditamap', 'other.ditamap']], ['b.dita', 'B.', ['guide.ditamap']]]);
    });

    it('takes the first language the blocks name, the line of the first block and the line of the last', () => {
      const [c] = chunksOf([b('One.', { line: 7, lang: null }), b('Two.', { line: 9, lang: 'zh-CN' }), b('Three.', { line: 12, lang: 'en' })]);
      assert.deepStrictEqual([c.lang, c.line, c.endLine], ['zh-CN', 7, 12]);
    });
  });

  describe('the size limit', () => {
    const para = (n: number): ChunkBlock[] => Array.from({ length: n }, (_, i) => b(`Paragraph ${String(i).padStart(2, '0')} has some words.`, { line: i + 1 }));

    it('splits a long section at block boundaries, and every block is in exactly one chunk, in order', () => {
      const blocks = para(8);
      const chunks = chunksOf(blocks, { maxChars: 100 });
      assert.ok(chunks.length > 1);
      assert.deepStrictEqual(chunks.flatMap((c) => c.text.split('\n')), blocks.map((x) => x.text));
      for (const c of chunks) assert.ok(Array.from(c.text).length <= 100, c.text);
    });

    it('fills a chunk as far as the limit allows, and counts the line feed between two blocks', () => {
      const two = [b('a'.repeat(10)), b('b'.repeat(10))];
      assert.strictEqual(chunksOf(two, { maxChars: 21 }).length, 1);
      assert.strictEqual(chunksOf(two, { maxChars: 20 }).length, 2);
    });

    it('counts characters, not UTF-16 units: four emoji are four characters', () => {
      const [c] = chunksOf([b('😀😀😀😀')], { maxChars: 4 });
      assert.strictEqual(c.kind, 'section');
    });

    it('counts Chinese characters one each', () => {
      assert.strictEqual(chunksOf([b('一二三四五'), b('六七八九十')], { maxChars: 11 }).length, 1);
      assert.strictEqual(chunksOf([b('一二三四五'), b('六七八九十')], { maxChars: 10 }).length, 2);
    });

    it('never splits a block longer than the limit: it is its own chunk, and says so', () => {
      const long = 'w '.repeat(60).trim();
      const chunks = chunksOf([b('Short.'), b(long), b('Short again.')], { maxChars: 50 });
      assert.deepStrictEqual(texts(chunks), ['Short.', long, 'Short again.']);
      assert.deepStrictEqual(chunks.map((c) => c.kind), ['section', 'block', 'section']);
    });

    it('never splits a table, whatever the limit, and a table longer than the limit is its own chunk of kind group', () => {
      const table = ['Name', 'Value', 'Threads', '64'].map((t, i) => b(t, { element: 'entry', group: { kind: 'table', line: 20 }, line: 21 + i }));
      const blocks = [b('Before the table.'), ...table, b('After the table.')];
      for (let max = 1; max <= 80; max++) {
        const chunks = chunksOf(blocks, { maxChars: max });
        const holding = chunks.filter((c) => c.text.includes('Name'));
        assert.strictEqual(holding.length, 1, `max ${max}`);
        assert.ok(holding[0].text.includes('Name\nValue\nThreads\n64'), `max ${max}: ${JSON.stringify(holding[0].text)}`);
      }
      const alone = chunksOf(blocks, { maxChars: 10 });
      assert.deepStrictEqual(alone.map((c) => [c.kind, c.text]), [['block', 'Before the table.'], ['group', 'Name\nValue\nThreads\n64'], ['block', 'After the table.']]);
    });

    it('splits a group longer than the limit between its rows, keeps the title with the first, and never cuts a row', () => {
      const cell = (t: string, line: number, item?: number): ChunkBlock => b(t, { element: 'entry', group: { kind: 'table', line: 20, ...(item === undefined ? {} : { item }) }, line });
      const table = [cell('Title', 20), cell('aaaa', 21, 1), cell('bbbb', 21, 1), cell('cccc', 22, 2), cell('dddddddddddddddd', 23, 3)];
      assert.deepStrictEqual(
        chunksOf(table, { maxChars: 15 }).map((c) => [c.kind, c.text]),
        [['section', 'Title\naaaa\nbbbb'], ['section', 'cccc'], ['group', 'dddddddddddddddd']],
      );
    });

    it('treats two tables one after the other as two groups', () => {
      const cell = (t: string, line: number): ChunkBlock => b(t, { element: 'entry', group: { kind: 'table', line }, line: line + 1 });
      const chunks = chunksOf([cell('aaaaaaaa', 5), cell('bbbbbbbb', 5), cell('cccccccc', 30), cell('dddddddd', 30)], { maxChars: 20 });
      assert.deepStrictEqual(texts(chunks), ['aaaaaaaa\nbbbbbbbb', 'cccccccc\ndddddddd']);
    });

    it('never splits a code block, keeps its line breaks, and marks one longer than the limit as code', () => {
      const code = b('npm install\nnpm test\nnpm run build', { element: 'codeblock', kind: 'code' });
      const [c] = chunksOf([code], { maxChars: 10 });
      assert.deepStrictEqual([c.kind, c.text], ['code', 'npm install\nnpm test\nnpm run build']);
    });

    it('uses 1,200 characters unless told otherwise, and refuses a limit that is not a whole number of 1 or more', () => {
      assert.strictEqual(DEFAULT_MAX_CHARS, 1200);
      assert.strictEqual(chunksOf([b('x'.repeat(1200))])[0].kind, 'section');
      assert.strictEqual(chunksOf([b('x'.repeat(1201))])[0].kind, 'block');
      for (const bad of [0, -1, 1.5, Number.NaN]) assert.throws(() => chunksOf([b('x')], { maxChars: bad }), RangeError, String(bad));
    });
  });

  describe('ids', () => {
    const blocks = [...head(), ...sec('Setup', 'Run it.')];

    it('does not change when the lines above shift, and does when the text does', () => {
      const shifted = blocks.map((x) => ({ ...x, line: x.line + 100 }));
      assert.deepStrictEqual(chunksOf(shifted).map((c) => c.id), chunksOf(blocks).map((c) => c.id));
      const edited = blocks.map((x) => (x.text === 'Run it.' ? { ...x, text: 'Run it twice.' } : x));
      const [topic, setup] = chunksOf(blocks).map((c) => c.id);
      const [topic2, setup2] = chunksOf(edited).map((c) => c.id);
      assert.strictEqual(topic2, topic, 'the chunk whose text did not change keeps its id');
      assert.notStrictEqual(setup2, setup, 'the chunk whose text changed has another');
    });

    it('depends on the file and on the section, so the same words in another place are another chunk', () => {
      const here = chunksOf([b('Same words.')])[0];
      assert.notStrictEqual(chunksOf([b('Same words.', { file: 'other.dita' })])[0].id, here.id);
      assert.notStrictEqual(chunksOf([b('Same words.', { section: ['Setup'] })])[0].id, here.id);
    });

    it('is not the hash of the text alone: textHash is, and it is the same for the same words anywhere', () => {
      const x = chunksOf([b('Same words.')])[0];
      const y = chunksOf([b('Same words.', { file: 'other.dita', section: ['Setup'] })])[0];
      assert.strictEqual(x.textHash, y.textHash);
      assert.notStrictEqual(x.id, y.id);
      assert.notStrictEqual(chunksOf([b('Other words.')])[0].textHash, x.textHash);
    });

    it('has a prefix, no other character than hex after it, and is the same on every run', () => {
      for (const c of chunksOf(blocks)) {
        assert.match(c.id, /^c-[0-9a-f]{16}$/);
        assert.match(c.textHash, /^[0-9a-f]{16}$/);
      }
      assert.deepStrictEqual(chunksOf(blocks), chunksOf(blocks));
    });

    it('stays unique when one section holds the same text in two chunks', () => {
      const same = [b('x'.repeat(30), { line: 1 }), b('x'.repeat(30), { line: 2 })];
      const chunks = chunksOf(same, { maxChars: 40 });
      assert.strictEqual(chunks.length, 2);
      assert.strictEqual(new Set(chunks.map((c) => c.id)).size, 2);
      assert.strictEqual(chunks[0].textHash, chunks[1].textHash);
    });
  });

  describe('prev and next', () => {
    it('make one chain per topic: the first chunk has no prev, the last has no next, and a nested topic is its own chain', () => {
      const nested = { topic: { id: 'n', title: 'Nested' }, section: ['Topic'] };
      const chunks = chunksOf([...head(), ...sec('Setup', 'Run it.'), ...sec('Options', 'Pick one.'), b('Nested', { element: 'title', ...nested }), b('Nested body.', nested)]);
      assert.strictEqual(chunks.length, 5);
      const [t, s1, s2, n1, n2] = chunks;
      assert.deepStrictEqual([t.prev, t.next, s1.prev, s1.next, s2.prev, s2.next], [undefined, s1.id, t.id, s2.id, s1.id, undefined]);
      assert.deepStrictEqual([n1.prev, n1.next, n2.prev, n2.next], [undefined, n2.id, n1.id, undefined]);
    });

    it('do not run from the end of one file into the next', () => {
      const [a, c] = chunksOf([b('A.', { file: 'a.dita' }), b('C.', { file: 'c.dita' })]);
      assert.deepStrictEqual([a.next, c.prev], [undefined, undefined]);
    });

    it('are left out, not written as null, when there is none', () => {
      const [c] = chunksOf([b('Alone.')]);
      assert.ok(!('prev' in c) && !('next' in c));
    });
  });

  describe('a topic that two maps publish', () => {
    const a = [...head({ map: 'a.ditamap' }), ...sec('Setup', 'Run it.').map((x) => ({ ...x, map: 'a.ditamap' }))];
    const bMap = (text: string): ChunkBlock[] => [...head({ map: 'b.ditamap' }), ...sec('Setup', text).map((x) => ({ ...x, map: 'b.ditamap' }))];

    it('is one chunk where the two read the same text, with both maps, in order', () => {
      const chunks = chunksOf([...a, ...bMap('Run it.')]);
      assert.strictEqual(chunks.length, 2);
      assert.deepStrictEqual(chunks.map((c) => c.maps), [['a.ditamap', 'b.ditamap'], ['a.ditamap', 'b.ditamap']]);
    });

    it('is two chunks where a DITAVAL made the text differ, each with its own map', () => {
      const chunks = chunksOf([...a, ...bMap('Run it with care.')]);
      assert.deepStrictEqual(chunks.map((c) => [c.text.split('\n').pop(), c.maps]), [
        ['What it is.', ['a.ditamap', 'b.ditamap']],
        ['Run it.', ['a.ditamap']],
        ['Run it with care.', ['b.ditamap']],
      ]);
    });

    it('keeps the neighbours of the first map for a chunk the maps share', () => {
      const chunks = chunksOf([...a, ...bMap('Run it with care.')]);
      assert.strictEqual(chunks[0].next, chunks[1].id);
    });
  });

  describe('the feed', () => {
    it('is the format record, then one chunk a line, with the fields in the documented order and a closing line feed', () => {
      const lines = serializeChunks(chunksOf([...head(), ...sec('Setup', 'Run it.')])).split('\n');
      assert.strictEqual(lines.pop(), '');
      assert.deepStrictEqual(JSON.parse(lines[0]), { format: CHUNKS_FORMAT, version: CHUNKS_VERSION });
      assert.deepStrictEqual(Object.keys(JSON.parse(lines[1])), ['id', 'textHash', 'file', 'line', 'endLine', 'topic', 'section', 'kind', 'text', 'maps', 'lang', 'next']);
      assert.deepStrictEqual(Object.keys(JSON.parse(lines[2])), ['id', 'textHash', 'file', 'line', 'endLine', 'topic', 'section', 'kind', 'text', 'maps', 'lang', 'prev']);
      assert.strictEqual(lines.length, 3);
    });

    it('is the same bytes for the same blocks, and a format record alone for no blocks', () => {
      const blocks = [...head(), ...sec('Setup', 'Run it.'), b('Zhong 文', { file: 'b.dita' })];
      assert.strictEqual(serializeChunks(chunksOf(blocks)), serializeChunks(chunksOf(blocks)));
      assert.strictEqual(serializeChunks([]), '{"format":"dita-chunks","version":1}\n');
    });

    it('writes Chinese as it is, not as escapes', () => {
      assert.ok(serializeChunks(chunksOf([b('自动同步')])).includes('自动同步'));
    });
  });
});
