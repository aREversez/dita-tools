// Pairs the blocks of text of two language versions of a project, for a bilingual corpus. Pure: it reads the blocks it
// is given (records of a `dita-text` feed, one list per side) and returns pairs and a list of what it did not pair.
//
// A wrong pair in a translation memory costs more than a missing one, so the rules pair only where there is evidence
// and list everything else, with the reason:
//
//   1. Files are paired by their path (each side's paths are relative to its own root), compared exactly.
//   2. Inside a file, two blocks with the same `@id` and the same element are a pair (`by: 'id'`), when that id is used
//      once on each side. Ids are anchors: they split the rest of the file into runs.
//   3. The blocks of a run that no id paired are paired in order (`by: 'position'`) only when both sides have the same
//      number of them, the same elements and the same ids (none or one on both sides) in the same order. A run that
//      differs is listed whole: one extra paragraph must not shift every pair after it by one, and with anchors it
//      cannot reach past them. Ids must match so that a side filtered differently cannot pair a block that has an id
//      with another block.
//   4. Nothing else. No match on the text, none on its length.
//
// The input of each side is in document order per file, as the feed has it; files may come in any order.

/** What the pairing needs of a block; a record of the `dita-text` feed has all of it. */
export interface PairBlock {
  /** Relative to the root of its side, written with "/". */
  file: string;
  /** The line the element starts on, from 1. */
  line: number;
  element: string;
  id?: string;
  /** From `@xml:lang`; null or missing when nothing says. */
  lang?: string | null;
  text: string;
  keys?: string[];
  /** `true` on a block kept from a second or later reading of the same topic, as `dita-text` marks it. */
  copy?: boolean;
}

export type PairBy = 'id' | 'position';

export interface Pair<B extends PairBlock = PairBlock> {
  src: B;
  tgt: B;
  by: PairBy;
  /** What a reviewer should look at: `length-ratio`, `numbers-differ`, `keys-differ`. Empty when there is nothing. */
  flags: string[];
}

/** Why a block was not paired. */
export type UnmatchedCode =
  /** Its file is on one side only. */
  | 'file-only'
  /** Its file has a text that was read twice, in two key spaces, so that its copies cannot be told apart. */
  | 'ambiguous-file'
  /** Its `xml:lang` is another language than its side's. */
  | 'language'
  /** It is in a run of the file in which the two sides do not have the same blocks. */
  | 'run-differs';

export interface Unmatched<B extends PairBlock = PairBlock> {
  side: 'src' | 'tgt';
  block: B;
  code: UnmatchedCode;
  /** A sentence for the person who reads the report. */
  detail: string;
}

export interface LengthRatio {
  /** The shortest tgt/src length ratio that is not flagged. */
  min: number;
  /** The longest. */
  max: number;
}

export interface PairOptions {
  /** The language of the source side; a block that says it is in another language is left out. */
  srcLang?: string;
  tgtLang?: string;
  /** What ratio of text lengths is flagged. Default: a tenth to ten times. `false` flags nothing. */
  lengthRatio?: LengthRatio | false;
}

export interface PairResult<B extends PairBlock = PairBlock> {
  /** In the order of the files' paths, then of the source side's blocks. */
  pairs: Pair<B>[];
  /** In the order of the files' paths, then the source side's blocks, then the target side's. */
  unmatched: Unmatched<B>[];
}

