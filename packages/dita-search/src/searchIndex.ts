// The index over the blocks of a project: build, query, save and load. Pure: nothing here reads a file or a DITA topic.
//
// One document per block (docs/plans/search-plan.md, 5.1), so every hit is tied to a line. Blocks that two maps publish
// identically (the same file, line and text) are one document that lists its maps.
//
// The saved form is the documents, not the terms: the terms are made again when the file is loaded, with the tokenizer of
// the program that loads it, so a file saved under one version of ICU is still searched with the words of the version
// that asks.

import { RANKING } from './ranking';
import { parseQuery, type QueryItem } from './query';
import { snippetOf, type Span } from './snippet';
import { tokenize } from './tokenize';

/** What the index needs of a block of text; a `SearchBlock` of `dita-text` is one. */
export interface IndexBlock {
  /** Relative to the root, written with "/". */
  file: string;
  /** Where the block appears. */
  line: number;
  element: string;
  kind: 'prose' | 'code';
  lang: string | null;
  text: string;
  topic: { id?: string; title: string };
  section: string[];
  /** Where the text is written, when that is not where it appears. */
  reuse?: { file: string; line: number };
  /** Where the words of each key are in `text`, and where the key is defined. */
  keyed?: readonly KeyedSpan[];
  /** How many of the first entries of `section` are titles of outer topics; none when absent. */
  outerTopics?: number;
  /** The navigation paths of `map` that reach the topic: titles from the map down to the topic, outermost first. */
  breadcrumbs?: readonly (readonly string[])[];
  map: string;
}

/** One place a topic is published: the root map and the navigation titles from it down to the topic. */
export interface Breadcrumb {
  map: string;
  /** Titles outermost first: the map's own title when it has one, then the topichead or topicref labels, the topic's last. */
  path: string[];
}

/** The words a key supplied: offsets into the text, end excluded, and the place of the key's definition. */
export interface KeyedSpan {
  key: string;
  start: number;
  end: number;
  file: string;
  line: number;
}

interface Doc {
  file: string;
  line: number;
  element: string;
  kind: 'prose' | 'code';
  lang: string | null;
  text: string;
  topic: string;
  section: string[];
  maps: string[];
  breadcrumbs: Breadcrumb[];
  /** Only on a document in a nested topic. */
  outerTopics?: number;
  reuse: { file: string; line: number } | null;
  /** Only on a document with text a key supplied; an index saved before has none. */
  keyed?: KeyedSpan[];
}

export const INDEX_FORMAT = 'dita-search-index';
/** Goes up when the saved form changes, or what is extracted into it does (`test/indexContent.test.ts` holds that). */
export const INDEX_VERSION = 3;

/** What built an index: the versions of `dita-search`, `dita-text` and `@dita-viewer/core`, and the time (ISO 8601). */
export interface IndexBuild {
  search: string;
  text: string;
  core: string;
  at: string;
}

export interface IndexFile {
  format: typeof INDEX_FORMAT;
  version: typeof INDEX_VERSION;
  /** Absent from an index made with `SearchIndex.build` and no build record. */
  built?: IndexBuild;
  docs: Doc[];
}

export interface QueryOptions {
  /** Only blocks in files whose path starts with this (a folder or a part of a name, relative to the root). */
  in?: string;
  /** Only blocks of these elements, by the tag as written. */
  element?: string | string[];
  kind?: 'prose' | 'code';
  /** `en` matches `en` and `en-US`; `en-US` matches `en-US`; the case does not matter. */
  lang?: string;
  /** Only blocks that this root map reaches. */
  map?: string;
  /** Default 20. */
  limit?: number;
  /** Default 0. */
  offset?: number;
}

export interface Hit {
  file: string;
  line: number;
  element: string;
  kind: 'prose' | 'code';
  score: number;
  /** The title of the topic the block is in. */
  topic: string;
  section: string[];
  /** A window of the text around the first match. */
  snippet: string;
  /** Where the words that matched are in `snippet`, as offsets, end excluded. */
  matches: Span[];
  maps: string[];
  /** How many of the first entries of `section` are titles of topics around `topic`. */
  outerTopics: number;
  /** Every place the topic is published that reaches this topic. A topic in two maps has one for each map; one referenced more than once has one for each place. */
  breadcrumbs: Breadcrumb[];
  /**
   * Where the text is written, when that is not where it appears. For text keys supplied: the definition of the key of
   * the first matched word a key supplied, else of the first key in the block.
   */
  reuse: { file: string; line: number } | null;
  /** Every key that supplied text of the block, once each, in the order of the text, with where it is defined. */
  keys: { key: string; file: string; line: number }[];
}

export interface QueryResult {
  /** How many blocks matched, not only the ones in `hits`. */
  total: number;
  hits: Hit[];
}

