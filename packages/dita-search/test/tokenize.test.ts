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

    it('makes each Han character a token, so that a word is found whatever way a dictionary cuts the text around it', () => {
      assert.deepStrictEqual(terms(sentence), [...sentence]);
      // ICU cuts `工作区` as one word here and as `工作`, `区` there; as characters it is the same in both.
      assert.deepStrictEqual(terms('工作区访问权限'), [...'工作区访问权限']);
      assert.deepStrictEqual(terms('工作区权限').slice(0, 3), terms('工作区访问权限').slice(0, 3));
    });

    it('keeps what is not Han as the word it is, next to Han characters', () => {
      assert.deepStrictEqual(terms('支持 Windows 11 和 macOS'), ['支', '持', 'windows', '11', '和', 'macos']);
      assert.deepStrictEqual(terms('错误代码ERR_3107表示'), ['错', '误', '代', '码', 'err_3107', '表', '示']);
    });

    it('says which Han characters are of one word of the segmenter, and which tokens are Han', () => {
      const list = tokenize('自动同步 ok');
      assert.deepStrictEqual(list.map((t) => t.han), [true, true, true, true, false]);
      assert.strictEqual(list[0].word, list[1].word);
      assert.notStrictEqual(list[1].word, list[2].word);
      assert.notStrictEqual(list[3].word, list[4].word);
    });

    it('is the same in a text of other languages: no language is detected or given', () => {
      assert.deepStrictEqual(terms('Windows 11 和 macOS'), ['windows', '11', '和', 'macos']);
    });
  });

  describe('where a word is', () => {
    it('gives offsets into the text that was given, so that the word can be cut out of it', () => {
      const text = 'Save  As: 自动同步';
      for (const t of tokenize(text)) assert.strictEqual(text.slice(t.start, t.end).normalize('NFKC').toLowerCase(), t.term);
      assert.deepStrictEqual(tokenize(text).map((t) => [t.start, t.end]), [[0, 4], [6, 8], [10, 11], [11, 12], [12, 13], [13, 14]]);
    });

    it('covers the characters a normalized word came from, though they are not the same count', () => {
      const text = 'a ﬁle ＡＢＣ';
      const list = tokenize(text);
      assert.deepStrictEqual(list.map((t) => [t.term, text.slice(t.start, t.end)]), [['a', 'a'], ['file', 'ﬁle'], ['abc', 'ＡＢＣ']]);
    });

    it('counts in UTF-16 units, as a string index does, for a character outside the basic plane, which is one token', () => {
      const text = '𠀀字 word';
      const list = tokenize(text);
      assert.deepStrictEqual(list.map((t) => text.slice(t.start, t.end)), ['𠀀', '字', 'word']);
    });
  });
});
