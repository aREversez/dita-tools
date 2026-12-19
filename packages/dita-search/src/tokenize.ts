// The one tokenizer of the package, used for the text of a block when the index is built and for the words of a query
// when it is asked. Both sides going through this function is what makes a match: whatever it does to the text, it does
// to the question.
//
//   1. Normalize with NFKC and lower-case. Fullwidth letters and digits become ASCII (`ＡＢＣ１２３` is `abc123`), a
//      ligature becomes its letters. Lower-casing is not locale-sensitive.
//   2. Split with `Intl.Segmenter` (granularity `word`), keep the word-like segments. ICU cuts Chinese into dictionary
//      words, which is what a two-character word (`同步`, `设备`) needs: SQLite's own tokenizers cannot find those.
//      The locale given to the segmenter is `und`, so the host's language does not change the tokens; `zh`, `en` and
//      `und` gave the same words when this was checked.
//   3. Nothing else: no stop words, no stemming.
//
// What it does to technical strings, as it comes out of ICU (the tests hold these): `file_name.dita`, `v1.2.3` and
// `ERR_CODE_404` stay one token; `DITA-OT` is `dita`, `ot`; `maps/guide.ditamap` is `maps`, `guide.ditamap`.
//
// Known limits: `C++` and `C#` are the token `c`; a Chinese name that ICU's dictionary cuts unexpectedly (a product
// name) is found by its parts, as a phrase, not as a whole; Japanese and Korean go through the same segmenter and are
// not tested.

/** One token: the term as it is indexed, and where the word is in the text that was given (UTF-16 offsets, end excluded). */
export interface Token {
  term: string;
  start: number;
  end: number;
}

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
  for (const { segment, index, isWordLike } of words.segment(normalized)) {
    if (isWordLike !== true) continue;
    tokens.push({ term: segment, start: from[index], end: to[index + segment.length - 1] });
  }
  return tokens;
}

/** Just the terms of `tokenize(text)`. */
export const terms = (text: string): string[] => tokenize(text).map((t) => t.term);