const DEFAULT_LIMIT = 20;
const slashes = (path: string): string => path.replace(/\\/g, '/').replace(/^\.\//, '');
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const comparePath = (a: readonly string[], b: readonly string[]): number => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const order = compare(a[i], b[i]);
    if (order !== 0) return order;
  }
  return a.length - b.length;
};

const compareBreadcrumb = (a: Breadcrumb, b: Breadcrumb): number => compare(a.map, b.map) || comparePath(a.path, b.path);

const sameBreadcrumb = (a: Breadcrumb, b: Breadcrumb): boolean => a.map === b.map && comparePath(a.path, b.path) === 0;

/** Adds the paths a block has in its map to the list, once each. */
function addBreadcrumbs(into: Breadcrumb[], map: string, paths: readonly (readonly string[])[]): void {
  for (const path of paths) {
    if (path.length === 0) continue;
    const crumb: Breadcrumb = { map, path: [...path] };
    if (!into.some((have) => sameBreadcrumb(have, crumb))) into.push(crumb);
  }
}

/**
 * Where to send the reader of a hit. A conref says where the sentence is written and stays. A `reuse` that is the
 * definition of one of the block's keys is there for the keys, and then the key that matched says more than the first.
 */
function reuseOf(doc: Doc, spans: readonly Span[]): Doc['reuse'] {
  const keyed = doc.keyed ?? [];
  const reuse = doc.reuse;
  if (reuse === null || !keyed.some((k) => k.file === reuse.file && k.line === reuse.line)) return reuse;
  for (const span of spans) {
    const k = keyed.find((k) => span.start < k.end && k.start < span.end);
    if (k !== undefined) return { file: k.file, line: k.line };
  }
  return reuse;
}

function keysOf(doc: Doc): Hit['keys'] {
  const seen = new Map<string, Hit['keys'][number]>();
  for (const { key, file, line } of doc.keyed ?? []) if (!seen.has(key)) seen.set(key, { key, file, line });
  return [...seen.values()];
}

export class SearchIndex {
  /** The terms of each document, in order. Made again whenever an index is built or loaded. */
  private readonly terms: string[][];
  private readonly postings = new Map<string, { doc: number; positions: number[] }[]>();
  private readonly average: number;
  private vocabulary?: string[];

  private constructor(
    private readonly docs: Doc[],
    /** What built the index, when it was said. */
    readonly built?: IndexBuild,
  ) {
    this.terms = docs.map((d) => tokenize(d.text).map((t) => t.term));
    let total = 0;
    this.terms.forEach((list, doc) => {
      total += list.length;
      const seen = new Map<string, number[]>();
      list.forEach((term, position) => {
        const at = seen.get(term);
        if (at === undefined) seen.set(term, [position]);
        else at.push(position);
      });
      for (const [term, positions] of seen) {
        const list2 = this.postings.get(term);
        if (list2 === undefined) this.postings.set(term, [{ doc, positions }]);
        else list2.push({ doc, positions });
      }
    });
    this.average = docs.length === 0 ? 0 : total / docs.length;
  }

  /** How many documents are in the index. */
  get size(): number {
    return this.docs.length;
  }

  static build(blocks: readonly IndexBlock[], built?: IndexBuild): SearchIndex {
    const folded = new Map<string, Doc>();
    for (const b of blocks) {
      const key = `${b.file}\u0000${b.line}\u0000${b.text}`;
      const at = folded.get(key);
      if (at !== undefined) {
        if (!at.maps.includes(b.map)) at.maps.push(b.map);
        addBreadcrumbs(at.breadcrumbs, b.map, b.breadcrumbs ?? []);
        continue;
      }
      const breadcrumbs: Breadcrumb[] = [];
      addBreadcrumbs(breadcrumbs, b.map, b.breadcrumbs ?? []);
      folded.set(key, {
        file: b.file,
        line: b.line,
        element: b.element,
        kind: b.kind,
        lang: b.lang,
        text: b.text,
        topic: b.topic.title,
        section: [...b.section],
        maps: [b.map],
        breadcrumbs,
        ...(b.outerTopics ? { outerTopics: b.outerTopics } : {}),
        reuse: b.reuse === undefined ? null : { file: b.reuse.file, line: b.reuse.line },
        ...(b.keyed === undefined ? {} : { keyed: b.keyed.map((k) => ({ ...k })) }),
      });
    }
    // The same blocks give the same index, whatever order they came in.
    const docs = [...folded.values()].sort((a, b) => compare(a.file, b.file) || a.line - b.line || compare(a.text, b.text));
    for (const d of docs) {
      d.maps.sort(compare);
      d.breadcrumbs.sort(compareBreadcrumb);
    }
    return new SearchIndex(docs, built);
  }

  toJSON(): IndexFile {
    return { format: INDEX_FORMAT, version: INDEX_VERSION, ...(this.built === undefined ? {} : { built: this.built }), docs: this.docs };
  }

