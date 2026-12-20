// The one tokenizer of the package, used for the text of a block when the index is built and for the words of a query
// when it is asked. Both sides going through this function is what makes a match: whatever it does to the text, it does
// to the question.
//
//   1. Normalize with NFKC and lower-case. Fullwidth letters and digits become ASCII (`ＡＢＣ１２３` is `abc123`), a
//      ligature becomes its letters. Lower-casing is not locale-sensitive.
//   2. Split with `Intl.Segmenter` (granularity `word`), keep the word-like segments. The locale given to the
//      segmenter is `und`, so the host's language does not change the tokens.
//   3. A Han character is a token of its own: `同步` is `同`, `步`. ICU cuts Chinese into dictionary words, but it cuts
//      by context: `工作区` is one word in one sentence and `工作`, `区` in the next (the query `工作区权限` did not find
//      `工作区访问权限`), so a word as ICU cuts it could not be relied on to be the same word in the text and in the
//      query. A character is the same everywhere. A word of a query is then characters next to each other, which is a
//      substring search: see `parseQuery` for how a query word of several Han words is read.
//   4. Nothing else: no stop words, no stemming.
//
// What it does to technical strings, as it comes out of ICU (the tests hold these): `file_name.dita`, `v1.2.3` and
// `ERR_CODE_404` stay one token; `DITA-OT` is `dita`, `ot`; `maps/guide.ditamap` is `maps`, `guide.ditamap`.
//
// Known limits: `C++` and `C#` are the token `c`; Chinese is searched by the characters, so `区` finds every block
// with that character, and the weight of a character in a ranking is not that of a word; kana and Hangul go through
// the segmenter as they are, and Japanese and Korean are not tested.

/** One token: the term as it is indexed, and where the word is in the text that was given (UTF-16 offsets, end excluded). */
export interface Token {
  term: string;
  start: number;
  end: number;
  /** The word of the segmenter this token is from, counted in the text: the tokens of one Han word share it. */
  word: number;
  /** A Han character. */
  han: boolean;
}

const HAN = /^\p{Script=Han}$/u;

const graphemes = new Intl.Segmenter('und', { granularity: 'grapheme' });
const words = new Intl.Segmenter('und', { granularity: 'word' });

/**
 * The tokens of `text`, in order. `start` and `end` are offsets into `text` itself, not into the normalized form, so a
 * match can be shown in the text a reader knows; a word that normalization made longer or shorter (`ﬁle`) still covers
 * the characters it came from.
 */
export function tokenize(text: string): Token[] {
  // Normalize one grapheme cluster at a time, so that each character of the normalized text knows where it came from.
  // A base letter and its combining accent are one cluster, so they are composed together, as normalizing the whole
  // text would do.
  let normalized = '';
  const from: number[] = [];
  const to: number[] = [];
  for (const { segment, index } of graphemes.segment(text)) {
    const form = segment.normalize('NFKC').toLowerCase();
    for (let i = 0; i < form.length; i++) {
      from.push(index);
      to.push(index + segment.length);
    }
    normalized += form;
  }

  const tokens: Token[] = [];
  let word = 0;
  for (const { segment, index, isWordLike } of words.segment(normalized)) {
    if (isWordLike !== true) continue;
    word++;
    // A run that is not Han stays one token; each Han character is one.
    let run = '';
    let runAt = 0;
    const flush = (): void => {
      if (run !== '') tokens.push({ term: run, start: from[index + runAt], end: to[index + runAt + run.length - 1], word, han: false });
      run = '';
    };
    let at = 0;
    for (const char of segment) {
      if (HAN.test(char)) {
        flush();
        tokens.push({ term: char, start: from[index + at], end: to[index + at + char.length - 1], word, han: true });
      } else {
        if (run === '') runAt = at;
        run += char;
      }
      at += char.length;
    }
    flush();
  }
  return tokens;
}

/** Just the terms of `tokenize(text)`. */
export const terms = (text: string): string[] => tokenize(text).map((t) => t.term);
