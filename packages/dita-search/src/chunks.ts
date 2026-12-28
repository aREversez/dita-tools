// The chunks of a project: the blocks of text cut into pieces that a retrieval system can embed and a reader can place.
// Pure: nothing here reads a file or a DITA topic. The rules are those of docs/plans/search-plan.md, section 8.
//
//   1. The title and the short description of a topic are one chunk (`kind: "topic"`).
//   2. Each section, example, or the body of a topic that has none, is one chunk, with its title first.
//   3. A chunk longer than the limit is split at block boundaries, never inside a block.
//   4. A group (table, list, steps, definition list) longer than the limit is split between its rows or items, never
//      inside one. A code block and a paragraph are never split. What is longer than the limit and is not cut is its own
//      chunk and says so by its kind (`group` for a row or item, `code`, or `block` for a long paragraph).
//   5. No overlap in the text. `prev` and `next` chain the chunks of a topic, so a consumer chooses how much of a
//      neighbour to add without the same sentence being embedded twice.
//
// The input is what `buildBlocks` returns, in its order: by file, and within a file, one map after the other, each in
// the order of the text.

import { createHash } from 'node:crypto';

export const CHUNKS_FORMAT = 'dita-chunks';
export const CHUNKS_VERSION = 1;
export const DEFAULT_MAX_CHARS = 1200;

/** What chunking needs of a block of text; a `SearchBlock` of `dita-text` is one. */
export interface ChunkBlock {
  /** Relative to the root, written with "/". */
  file: string;
  line: number;
  element: string;
  kind: 'prose' | 'code';
  lang: string | null;
  text: string;
  topic: { id?: string; title: string };
  /** Titles of what encloses the block below the file's root: outer topics, then sections and examples. */
  section: string[];
  /** The nearest table, list, steps or definition list; `line` is its identity. */
  /** `item` tells its rows or items apart, where a group too long for one chunk may be split. */
  group?: { kind: string; line: number; item?: number };
  map: string;
}

export type ChunkKind = 'topic' | 'section' | 'group' | 'code' | 'block';

/** One line of the feed. The order of the fields is the order of the output. */
export interface Chunk {
  /** Hash of the file, the section and the text: it does not change when the lines above shift, and it does when the text does. */
  id: string;
  /** Hash of the text alone, so a consumer can skip an embedding it already has for the same words. */
  textHash: string;
  file: string;
  line: number;
  /** The line of the last block in the chunk. */
  endLine: number;
  topic: { id?: string; title: string };
  section: string[];
  kind: ChunkKind;
  text: string;
  maps: string[];
  lang: string | null;
  prev?: string;
  next?: string;
}

export interface ChunkOptions {
  /** The most characters a chunk holds, when it can be split; default 1,200. A block, a code block, or a row or item of a group longer than this is one chunk. */
  maxChars?: number;
}

const hash = (value: string): string => createHash('sha256').update(value).digest('hex').slice(0, 16);
const chars = (text: string): number => Array.from(text).length;
const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Blocks that are cut together or not at all: a group or one of its rows or items, a code block, or a paragraph. */
interface Piece {
  blocks: ChunkBlock[];
  text: string;
  length: number;
  /** What it is, for the kind of a chunk it makes alone. */
  what: 'group' | 'code' | 'block';
}

/** A chunk before it has an id: where it came from and what it holds. */
interface Raw {
  file: string;
  map: string;
  topicKey: string;
  topic: ChunkBlock['topic'];
  section: string[];
  kind: ChunkKind;
  blocks: ChunkBlock[];
  text: string;
}

const topicKeyOf = (b: ChunkBlock): string => JSON.stringify([b.topic.id ?? null, b.topic.title]);

/** The blocks of one file in one map, in order, cut into the runs that share a topic and a section. */
function units(run: readonly ChunkBlock[]): { blocks: ChunkBlock[]; opensTopic: boolean }[] {
  const out: { blocks: ChunkBlock[]; opensTopic: boolean }[] = [];
  let topicKey: string | undefined;
  let sectionKey: string | undefined;
  for (const b of run) {
    const t = topicKeyOf(b);
    const s = JSON.stringify(b.section);
    // A block says the titles it sits under and not which section that is, so two sibling sections with one title look
    // alike. The title of a section is the one block that says its own title as the last of its path, as the first block
    // of the section: when it comes again in a run of one section, a second section has begun. (A table has a title of
    // its own, and is in a group; a title of a figure that repeats the section's is not told apart, and splits it.)
    const again = t === topicKey && s === sectionKey && b.element === 'title' && b.group === undefined && b.section.length > 0 && b.text === b.section[b.section.length - 1];
    if (t !== topicKey || s !== sectionKey || again) out.push({ blocks: [], opensTopic: t !== topicKey });
    out[out.length - 1].blocks.push(b);
    topicKey = t;
    sectionKey = s;
  }
  return out;
}

function piecesOf(blocks: readonly ChunkBlock[]): Piece[] {
  const pieces: Piece[] = [];
  let last: Piece | undefined;
  let lastGroup: string | undefined;
  for (const b of blocks) {
    const g = b.group === undefined ? undefined : `${b.group.kind}:${b.group.line}`;
    if (g !== undefined && g === lastGroup && last !== undefined) {
      last.blocks.push(b);
    } else {
      last = { blocks: [b], text: '', length: 0, what: g !== undefined ? 'group' : b.kind === 'code' ? 'code' : 'block' };
      pieces.push(last);
    }
    lastGroup = g;
  }
  for (const p of pieces) {
    p.text = p.blocks.map((b) => b.text).join('\n');
    p.length = chars(p.text);
  }
  return pieces;
}