  /** The index a file written by `toJSON` holds. Throws when `value` is not one. */
  static fromJSON(value: unknown): SearchIndex {
    const file = value as Partial<IndexFile> | null;
    if (file === null || typeof file !== 'object' || file.format !== INDEX_FORMAT) throw new Error(`not a ${INDEX_FORMAT} file`);
    if (file.version !== INDEX_VERSION) throw new Error(`${INDEX_FORMAT} version ${String(file.version)} is not one this program reads (${INDEX_VERSION}): build the index again`);
    if (!Array.isArray(file.docs)) throw new Error(`${INDEX_FORMAT}: no documents`);
    const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');
    const at = (v: unknown): boolean => v === null || (typeof v === 'object' && typeof (v as { file?: unknown }).file === 'string' && typeof (v as { line?: unknown }).line === 'number');
    const span = (v: unknown): boolean => {
      const k = v as Partial<KeyedSpan> | null;
      return typeof k === 'object' && k !== null && typeof k.key === 'string' && typeof k.file === 'string' && typeof k.line === 'number' && typeof k.start === 'number' && typeof k.end === 'number';
    };
    const breadcrumb = (v: unknown): boolean => {
      const b = v as Partial<Breadcrumb> | null;
      return typeof b === 'object' && b !== null && typeof b.map === 'string' && strings(b.path);
    };
    const built = file.built as Partial<IndexBuild> | undefined;
    if (built !== undefined && !(typeof built === 'object' && built !== null && strings([built.search, built.text, built.core, built.at]))) {
      throw new Error(`${INDEX_FORMAT}: the build record is not one`);
    }
    file.docs.forEach((d: Doc, i: number) => {
      const ok =
        typeof d === 'object' && d !== null && typeof d.file === 'string' && typeof d.line === 'number' && typeof d.element === 'string' &&
        (d.kind === 'prose' || d.kind === 'code') && (d.lang === null || typeof d.lang === 'string') && typeof d.text === 'string' &&
        typeof d.topic === 'string' && strings(d.section) && strings(d.maps) && Array.isArray(d.breadcrumbs) && d.breadcrumbs.every(breadcrumb) && at(d.reuse) &&
        (d.outerTopics === undefined || typeof d.outerTopics === 'number') &&
        (d.keyed === undefined || (Array.isArray(d.keyed) && d.keyed.every(span)));
      if (!ok) throw new Error(`${INDEX_FORMAT}: document ${i} is not what an index holds`);
    });
    return new SearchIndex(file.docs, file.built);
  }

