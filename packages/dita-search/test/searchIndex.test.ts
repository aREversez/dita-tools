import * as assert from 'node:assert';
import { QueryError, SearchIndex } from '../src';
import { block } from './helpers';

const found = (index: SearchIndex, q: string, options = {}): string[] => index.query(q, options).hits.map((h) => `${h.file}:${h.line}`);

describe('the search index', () => {
  describe('what matches', () => {
    const index = SearchIndex.build([
      block('Select File, then Save As to keep the document.', { line: 1 }),
      block('As a rule, save often.', { line: 2 }),
      block('The save button is gone.', { line: 3 }),
      block('Synchronization needs a network, and synchronizing is automatic.', { line: 4 }),
      block('自动同步功能支持多设备。', { line: 5 }),
      block('自动 同步 is on.', { line: 6 }),
    ]);

    it('needs every bare word, in any order', () => {
      assert.deepStrictEqual(found(index, 'save as').sort(), ['a.dita:1', 'a.dita:2']);
      assert.deepStrictEqual(found(index, 'as save').sort(), ['a.dita:1', 'a.dita:2']);
      assert.deepStrictEqual(found(index, 'save gone'), ['a.dita:3']);
      assert.deepStrictEqual(found(index, 'save nowhere'), []);
    });

    it('needs the words of a quoted phrase next to each other, in order', () => {
      assert.deepStrictEqual(found(index, '"save as"'), ['a.dita:1']);
      assert.deepStrictEqual(found(index, '"as save"'), []);
      assert.deepStrictEqual(found(index, '"the save"'), ['a.dita:3']);
    });

    it('matches the start of a word with a star', () => {
      assert.deepStrictEqual(found(index, 'synchron*'), ['a.dita:4']);
      assert.deepStrictEqual(found(index, 'synchron'), []);
      assert.deepStrictEqual(found(index, '"save a"*').sort(), ['a.dita:1']);
    });

    it('finds a Chinese word, which SQLite\'s tokenizers could not, and the same words with or without a space', () => {
      assert.deepStrictEqual(found(index, '同步').sort(), ['a.dita:5', 'a.dita:6']);
      assert.deepStrictEqual(found(index, '自动同步').sort(), ['a.dita:5', 'a.dita:6']);
      assert.deepStrictEqual(found(index, '设备'), ['a.dita:5']);
    });

    describe('Chinese, searched by the character', () => {
      const zh = SearchIndex.build([
        block('如果同步持续失败，请先确认账户是否具有工作区访问权限。', { line: 1 }),
        block('失败后重新同步。', { line: 2 }),
        block('账户权限和剩余存储空间。', { line: 3 }),
      ]);
      const lines = (q: string): string[] => zh.query(q).hits.map((h) => `${h.line}`).sort();

      it('finds words that a dictionary cuts one way in the query and another in the text: 工作区权限 is in 工作区访问权限', () => {
        assert.deepStrictEqual(lines('工作区权限'), ['1']);
        assert.deepStrictEqual(lines('工作区'), ['1']);
        assert.deepStrictEqual(lines('权限'), ['1', '3']);
      });

      it('needs every word of a bare query, in any order and apart', () => {
        assert.deepStrictEqual(lines('同步失败'), ['1', '2']);
        assert.deepStrictEqual(lines('失败同步'), ['1', '2']);
        assert.deepStrictEqual(lines('同步 权限'), ['1']);
      });

      it('needs the characters of a quoted word next to each other, in order', () => {
        assert.deepStrictEqual(lines('"同步失败"'), []);
        assert.deepStrictEqual(lines('"同步持续失败"'), ['1']);
        assert.deepStrictEqual(lines('"工作区权限"'), []);
        assert.deepStrictEqual(lines('"工作区访问权限"'), ['1']);
      });

      it('ranks the block that has the words together above one that has them apart', () => {
        const ranked = SearchIndex.build([
          block('同步 and then 失败 far apart.', { line: 1 }),
          block('同步失败 together.', { line: 2 }),
        ]);
        assert.deepStrictEqual(ranked.query('同步失败').hits.map((h) => h.line), [2, 1]);
      });

      it('shows what matched as the characters in the snippet', () => {
        const [hit] = zh.query('工作区权限').hits;
        assert.deepStrictEqual(hit.matches.map((m) => hit.snippet.slice(m.start, m.end)), ['工作', '区', '权限']);
      });
    });

    it('ignores case, and a fullwidth word is found by the ASCII one', () => {
      const idx = SearchIndex.build([block('Model ＡＢＣ１２３ ready.')]);
      assert.strictEqual(idx.query('abc123').total, 1);
      assert.strictEqual(idx.query('MODEL').total, 1);
    });

    it('refuses a query with no word', () => {
      assert.throws(() => index.query('  "" '), QueryError);
    });
  });

  describe('the order of hits', () => {
    it('puts the title of the topic above a longer paragraph that says the word more often... when the title is the topic\'s', () => {
      const index = SearchIndex.build([
        block('mesh mesh', { file: 'a.dita', line: 2 }),
        block('mesh in the quality dialog', { file: 'b.dita', line: 1, element: 'title', topic: { title: 'mesh in the quality dialog' } }),
      ]);
      assert.deepStrictEqual(found(index, 'mesh'), ['b.dita:1', 'a.dita:2']);
    });

    it('puts a block that has the words together above one that has them apart', () => {
      const index = SearchIndex.build([
        block('as save', { file: 'a.dita' }),
        block('save as the new copy of it', { file: 'b.dita' }),
      ]);
      assert.deepStrictEqual(found(index, 'save as'), ['b.dita:1', 'a.dita:1']);
    });

    it('puts code below prose of the same text', () => {
      const index = SearchIndex.build([block('solve --mesh', { file: 'a.dita', kind: 'code', element: 'codeblock' }), block('solve --mesh', { file: 'b.dita' })]);
      assert.deepStrictEqual(found(index, 'solve'), ['b.dita:1', 'a.dita:1']);
    });

    it('breaks a tie by file and line, and is the same however the blocks came', () => {
      const blocks = [block('same words', { file: 'b.dita', line: 1 }), block('same words', { file: 'a.dita', line: 9 }), block('same words', { file: 'a.dita', line: 2 })];
      const expected = ['a.dita:2', 'a.dita:9', 'b.dita:1'];
      assert.deepStrictEqual(found(SearchIndex.build(blocks), 'same'), expected);
      assert.deepStrictEqual(found(SearchIndex.build([...blocks].reverse()), 'same'), expected);
      assert.deepStrictEqual(JSON.stringify(SearchIndex.build(blocks)), JSON.stringify(SearchIndex.build([...blocks].reverse())));
    });

    it('does not change a score with a filter', () => {
      const index = SearchIndex.build([block('alpha beta', { file: 'a/x.dita' }), block('alpha', { file: 'b/y.dita' })]);
      const all = index.query('alpha').hits.find((h) => h.file === 'b/y.dita');
      const some = index.query('alpha', { in: 'b/' }).hits[0];
      assert.strictEqual(some.score, all?.score);
    });
  });

  describe('maps, reuse and filters', () => {
    it('is one hit for a block two maps publish, and says both maps', () => {
      const index = SearchIndex.build([block('Same text', { map: 'b.ditamap' }), block('Same text', { map: 'a.ditamap' }), block('Same text', { file: 'other.dita', map: 'a.ditamap' })]);
      const { total, hits } = index.query('same');
      assert.strictEqual(total, 2);
      assert.deepStrictEqual(hits.map((h) => [h.file, h.maps]), [['a.dita', ['a.ditamap', 'b.ditamap']], ['other.dita', ['a.ditamap']]]);
      assert.deepStrictEqual(hits[0].breadcrumbs, []);
    });

    it('keeps one breadcrumb for each map and each place in a map that reaches the topic, in a stable order', () => {
      const index = SearchIndex.build([
        block('Same text', { map: 'b.ditamap', breadcrumbs: [['B Guide', 'Saving']] }),
        block('Same text', { map: 'a.ditamap', breadcrumbs: [['A Guide', 'Appendix', 'Saving'], ['A Guide', 'Managing', 'Saving']] }),
      ]);
      const [hit] = index.query('same').hits;
      assert.deepStrictEqual(hit.breadcrumbs, [
        { map: 'a.ditamap', path: ['A Guide', 'Appendix', 'Saving'] },
        { map: 'a.ditamap', path: ['A Guide', 'Managing', 'Saving'] },
        { map: 'b.ditamap', path: ['B Guide', 'Saving'] },
      ]);
      const again = SearchIndex.fromJSON(JSON.parse(JSON.stringify(index)));
      assert.deepStrictEqual(again.query('same').hits, index.query('same').hits);
    });

    it('keeps blocks whose text differs by map apart, and finds each by its own words', () => {
      const index = SearchIndex.build([block('About Acme Solver', { map: 'a.ditamap' }), block('About Bolt Solver', { map: 'b.ditamap' })]);
      assert.deepStrictEqual(index.query('acme').hits.map((h) => h.maps), [['a.ditamap']]);
      assert.deepStrictEqual(index.query('about', { map: 'b.ditamap' }).hits.map((h) => h.snippet), ['About Bolt Solver']);
    });

    it('names the key that matched, of the several in a block, and lists them all', () => {
      const text = 'Install V2026R1 in Program Files.';
      const keyed = [
        { key: 'parent', start: 19, end: 32, file: 'keys.ditamap', line: 85 },
        { key: 'version', start: 8, end: 15, file: 'keys.ditamap', line: 57 },
      ].sort((a, b) => a.start - b.start);
      // As `dita-text` hands it over: `reuse` is the definition of the block's first key.
      const index = SearchIndex.build([block(text, { keyed, reuse: { file: 'keys.ditamap', line: 57 } })]);
      const at = (q: string): number | undefined => index.query(q).hits[0].reuse?.line;
      assert.strictEqual(at('files'), 85);
      assert.strictEqual(at('V2026R1'), 57);
      assert.strictEqual(at('install'), 57, 'a word no key supplied leaves it at the first key');
      assert.strictEqual(at('install files'), 85);
      assert.deepStrictEqual(index.query('install').hits[0].keys, [
        { key: 'version', file: 'keys.ditamap', line: 57 },
        { key: 'parent', file: 'keys.ditamap', line: 85 },
      ]);
      const loaded = SearchIndex.fromJSON(JSON.parse(JSON.stringify(index)));
      assert.deepStrictEqual(loaded.query('files').hits, index.query('files').hits);
    });

    it('keeps the place of a conref, whichever key matched', () => {
      const keyed = [{ key: 'k', start: 0, end: 4, file: 'keys.ditamap', line: 2 }];
      const index = SearchIndex.build([block('Mesh here.', { keyed, reuse: { file: 'shared.dita', line: 6 } })]);
      assert.deepStrictEqual(index.query('mesh').hits[0].reuse, { file: 'shared.dita', line: 6 });
    });

    it('says where reused text is written, and null for text written in place', () => {
      const index = SearchIndex.build([block('Do not remove the mesh.', { file: 'a.dita', line: 8, reuse: { file: 'shared.dita', line: 6 } }), block('Do not remove the mesh.', { file: 'shared.dita', line: 6 })]);
      assert.deepStrictEqual(index.query('mesh').hits.map((h) => [h.file, h.reuse]), [['a.dita', { file: 'shared.dita', line: 6 }], ['shared.dita', null]]);
    });

    it('filters by path prefix, element, kind, language and map', () => {
      const index = SearchIndex.build([
        block('word', { file: 'topics/a.dita', line: 1, lang: 'en-US' }),
        block('word', { file: 'topics/b.dita', line: 1, element: 'title', lang: 'zh-CN' }),
        block('word', { file: 'other/c.dita', line: 1, kind: 'code', element: 'codeblock', lang: null, map: 'x.ditamap' }),
      ]);
      assert.deepStrictEqual(found(index, 'word', { in: 'topics/' }).sort(), ['topics/a.dita:1', 'topics/b.dita:1']);
      assert.deepStrictEqual(found(index, 'word', { in: './topics\\b' }), ['topics/b.dita:1']);
      assert.deepStrictEqual(found(index, 'word', { element: ['title', 'codeblock'] }).sort(), ['other/c.dita:1', 'topics/b.dita:1']);
      assert.deepStrictEqual(found(index, 'word', { kind: 'code' }), ['other/c.dita:1']);
      assert.deepStrictEqual(found(index, 'word', { lang: 'en' }), ['topics/a.dita:1']);
      assert.deepStrictEqual(found(index, 'word', { lang: 'ZH-cn' }), ['topics/b.dita:1']);
      assert.deepStrictEqual(found(index, 'word', { map: 'x.ditamap' }), ['other/c.dita:1']);
    });

    it('pages, and says how many matched in all', () => {
      const index = SearchIndex.build(Array.from({ length: 5 }, (_, i) => block('word', { line: i + 1 })));
      const page = index.query('word', { limit: 2, offset: 2 });
      assert.deepStrictEqual([page.total, page.hits.map((h) => h.line)], [5, [3, 4]]);
      assert.strictEqual(index.query('word').hits.length, 5);
      assert.strictEqual(index.query('word', { limit: 0 }).hits.length, 0);
    });
  });

  describe('snippets', () => {
    it('is the whole text of a short block, with the words that matched said by offsets into it', () => {
      const [hit] = SearchIndex.build([block('Select File, then Save As to keep it.')]).query('save as').hits;
      assert.strictEqual(hit.snippet, 'Select File, then Save As to keep it.');
      assert.deepStrictEqual(hit.matches.map((m) => hit.snippet.slice(m.start, m.end)), ['Save', 'As']);
    });

    it('is a window around the first match of a long block, cut between words and marked', () => {
      const words = Array.from({ length: 80 }, (_, i) => `word${i}`);
      words[40] = 'needle';
      const [hit] = SearchIndex.build([block(words.join(' '))]).query('needle').hits;
      assert.ok(hit.snippet.startsWith('\u2026') && hit.snippet.endsWith('\u2026'), hit.snippet);
      assert.ok(hit.snippet.length <= 160 + 2, String(hit.snippet.length));
      assert.deepStrictEqual(hit.matches.map((m) => hit.snippet.slice(m.start, m.end)), ['needle']);
      assert.ok(/^\u2026word\d+ /.test(hit.snippet) && / word\d+\u2026$/.test(hit.snippet), 'cut between words');
    });

    it('makes the line breaks of code one space, and the offsets follow', () => {
      const [hit] = SearchIndex.build([block('solve --mesh a.msh\n  --out result.dat', { kind: 'code', element: 'codeblock' })]).query('result.dat').hits;
      assert.strictEqual(hit.snippet, 'solve --mesh a.msh --out result.dat');
      assert.deepStrictEqual(hit.matches.map((m) => hit.snippet.slice(m.start, m.end)), ['result.dat']);
    });

    it('marks a Chinese word, and a fullwidth word as the text has it', () => {
      const [a] = SearchIndex.build([block('自动同步功能支持多设备。')]).query('同步').hits;
      assert.deepStrictEqual(a.matches.map((m) => a.snippet.slice(m.start, m.end)), ['同步']);
      const [b] = SearchIndex.build([block('Model ＡＢＣ１２３ ready.')]).query('abc123').hits;
      assert.deepStrictEqual(b.matches.map((m) => b.snippet.slice(m.start, m.end)), ['ＡＢＣ１２３']);
    });
  });

  describe('ranking of Chinese words', () => {
    it('counts a word where its characters are together, not the characters wherever they are', () => {
      // Both blocks have each word once. The second also has 状 and 定 again and again, in other words.
      const index = SearchIndex.build([
        block('锁定的对象，其状态不可更改。', { file: 'wanted.dita' }),
        block('锁定后查看状态：形状、状况、动态、固定、设定。', { file: 'other.dita' }),
      ]);
      assert.deepStrictEqual(index.query('锁定状态').hits.map((h) => h.file), ['wanted.dita', 'other.dita']);
    });
  });

  describe('saving', () => {
    it('is written as JSON and read back to an index that says the same, hit for hit', () => {
      const index = SearchIndex.build([block('Save As keeps it.', { line: 1 }), block('自动同步', { line: 2, map: 'b.ditamap' }), block('Save As keeps it.', { line: 1, map: 'c.ditamap' })]);
      const text = JSON.stringify(index);
      const again = SearchIndex.fromJSON(JSON.parse(text));
      assert.strictEqual(JSON.stringify(again), text);
      for (const q of ['save as', '"save as"', '同步', 'sav*']) assert.deepStrictEqual(again.query(q), index.query(q));
      assert.strictEqual(again.size, 2);
    });

    it('refuses what is not an index, another version, and a damaged document', () => {
      assert.throws(() => SearchIndex.fromJSON(null), /not a dita-search-index file/);
      assert.throws(() => SearchIndex.fromJSON({ format: 'other' }), /not a dita-search-index file/);
      assert.throws(() => SearchIndex.fromJSON({ format: 'dita-search-index', version: 1, docs: [] }), /version 1 .*build the index again/);
      assert.throws(() => SearchIndex.fromJSON({ format: 'dita-search-index', version: 3, built: { search: '1' }, docs: [] }), /build record/);
      assert.throws(() => SearchIndex.fromJSON({ format: 'dita-search-index', version: 3, docs: [{ file: 1 }] }), /document 0/);
      const ok = { file: 'a.dita', line: 1, element: 'p', kind: 'prose', lang: null, text: 'x', topic: 'T', section: [], maps: ['m.ditamap'], breadcrumbs: [], reuse: null };
      assert.throws(() => SearchIndex.fromJSON({ format: 'dita-search-index', version: 3, docs: [{ ...ok, breadcrumbs: [{ map: 'm.ditamap', path: [1] }] }] }), /document 0/);
    });

    it('is an empty index that finds nothing, when there are no blocks', () => {
      const index = SearchIndex.build([]);
      assert.deepStrictEqual(index.query('anything'), { total: 0, hits: [] });
    });
  });
});
