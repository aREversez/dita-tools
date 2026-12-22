// The two things the command writes: the pairs feed, and the report of what was not paired.

import type { Pair, PairBlock, Unmatched } from './pair';

/** What the first line of every pairs feed says it is. `version` goes up when a frozen field changes. */
export const PAIRS_FORMAT = 'dita-pairs';
export const PAIRS_VERSION = 1;

/** One side of a pair as the feed has it. The language is not there: the format record says it for the whole feed. */
function side(block: PairBlock): Record<string, unknown> {
  return {
    file: block.file,
    line: block.line,
    element: block.element,
    ...(block.id !== undefined ? { id: block.id } : {}),
    text: block.text,
    ...(block.keys !== undefined && block.keys.length > 0 ? { keys: block.keys } : {}),
  };
}

/**
 * JSON Lines: a format record that names the two languages, then one line per pair. The languages are in the first
 * line so that a reader can never take the sides the wrong way round.
 */
export function formatPairsFeed(pairs: readonly Pair[], langs: { src: string; tgt: string }): string {
  const head = `${JSON.stringify({ format: PAIRS_FORMAT, version: PAIRS_VERSION, src: langs.src, tgt: langs.tgt })}\n`;
  return head + pairs.map((p) => `${JSON.stringify({ src: side(p.src), tgt: side(p.tgt), by: p.by, flags: p.flags })}\n`).join('');
}

const HEADER = ['side', 'file', 'line', 'element', 'code', 'reason', 'text'];
const TEXT_LIMIT = 200;

/** A spreadsheet takes a cell that starts with one of these for a formula; a quote in front makes it text. */
const guard = (cell: string): string => (/^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell);
const quote = (cell: string): string => (/[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);

function shorten(text: string): string {
  const characters = Array.from(text);
  return characters.length > TEXT_LIMIT ? `${characters.slice(0, TEXT_LIMIT).join('')}…` : text;
}

/** A CSV with a byte order mark, so that a spreadsheet opens it as UTF-8, and one row per block that was not paired. */
export function formatReport(unmatched: readonly Unmatched[]): string {
  const rows = unmatched.map((u) => [u.side, guard(u.block.file), String(u.block.line), u.block.element, u.code, u.detail, guard(shorten(u.block.text))]);
  return `\uFEFF${[HEADER, ...rows].map((row) => `${row.map(quote).join(',')}\r\n`).join('')}`;
}
