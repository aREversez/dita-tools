// The query language, small on purpose (docs/search-plan.md, 6.3):
//
//   - Bare words: all of them must occur in the block (AND).
//   - "quoted words": adjacent, in this order. Both ASCII quotes and the curly quotes of a Chinese or word-processor
//     keyboard open and close a phrase.
//   - A trailing `*` on a word, or after the closing quote of a phrase: the last term is a prefix.
//   - A hyphen, slash or dot inside a bare word is part of the word; the tokenizer splits it as it splits the text, so
//     `DITA-OT` is the phrase `dita ot`, which is what the text was split into.
//
// No OR, no NOT, no fuzzy matching, no regular expressions: that is `grep`'s job.

import { terms } from './tokenize';

/** One thing the query asks for: a term, or terms next to each other in this order. */
export interface QueryItem {
  terms: string[];
  /** The last term is only the start of a word. */
  prefix: boolean;
}

export class QueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QueryError';
  }
}

const QUOTES = new Set(['"', '\u201c', '\u201d']);

/** The items of a query, in the order written. Throws `QueryError` when nothing in it is a word. */
export function parseQuery(query: string): QueryItem[] {
  const items: QueryItem[] = [];
  const add = (text: string, prefix: boolean): void => {
    const list = terms(text);
    if (list.length > 0) items.push({ terms: list, prefix });
  };

  let i = 0;
  while (i < query.length) {
    const c = query[i];
    if (/\s/.test(c)) {
      i++;
    } else if (QUOTES.has(c)) {
      let j = i + 1;
      while (j < query.length && !QUOTES.has(query[j])) j++;
      const text = query.slice(i + 1, j);
      i = j < query.length ? j + 1 : j;
      const prefix = query[i] === '*';
      while (query[i] === '*') i++;
      add(text, prefix);
    } else {
      let j = i;
      while (j < query.length && !/\s/.test(query[j])) j++;
      let word = query.slice(i, j);
      i = j;
      const prefix = word.endsWith('*');
      word = word.replace(/\*+$/, '');
      add(word, prefix);
    }
  }
  if (items.length === 0) throw new QueryError('the query has no words in it');
  return items;
}