/**
 * A group too long for a chunk, as its rows or items. What comes before the first of them (a table's title) stays with
 * it. A group whose blocks do not say their items is left whole.
 */
function splitGroup(piece: Piece): Piece[] {
  const parts: ChunkBlock[][] = [];
  let item: number | undefined;
  for (const b of piece.blocks) {
    const next = b.group?.item;
    if (parts.length === 0 || (item !== undefined && next !== item)) parts.push([]);
    parts[parts.length - 1].push(b);
    item = next;
  }
  return parts.map((blocks) => {
    const text = blocks.map((b) => b.text).join('\n');
    return { blocks, text, length: chars(text), what: 'group' };
  });
}

function rawChunks(file: string, map: string, run: readonly ChunkBlock[], max: number): Raw[] {
  const out: Raw[] = [];
  const make = (blocks: ChunkBlock[], kind: ChunkKind): void => {
    const first = blocks[0];
    out.push({ file, map, topicKey: topicKeyOf(first), topic: first.topic, section: first.section, kind, blocks, text: blocks.map((b) => b.text).join('\n') });
  };
  for (const unit of units(run)) {
    let rest = unit.blocks;
    if (unit.opensTopic && rest[0].element === 'title') {
      // The title of the topic, and the short description right after it, are one chunk whatever its length.
      let n = 1;
      while (n < rest.length && rest[n].element === 'shortdesc') n++;
      make(rest.slice(0, n), 'topic');
      rest = rest.slice(n);
    }
    let current: Piece[] = [];
    let length = 0;
    const flush = (): void => {
      if (current.length > 0) make(current.flatMap((p) => p.blocks), 'section');
      current = [];
      length = 0;
    };
    for (const piece of piecesOf(rest).flatMap((p) => (p.what === 'group' && p.length > max ? splitGroup(p) : [p]))) {
      if (piece.length > max) {
        flush();
        make(piece.blocks, piece.what);
        continue;
      }
      const added = current.length === 0 ? piece.length : piece.length + 1;
      if (current.length > 0 && length + added > max) flush();
      current.push(piece);
      length += current.length === 1 ? piece.length : piece.length + 1;
    }
    flush();
  }
  return out;
}

/**
 * The chunks of the blocks of a project, in the order of the blocks. A topic that two maps publish gives the same
 * chunk twice when they read the same text, and that is one chunk that lists both maps; when a DITAVAL made the text
 * differ, the chunks that differ are separate. A chunk that two maps share has the neighbours of the first map.
 */
export function chunksOf(blocks: readonly ChunkBlock[], options: ChunkOptions = {}): Chunk[] {
  const max = options.maxChars ?? DEFAULT_MAX_CHARS;
  if (!Number.isInteger(max) || max < 1) throw new RangeError(`maxChars must be a whole number of 1 or more, not ${String(max)}`);

  const runs = new Map<string, ChunkBlock[]>();
  for (const b of blocks) {
    const key = JSON.stringify([b.file, b.map]);
    const run = runs.get(key);
    if (run === undefined) runs.set(key, [b]);
    else run.push(b);
  }

  const merged = new Map<string, Chunk>();
  for (const run of runs.values()) {
    const raws = rawChunks(run[0].file, run[0].map, run, max);
    const seen = new Map<string, number>();
    const made: Chunk[] = raws.map((r) => {
      const base = JSON.stringify([r.file, r.section, r.text]);
      // The same words twice in one section are two chunks; the second and later get their own id.
      const nth = seen.get(base) ?? 0;
      seen.set(base, nth + 1);
      const lang = r.blocks.find((b) => b.lang !== null)?.lang ?? null;
      return {
        id: `c-${hash(nth === 0 ? base : `${base}#${nth}`)}`,
        textHash: hash(r.text),
        file: r.file,
        line: r.blocks[0].line,
        endLine: Math.max(...r.blocks.map((b) => b.line)),
        topic: r.topic,
        section: r.section,
        kind: r.kind,
        text: r.text,
        maps: [r.map],
        lang,
      };
    });
    made.forEach((chunk, i) => {
      if (i > 0 && raws[i - 1].topicKey === raws[i].topicKey) chunk.prev = made[i - 1].id;
      if (i + 1 < made.length && raws[i + 1].topicKey === raws[i].topicKey) chunk.next = made[i + 1].id;
    });
    for (const chunk of made) {
      const have = merged.get(chunk.id);
      if (have === undefined) merged.set(chunk.id, chunk);
      else if (!have.maps.includes(chunk.maps[0])) have.maps.push(chunk.maps[0]);
    }
  }
  const chunks = [...merged.values()];
  for (const c of chunks) c.maps.sort(byCode);
  return chunks.map(ordered);
}

/** The fields in the order of the feed, whatever order they were set in. */
function ordered(c: Chunk): Chunk {
  return {
    id: c.id,
    textHash: c.textHash,
    file: c.file,
    line: c.line,
    endLine: c.endLine,
    topic: c.topic,
    section: c.section,
    kind: c.kind,
    text: c.text,
    maps: c.maps,
    lang: c.lang,
    ...(c.prev === undefined ? {} : { prev: c.prev }),
    ...(c.next === undefined ? {} : { next: c.next }),
  };
}

/** The feed: the format record, then a line for each chunk, and a line feed at the end. */
export function serializeChunks(chunks: readonly Chunk[]): string {
  return `${[JSON.stringify({ format: CHUNKS_FORMAT, version: CHUNKS_VERSION }), ...chunks.map((c) => JSON.stringify(c))].join('\n')}\n`;
}