  /** Every term that starts with `prefix`, in order. */
  private expand(prefix: string): string[] {
    const vocabulary = (this.vocabulary ??= [...this.postings.keys()].sort(compare));
    let lo = 0;
    let hi = vocabulary.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (vocabulary[mid] < prefix) lo = mid + 1;
      else hi = mid;
    }
    const out: string[] = [];
    for (let i = lo; i < vocabulary.length && vocabulary[i].startsWith(prefix); i++) out.push(vocabulary[i]);
    return out;
  }

  /** Does `doc` have `item` at `position`: its terms next to each other, the last one only a start of a word for a prefix. */
  private at(doc: number, position: number, item: QueryItem): boolean {
    const list = this.terms[doc];
    for (let k = 0; k < item.terms.length; k++) {
      const term = list[position + k];
      if (term === undefined) return false;
      if (k === item.terms.length - 1 && item.prefix ? !term.startsWith(item.terms[k]) : term !== item.terms[k]) return false;
    }
    return true;
  }

  /** The documents that have a term, or a term's words when it is a prefix, with how often. */
  private frequency(term: string, prefix: boolean): Map<number, number> {
    const out = new Map<number, number>();
    for (const t of prefix ? this.expand(term) : [term]) {
      for (const p of this.postings.get(t) ?? []) out.set(p.doc, (out.get(p.doc) ?? 0) + p.positions.length);
    }
    return out;
  }

  /** The documents that have `item`, with how often: its terms next to each other. */
  private occurrences(item: QueryItem): Map<number, number> {
    if (item.terms.length === 1) return this.frequency(item.terms[0], item.prefix);
    const out = new Map<number, number>();
    for (const p of this.postings.get(item.terms[0]) ?? []) {
      const count = p.positions.filter((position) => this.at(p.doc, position, item)).length;
      if (count > 0) out.set(p.doc, count);
    }
    return out;
  }

  /** The documents that have every item, an item's words being next to each other. */
  private matching(items: readonly QueryItem[]): number[] {
    let found: Set<number> | undefined;
    for (const item of items) {
      const first = item.terms.length === 1 && item.prefix ? undefined : this.postings.get(item.terms[0]);
      const here = new Set<number>();
      if (item.terms.length === 1) {
        for (const doc of this.frequency(item.terms[0], item.prefix).keys()) here.add(doc);
      } else if (first !== undefined || item.terms.length > 1) {
        for (const p of first ?? []) if (p.positions.some((position) => this.at(p.doc, position, item))) here.add(p.doc);
      }
      found = found === undefined ? here : new Set([...found].filter((d) => here.has(d)));
      if (found.size === 0) break;
    }
    return [...(found ?? [])];
  }

  private boost(doc: Doc): number {
    const b = RANKING.boost;
    if (doc.kind === 'code') return b.code;
    if (doc.element === 'title') return doc.text === doc.topic ? b.topicTitle : b.sectionTitle;
    if (doc.element === 'navtitle') return b.navtitle;
    if (doc.element === 'shortdesc') return b.shortdesc;
    return b.other;
  }

  query(query: string, options: QueryOptions = {}): QueryResult {
    const items = parseQuery(query);
    const all = this.matching(items);

    const prefix = options.in === undefined ? undefined : slashes(options.in);
    const elements = options.element === undefined ? undefined : Array.isArray(options.element) ? options.element : [options.element];
    const lang = options.lang?.toLowerCase();
    const map = options.map === undefined ? undefined : slashes(options.map);
    const wanted = all.filter((d) => {
      const doc = this.docs[d];
      if (prefix !== undefined && !doc.file.startsWith(prefix)) return false;
      if (elements !== undefined && !elements.includes(doc.element)) return false;
      if (options.kind !== undefined && doc.kind !== options.kind) return false;
      if (lang !== undefined) {
        const own = doc.lang?.toLowerCase();
        if (own === undefined || !(own === lang || own.startsWith(`${lang}-`))) return false;
      }
      if (map !== undefined && !doc.maps.includes(map)) return false;
      return true;
    });

    // BM25 over the whole index, not over what the filters left, so that a filter does not change a score. One unit
    // for each distinct word of the query, counted where it is matched: a word of several terms (Chinese characters,
    // the parts of `DITA-OT`) only where they are next to each other, or its characters loose in a block would score.
    const units = new Map<string, Map<number, number>>();
    for (const item of items) {
      const key = `${item.terms.join(' ')}${item.prefix ? '*' : ''}`;
      if (!units.has(key)) units.set(key, this.occurrences(item));
    }
    const n = this.docs.length;
    const { k1, b } = RANKING;
    // The words of the query in order, as one item: next to each other in that order earns the bonus.
    const whole: QueryItem = { terms: items.flatMap((i) => i.terms), prefix: items[items.length - 1].prefix };

    const scored = wanted.map((d) => {
      const doc = this.docs[d];
      const length = this.terms[d].length;
      let score = 0;
      for (const frequencies of units.values()) {
        const tf = frequencies.get(d);
        if (tf === undefined) continue;
        const idf = Math.log(1 + (n - frequencies.size + 0.5) / (frequencies.size + 0.5));
        score += (idf * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * length) / this.average));
      }
      score *= this.boost(doc);
      if (whole.terms.length > 1 && this.terms[d].some((_, position) => this.at(d, position, whole))) score += RANKING.phrase;
      return { d, score };
    });
    scored.sort((x, y) => {
      if (Math.abs(x.score - y.score) > RANKING.tie) return y.score - x.score;
      const a = this.docs[x.d];
      const c = this.docs[y.d];
      return compare(a.file, c.file) || a.line - c.line || compare(a.element, c.element) || compare(a.text, c.text);
    });

    const offset = Math.max(0, Math.floor(options.offset ?? 0));
    const limit = Math.max(0, Math.floor(options.limit ?? DEFAULT_LIMIT));
    const hits = scored.slice(offset, offset + limit).map(({ d, score }): Hit => {
      const doc = this.docs[d];
      const tokens = tokenize(doc.text);
      const spans: Span[] = [];
      tokens.forEach((_, position) => {
        for (const item of items) {
          if (this.at(d, position, item)) {
            spans.push({ start: tokens[position].start, end: tokens[position + item.terms.length - 1].end });
          }
        }
      });
      spans.sort((p, q) => p.start - q.start || p.end - q.end);
      const snippet = snippetOf(doc.text, spans, tokens);
      return {
        file: doc.file,
        line: doc.line,
        element: doc.element,
        kind: doc.kind,
        score: Math.round(score * 1000) / 1000,
        topic: doc.topic,
        section: doc.section,
        snippet: snippet.text,
        matches: snippet.matches,
        maps: doc.maps,
        outerTopics: doc.outerTopics ?? 0,
        breadcrumbs: doc.breadcrumbs.map((b) => ({ map: b.map, path: [...b.path] })),
        reuse: reuseOf(doc, spans),
        keys: keysOf(doc),
      };
    });
    return { total: scored.length, hits };
  }
}
