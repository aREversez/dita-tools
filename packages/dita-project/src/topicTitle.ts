// The title of a file, so that an answer can say which topic it means to someone who knows the topics by their
// titles and not by their file names (a Chinese project with ASCII names, say). It is a label for triage and never
// an identity: nothing is matched, sorted or counted by it.
//
// The raw title is read from the one file: no keyref or conref is resolved and no DITAVAL applied.

import { isUtf8 } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isPathInside, parseDita, preprocessEntities, type DitaDocument } from '@dita-viewer/core';

/** Absolute path to title, or to undefined for a file that was read and has none. Keep one per run: files change. */
export type TitleCache = Map<string, string | undefined>;

type ReadBytes = (path: string) => Buffer;
type Node = NonNullable<DitaDocument['root']>;

// Other files can have a <title> too (an SVG has one), and reading every image of a list would be waste.
const TITLED = /\.(dita|ditamap|bookmap|xml)$/i;

const childOf = (node: Node | undefined, tagName: string): Node | undefined =>
  node?.children?.find((c) => c.type === 'element' && c.tagName === tagName);

const textOf = (node: Node): string =>
  node.type === 'text' ? (node.text ?? '') : node.type === 'element' ? (node.children ?? []).map(textOf).join('') : '';

function readTitle(path: string, read: ReadBytes): string | undefined {
  try {
    const bytes = read(path);
    // A GBK or UTF-16 file would give a title of replacement characters, which names nothing.
    if (!isUtf8(bytes)) return undefined;
    const root = parseDita(preprocessEntities(bytes.toString('utf8').replace(/^\uFEFF/, ''))).root;
    // A bookmap usually says its title as <booktitle><mainbooktitle>.
    const title = childOf(root, 'title') ?? childOf(childOf(root, 'booktitle'), 'mainbooktitle');
    if (title === undefined) return undefined;
    return textOf(title).replace(/\s+/g, ' ').trim() || undefined;
  } catch {
    return undefined; // not there, not readable, not well-formed: an answer without a title is still an answer
  }
}

/** The title of the DITA file at `absPath`, or undefined. Never throws. */
export function topicTitle(absPath: string, cache: TitleCache = new Map(), read: ReadBytes = (p) => readFileSync(p)): string | undefined {
  if (!TITLED.test(absPath)) return undefined;
  if (!cache.has(absPath)) cache.set(absPath, readTitle(absPath, read));
  return cache.get(absPath);
}

/**
 * For one run: adds `topicTitle`, as the last property, to an item about `file` (relative to `root`). The item is
 * returned as it is when there is no title to add. A file that is not inside the root is not read.
 */
export function titleAdder(root: string, read?: ReadBytes): <T extends object>(item: T, file: string | undefined) => T & { topicTitle?: string } {
  const cache: TitleCache = new Map();
  return <T extends object>(item: T, file: string | undefined): T & { topicTitle?: string } => {
    if (file === undefined) return item;
    const path = resolve(root, file);
    const title = isPathInside(root, path) ? topicTitle(path, cache, read) : undefined;
    return title === undefined ? item : { ...item, topicTitle: title };
  };
}