/** By character code: localeCompare follows the language of the machine, which orders Chinese names differently. */
const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Languages that write a decimal comma, and group thousands with a point or a space. */
const DECIMAL_COMMA = new Set(['bg', 'ca', 'cs', 'da', 'de', 'el', 'es', 'et', 'fi', 'fr', 'hr', 'hu', 'id', 'it', 'lt', 'lv', 'nb', 'nl', 'nn', 'no', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sr', 'sv', 'tr', 'uk', 'vi']);
/** Regions of those languages that write a decimal point. */
const DECIMAL_POINT_REGIONS = new Set(['de-ch', 'de-li', 'es-do', 'es-gt', 'es-mx', 'es-pr', 'es-us', 'it-ch']);

/** Whether a language writes `1.000,5` for one thousand and a half. A language that is not known is read as English. */
function usesDecimalComma(lang: string | undefined): boolean {
  if (lang === undefined) return false;
  const [language, ...rest] = lang.toLowerCase().replace(/_/g, '-').split('-');
  return DECIMAL_COMMA.has(language) && !DECIMAL_POINT_REGIONS.has(`${language}-${rest.at(-1) ?? ''}`);
}

/** A number's digits as one canonical string, with no thousands separators and a point for the decimals. A token that
 * is not a number of the language, such as the version `1.10` or an IP address, stays as written, and no zero is dropped:
 * `1.10` is not `1.1`. */
function canonicalNumber(token: string, decimalComma: boolean): string {
  if (!decimalComma) return /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/.test(token) ? token.replaceAll(',', '') : token;
  // At most two point groups: an IP address has three.
  if (/^[1-9]\d{0,2}(?:\.\d{3}){1,2}(?:,\d+)?$/.test(token)) return token.replaceAll('.', '').replace(',', '.');
  return /^\d+,\d+$/.test(token) ? token.replace(',', '.') : token;
}

/** A number in thousands, by moving the decimal point three places: `1.001` is `1001`, `0.2` is `200`. A token that is
 * not one number (`1.2.3`) is left as it is. */
function inThousands(value: string): string {
  if (!/^\d+(?:\.\d+)?$/.test(value)) return value;
  const [whole, fraction = ''] = value.split('.');
  const digits = fraction.padEnd(3, '0');
  const integer = (whole + digits.slice(0, 3)).replace(/^0+(?=\d)/, '');
  const rest = digits.slice(3).replace(/0+$/, '');
  return rest === '' ? integer : `${integer}.${rest}`;
}

/** What a text alone cannot settle: whether `200 404` is one number or two, and whether the `K` of `300 K` is thousands
 * or kelvin. `sameNumbers` tries each way. */
interface Reading {
  joinSpaces: boolean;
  spacedK: boolean;
}

const READINGS: readonly Reading[] = [
  { joinSpaces: true, spacedK: true },
  { joinSpaces: true, spacedK: false },
  { joinSpaces: false, spacedK: true },
  { joinSpaces: false, spacedK: false },
];

/** Digits in groups of three with a space between, not part of a longer run of digits: `7 2019` is two numbers. */
const SPACED = /(?<![\d.,])[1-9]\d{0,2}(?: \d{3})+(?!\d)/g;

/** The numbers of a text, as written in digits (full-width ones too), each as often as it occurs, in order. A number is
 * digits with `.` or `,` between groups, read as the language writes them; a `k` after it (`10k`, `1,5 K`) counts in
 * thousands. */
function numbersOf(text: string, decimalComma: boolean, { joinSpaces, spacedK }: Reading): string[] {
  let normalized = text.normalize('NFKC');
  if (joinSpaces) normalized = normalized.replace(SPACED, (group) => group.replaceAll(' ', ''));
  const k = spacedK ? /^ ?[kK](?![\p{L}])/u : /^[kK](?![\p{L}])/u;
  const numbers: string[] = [];
  for (const match of normalized.matchAll(/\d+(?:[.,]\d+)*/g)) {
    const value = canonicalNumber(match[0], decimalComma);
    numbers.push(k.test(normalized.slice(match.index + match[0].length)) ? inThousands(value) : value);
  }
  return numbers.sort(byCode);
}

// Numbers written out, from 2 to 12. Not 1: "one" and "一" are ordinary words ("one of", "一下"), and would hide a
// real difference.
const ENGLISH = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const CHINESE: Record<string, number> = { 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十一: 11, 十二: 12 };

/** The numbers a text writes in words, each as often as it occurs. A Chinese numeral is read whole: `三十` and `三百`
 * are not 3, and are left alone. */
function writtenNumbersOf(text: string): string[] {
  const english = (text.toLowerCase().match(/[a-z]+/g) ?? []).map((w) => ENGLISH.indexOf(w) + 2).filter((n) => n >= 2);
  const chinese = (text.match(/[一二两三四五六七八九十百千万亿]+/g) ?? []).map((w) => CHINESE[w]).filter((n) => n !== undefined);
  return [...english, ...chinese].map(String);
}

/** Whether every number of `digits` can be taken from `from`, one for one. */
function coveredBy(digits: readonly string[], from: string[]): boolean {
  return digits.every((n) => {
    const at = from.indexOf(n);
    if (at >= 0) from.splice(at, 1);
    return at >= 0;
  });
}

/** The same numbers on both sides: in digits, or in digits on one side and written out on the other, in any of the ways
 * the two texts can be read. It is a flag for a reviewer, not a reason to drop the pair. */
function sameNumbers(a: string, b: string, commaA: boolean, commaB: boolean): boolean {
  // Text left untranslated has the same numbers, although the two languages would read it differently.
  if (a === b) return true;
  const wordsA = writtenNumbersOf(a);
  const wordsB = writtenNumbersOf(b);
  const readingsB = READINGS.map((reading) => numbersOf(b, commaB, reading));
  return READINGS.some((reading) => {
    const x = numbersOf(a, commaA, reading);
    return readingsB.some((y) => {
      // What both sides have in digits is settled first; only what is left may be answered by a word.
      const onlyY = [...y];
      const onlyX = x.filter((n) => {
        const at = onlyY.indexOf(n);
        if (at >= 0) onlyY.splice(at, 1);
        return at < 0;
      });
      return coveredBy(onlyX, [...wordsB]) && coveredBy(onlyY, [...wordsA]);
    });
  });
}

/** The same keys on both sides, in any order; a side that names none is the same as one with an empty list. */
function sameKeys(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const x = [...new Set(a ?? [])].sort(byCode);
  const y = [...new Set(b ?? [])].sort(byCode);
  return x.length === y.length && x.every((k, i) => k === y[i]);
}

const DEFAULT_RATIO: LengthRatio = { min: 0.1, max: 10 };
/** A text shorter than this is never flagged for its length: "OK" and "确定，没有问题的" are both fine. */
const FLAG_FROM_LENGTH = 20;

/** The files that are on both sides, and on one only, each in the order of their paths. */
export function pairFiles(src: readonly string[], tgt: readonly string[]): { both: string[]; srcOnly: string[]; tgtOnly: string[] } {
  const s = new Set(src);
  const t = new Set(tgt);
  return {
    both: [...s].filter((f) => t.has(f)).sort(byCode),
    srcOnly: [...s].filter((f) => !t.has(f)).sort(byCode),
    tgtOnly: [...t].filter((f) => !s.has(f)).sort(byCode),
  };
}

function groupByFile<B extends PairBlock>(blocks: readonly B[]): Map<string, B[]> {
  const groups = new Map<string, B[]>();
  for (const block of blocks) {
    const group = groups.get(block.file);
    if (group === undefined) groups.set(block.file, [block]);
    else group.push(block);
  }
  return groups;
}

/** Pairs the blocks of a whole project: the files first, then the blocks of each file that both sides have. */
export function pairCorpus<B extends PairBlock>(src: readonly B[], tgt: readonly B[], options: PairOptions = {}): PairResult<B> {
  const srcByFile = groupByFile(src);
  const tgtByFile = groupByFile(tgt);
  const files = pairFiles([...srcByFile.keys()], [...tgtByFile.keys()]);
  const result: PairResult<B> = { pairs: [], unmatched: [] };

  const names = [...new Set([...files.both, ...files.srcOnly, ...files.tgtOnly])].sort(byCode);
  for (const file of names) {
    const s = srcByFile.get(file);
    const t = tgtByFile.get(file);
    if (s !== undefined && t !== undefined) {
      const one = pairBlocks(s, t, options);
      result.pairs.push(...one.pairs);
      result.unmatched.push(...one.unmatched);
      continue;
    }
    const side = s !== undefined ? 'src' : 'tgt';
    for (const block of s ?? t ?? []) {
      result.unmatched.push({ side, block, code: 'file-only', detail: `the file is on the ${side === 'src' ? 'source' : 'target'} side only` });
    }
  }
  return result;
}

interface Slot<B> {
  block: B;
  /** Where the block stands in its side's list for the file. */
  index: number;
}

const sideName = (side: 'src' | 'tgt'): string => (side === 'src' ? 'source' : 'target');

/** The language without its region: `zh-Hans` and `zh-CN` are both `zh`. */
const primaryLanguage = (tag: string): string => tag.toLowerCase().replace(/_/g, '-').split('-')[0];

/** The positions, in `values`, of one longest increasing run. The values are all different. */
function longestIncreasing(values: readonly number[]): number[] {
  const tails: number[] = []; // tails[k]: where the smallest end of an increasing run of k + 1 values is
  const before: number[] = new Array<number>(values.length).fill(-1);
  for (let i = 0; i < values.length; i++) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (values[tails[mid]] < values[i]) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) before[i] = tails[lo - 1];
    tails[lo] = i;
  }
  const run: number[] = [];
  for (let at = tails.length > 0 ? tails[tails.length - 1] : -1; at >= 0; at = before[at]) run.push(at);
  return run.reverse();
}

