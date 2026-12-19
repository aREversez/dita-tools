import * as assert from 'node:assert';
import { terms, tokenize } from '../src/tokenize';

describe('the tokenizer', () => {
  describe('technical strings, as the search plan checked them', () => {
    it('keeps a file name, a version and an error code as one token', () => {
      assert.deepStrictEqual(terms('file_name.dita'), ['file_name.dita']);
      assert.deepStrictEqual(terms('v1.2.3'), ['v1.2.3']);
      assert.deepStrictEqual(terms('ERR_CODE_404'), ['err_code_404']);
    });

    it('splits at a hyphen and at a slash, and keeps the dot of an extension', () => {
      assert.deepStrictEqual(terms('DITA-OT'), ['dita', 'ot']);
      assert.deepStrictEqual(terms('maps/guide.ditamap'), ['maps', 'guide.ditamap']);
    });

    it('is the same for a query as for the text it is looked for in: a hyphenated word is the same run of terms', () => {
      const run = terms('DITA-OT');
      const inText = terms('Run the DITA-OT build, then publish.');
      const at = inText.indexOf(run[0]);
      assert.deepStrictEqual(inText.slice(at, at + run.length), run);
    });

    it('lower-cases, and drops punctuation and white space', () => {
      assert.deepStrictEqual(terms('Select File, then "Save As".'), ['select', 'file', 'then', 'save', 'as']);
      assert.deepStrictEqual(terms('Windows 11 or later.'), ['windows', '11', 'or', 'later']);
      assert.deepStrictEqual(terms(' \n\t ... -- '), []);
      assert.deepStrictEqual(terms(''), []);
    });
  });

  describe('normalization', () => {
    it('makes fullwidth letters and digits the ASCII ones, so a fullwidth word is found by the ASCII word', () => {
      assert.deepStrictEqual(terms('ＡＢＣ１２３'), ['abc123']);
      assert.deepStrictEqual(terms('ＡＢＣ１２３'), terms('abc123'));
    });

    it('makes a ligature its letters, and composes a letter with its accent', () => {
      assert.deepStrictEqual(terms('ﬁle'), ['file']);
      assert.deepStrictEqual(terms('cafe\u0301'), ['caf\u00e9']);
    });
  });

  describe('Chinese', () => {
    const sentence = '自动同步功能支持多设备';

    it('cuts a sentence into words, so that a two-character word is a token of its own', () => {
      const list = terms(sentence);
      assert.ok(list.includes('同步'), list.join(' | '));
      assert.ok(list.includes('设备'), list.join(' | '));
      assert.strictEqual(list.join(''), sentence, 'nothing is lost');
    });

    it('tokenizes a query word the way the sentence it is in was tokenized', () => {
      assert.deepStrictEqual(terms('自动同步'), ['自动', '同步']);
      assert.deepStrictEqual(terms('自动同步'), terms(sentence).slice(0, 2));
      assert.deepStrictEqual(terms('覆盖'), ['覆盖']);
    });

    it('is the same in a text of other languages: no language is detected or given', () => {
      assert.deepStrictEqual(terms('支持 Windows 11 和 macOS'), ['支持', 'windows', '11', '和', 'macos']);
    });
  });

  describe('where a word is', () => {
    it('gives offsets into the text that was given, so that the word can be cut out of it', () => {
      const text = 'Save  As: 自动同步';
      for (const t of tokenize(text)) assert.strictEqual(text.slice(t.start, t.end).normalize('NFKC').toLowerCase(), t.term);
      assert.deepStrictEqual(tokenize(text).map((t) => [t.start, t.end]), [[0, 4], [6, 8], [10, 12], [12, 14]]);
    });

    it('covers the characters a normalized word came from, though they are not the same count', () => {
      const text = 'a ﬁle ＡＢＣ';
      const list = tokenize(text);
      assert.deepStrictEqual(list.map((t) => [t.term, text.slice(t.start, t.end)]), [['a', 'a'], ['file', 'ﬁle'], ['abc', 'ＡＢＣ']]);
    });

    it('counts in UTF-16 units, as a string index does, for a character outside the basic plane', () => {
      const text = '𠀀字 word';
      const list = tokenize(text);
      assert.strictEqual(text.slice(list[list.length - 1].start, list[list.length - 1].end), 'word');
    });
  });
});
