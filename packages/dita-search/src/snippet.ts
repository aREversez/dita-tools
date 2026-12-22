// A window of a block's text around its first match, for a hit. Plain text: where the words matched is said by offsets
// into the snippet, and a client may mark them up.

import { tokenize, type Token } from './tokenize';

/** The window is about this many characters, before the ellipsis marks. */
export const SNIPPET_LENGTH = 160;
/** How much of the window comes before the first match, when there is that much text. */
const LEAD = 50;

export interface Span {
  start: number;
  end: number;
}

export interface Snippet {
  text: string;
  /** Offsets into `text`, in order, end excluded. */
  matches: Span[];
}

/**
 * `spans` are the matched words as offsets into `text`, in order. The window starts and ends at a word, white space is made
 * one space, and a cut end is marked with an ellipsis.
 */
export function snippetOf(text: string, spans: readonly Span[], tokens: readonly Token[] = tokenize(text)): Snippet {
  const first = spans[0] ?? { start: 0, end: 0 };
  let lo = 0;
  let hi = text.length;
  if (text.length > SNIPPET_LENGTH) {
    lo = Math.max(0, first.start - LEAD);
    hi = lo + SNIPPET_LENGTH;
    if (hi > text.length) {
      hi = text.length;
      lo = Math.max(0, hi - SNIPPET_LENGTH);
    }
    // Cut between words, never through one, and never so that the first match is out of the window.
    if (lo > 0) lo = Math.min(tokens.find((t) => t.start >= lo)?.start ?? lo, first.start);
    if (hi < text.length) {
      let end = hi;
      for (const t of tokens) if (t.end <= hi) end = t.end;
      hi = Math.max(end, first.end);
    }
  }

  // White space becomes one space; the offsets of the matches follow the text they are in.
  const lead = lo > 0 ? '\u2026' : '';
  let out = lead;
  const at = new Map<number, number>();
  let space = false;
  for (let k = lo; k < hi; k++) {
    if (/\s/.test(text[k])) {
      if (out.length > lead.length) space = true;
      continue;
    }
    if (space) {
      out += ' ';
      space = false;
    }
    at.set(k, out.length);
    out += text[k];
  }
  const matches: Span[] = [];
  for (const s of spans) {
    const start = at.get(s.start);
    const last = at.get(s.end - 1);
    if (start !== undefined && last !== undefined) matches.push({ start, end: last + 1 });
  }
  return { text: out + (hi < text.length ? '\u2026' : ''), matches };
}