/** Pairs the blocks of one file that is on both sides. The blocks of each side are in document order. */
export function pairBlocks<B extends PairBlock>(src: readonly B[], tgt: readonly B[], options: PairOptions = {}): PairResult<B> {
  const pairs: { srcIndex: number; pair: Pair<B> }[] = [];
  const unmatched: { side: 'src' | 'tgt'; index: number; entry: Unmatched<B> }[] = [];
  const finish = (): PairResult<B> => ({
    pairs: pairs.sort((a, b) => a.srcIndex - b.srcIndex).map((p) => p.pair),
    unmatched: unmatched.sort((a, b) => (a.side === b.side ? a.index - b.index : a.side === 'src' ? -1 : 1)).map((u) => u.entry),
  });
  const leave = (side: 'src' | 'tgt', slot: Slot<B>, code: UnmatchedCode, detail: string): void => {
    unmatched.push({ side, index: slot.index, entry: { side, block: slot.block, code, detail } });
  };
  const slots = (blocks: readonly B[]): Slot<B>[] => blocks.map((block, index) => ({ block, index }));

  // A text read in two key spaces leaves two copies of a block whose texts differ: the feed reads each map on its own,
  // keeps the blocks of the first reading, and marks a block of a later reading that differs with `copy`. Which copy
  // on this side belongs with which on the other is a guess, so a file with such a copy whose text comes from a key is
  // not paired. Blocks that merely share a line (the cells of a row, two paragraphs written on one line) are not
  // marked and are paired in order as any others.
  const hasKey = (block: B): boolean => block.keys !== undefined && block.keys.length > 0;
  const originalOf = (copy: B, blocks: readonly B[]): B | undefined =>
    blocks.find((other) => other !== copy && other.copy !== true && other.line === copy.line && other.element === copy.element && (other.id ?? '') === (copy.id ?? '') && other.text !== copy.text);
  for (const side of ['src', 'tgt'] as const) {
    const blocks = side === 'src' ? src : tgt;
    const copy = blocks.find((block) => {
      if (block.copy !== true) return false;
      const original = originalOf(block, blocks);
      return original !== undefined && (hasKey(block) || hasKey(original));
    });
    if (copy === undefined) continue;
    const detail = `${copy.element} at line ${copy.line} is there twice on the ${sideName(side)} side and its text comes from a key: a text read in two key spaces, so the copies cannot be told apart`;
    for (const s of slots(src)) leave('src', s, 'ambiguous-file', detail);
    for (const s of slots(tgt)) leave('tgt', s, 'ambiguous-file', detail);
    return finish();
  }

  // A block that says it is in another language than its side is not a translation of anything on the other side.
  const eligible = (side: 'src' | 'tgt', blocks: readonly B[]): Slot<B>[] => {
    const wanted = side === 'src' ? options.srcLang : options.tgtLang;
    const kept: Slot<B>[] = [];
    for (const slot of slots(blocks)) {
      const lang = slot.block.lang;
      if (wanted !== undefined && lang !== undefined && lang !== null && lang !== '' && primaryLanguage(lang) !== primaryLanguage(wanted)) {
        leave(side, slot, 'language', `xml:lang is "${lang}", the ${sideName(side)} side is "${wanted}"`);
      } else kept.push(slot);
    }
    return kept;
  };
  const s = eligible('src', src);
  const t = eligible('tgt', tgt);

  const idsOf = (list: readonly Slot<B>[]): Map<string, Slot<B>[]> => {
    const ids = new Map<string, Slot<B>[]>();
    for (const slot of list) {
      const id = slot.block.id;
      if (id === undefined || id === '') continue;
      const same = ids.get(id);
      if (same === undefined) ids.set(id, [slot]);
      else same.push(slot);
    }
    return ids;
  };
  const srcIds = idsOf(s);
  const tgtIds = idsOf(t);
  const repeated = new Set<string>([...srcIds].filter(([, v]) => v.length > 1).map(([k]) => k).concat([...tgtIds].filter(([, v]) => v.length > 1).map(([k]) => k)));

  const ratio = options.lengthRatio === undefined ? DEFAULT_RATIO : options.lengthRatio;
  const flagsOf = (a: B, b: B): string[] => {
    const flags: string[] = [];
    if (ratio !== false && Math.max(a.text.length, b.text.length) >= FLAG_FROM_LENGTH) {
      const r = b.text.length / Math.max(a.text.length, 1);
      if (r < ratio.min || r > ratio.max) flags.push('length-ratio');
    }
    const commaA = usesDecimalComma(a.lang ?? options.srcLang);
    const commaB = usesDecimalComma(b.lang ?? options.tgtLang);
    if (!sameNumbers(a.text, b.text, commaA, commaB)) flags.push('numbers-differ');
    if (!sameKeys(a.keys, b.keys)) flags.push('keys-differ');
    return flags;
  };
  const pair = (a: Slot<B>, b: Slot<B>, by: PairBy): void => {
    pairs.push({ srcIndex: a.index, pair: { src: a.block, tgt: b.block, by, flags: flagsOf(a.block, b.block) } });
  };

  // 2. Anchors: an id used once on each side, on the same element.
  const byId: { a: Slot<B>; b: Slot<B>; id: string }[] = [];
  for (const [id, [a, ...more]] of [...srcIds].sort(([x], [y]) => byCode(x, y))) {
    const others = tgtIds.get(id);
    if (more.length > 0 || others === undefined || others.length !== 1) continue;
    if (a.block.element === others[0].block.element) byId.push({ a, b: others[0], id });
  }
  byId.sort((x, y) => x.a.index - y.a.index);
  for (const { a, b } of byId) pair(a, b, 'id');
  const paired = new Set<Slot<B>>(byId.flatMap(({ a, b }) => [a, b]));

  // The anchors that agree on the order of the file split it into runs; one that was moved is still a pair, but it
  // cannot be the edge of a run.
  const edges = longestIncreasing(byId.map((x) => x.b.index)).map((i) => byId[i]);

  // 3. A run is what stands between two edges (or an edge and the end of the file) and is not paired by id.
  const where = (k: number): string => {
    if (edges.length === 0) return 'no anchors in the file';
    if (k === 0) return `before anchor "${edges[0].id}"`;
    if (k === edges.length) return `after anchor "${edges[k - 1].id}"`;
    return `between anchors "${edges[k - 1].id}" and "${edges[k].id}"`;
  };
  const runOf = (list: readonly Slot<B>[], edgeIndex: (edge: (typeof edges)[number]) => number, k: number): Slot<B>[] => {
    const from = k === 0 ? -1 : edgeIndex(edges[k - 1]);
    const to = k === edges.length ? Infinity : edgeIndex(edges[k]);
    return list.filter((slot) => slot.index > from && slot.index < to && !paired.has(slot));
  };
  for (let k = 0; k <= edges.length; k++) {
    const a = runOf(s, (e) => e.a.index, k);
    const b = runOf(t, (e) => e.b.index, k);
    if (a.length === 0 && b.length === 0) continue;

    const idOf = (block: B): string => block.id ?? '';
    const differ =
      a.length === b.length
        ? a.findIndex((slot, i) => slot.block.element !== b[i].block.element || idOf(slot.block) !== idOf(b[i].block))
        : -1;
    if (a.length === b.length && differ === -1) {
      a.forEach((slot, i) => pair(slot, b[i], 'position'));
      continue;
    }
    const quotedId = (id: string): string => (id === '' ? 'no id' : `id "${id}"`);
    let detail =
      a.length !== b.length
        ? `${a.length} block${a.length === 1 ? '' : 's'} on the source side, ${b.length} on the target side, ${where(k)}`
        : a[differ].block.element !== b[differ].block.element
          ? `block ${differ + 1} is ${a[differ].block.element} on the source side and ${b[differ].block.element} on the target side, ${where(k)}`
          : `block ${differ + 1} has ${quotedId(idOf(a[differ].block))} on the source side and ${quotedId(idOf(b[differ].block))} on the target side, ${where(k)}`;
    const ids = [...new Set([...a, ...b].map((slot) => slot.block.id).filter((id): id is string => id !== undefined && repeated.has(id)))].sort(byCode);
    if (ids.length > 0) detail += `; id repeated: ${ids.join(', ')}`;
    for (const slot of a) leave('src', slot, 'run-differs', detail);
    for (const slot of b) leave('tgt', slot, 'run-differs', detail);
  }
  return finish();
}
