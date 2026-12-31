// References from files outside DITA that a publication still uses: a CSS url(), a resource declared in an
// Oxygen .opt scenario, or an HTML src/href. Core's reference graph only follows maps and topics, so a template
// image named only from a stylesheet would otherwise be listed as deletable. This is a post-scan over the
// unreferenced candidates, not part of the crawl: it answers which of them another file under the root names.

import { dirname, join, relative, resolve } from 'node:path';
import { isPathInside, type AnalysisHost } from '@dita-viewer/core';
import { byCode } from './order';

const SOURCE_EXTENSIONS = ['.css', '.opt', '.html'];

/** One candidate and the files under the root that name it. Absolute paths. */
export interface OutsideReference {
  file: string;
  sources: string[];
}

export interface OutsideScanOptions {
  root: string;
  host: AnalysisHost;
  /** Absolute paths of the files core listed as unreferenced. */
  candidates: readonly string[];
  /** The excludeFolders patterns of the call, as the unreferenced search uses them. */
  excludeFolders: string;
  caseSensitive: boolean;
}

const splitPatterns = (text: string): string[] =>
  text
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);

const globToRegExp = (pattern: string): RegExp => {
  const body = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${body}$`, 'i');
};

const folderMatcher = (patterns: readonly string[]) => {
  const compiled = patterns.map((p) => ({ re: globToRegExp(p.replace(/\\/g, '/')), path: p.includes('/') }));
  return (name: string, relPath: string): boolean => compiled.some((c) => c.re.test(c.path ? relPath : name));
};

const CSS_URL = /url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|((?:[^)\s\\]|\\.)*))\s*\)/gi;
const ATTR = /\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;

const fromCodePoint = (n: number): string => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '\uFFFD');

const unescapeCss = (value: string): string =>
  value.replace(/\\(?:([0-9a-fA-F]{1,6})\s?|(.))/g, (_all, hex: string | undefined, char: string | undefined) => {
    if (hex !== undefined) return fromCodePoint(parseInt(hex, 16));
    return char ?? '';
  });

const ENTITY: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };

const decodeEntities = (value: string): string =>
  value.replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|(amp|quot|apos|lt|gt));/g, (all, hex: string | undefined, dec: string | undefined, name: string | undefined) => {
    if (hex !== undefined) return fromCodePoint(parseInt(hex, 16));
    if (dec !== undefined) return fromCodePoint(parseInt(dec, 10));
    return name === undefined ? all : ENTITY[name];
  });

function cssReferences(text: string): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(CSS_URL)) {
    const raw = match[1] ?? match[2] ?? match[3] ?? '';
    if (raw !== '') out.push(unescapeCss(raw));
  }
  return out;
}

function attributeReferences(text: string): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(ATTR)) {
    const raw = decodeEntities(match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (raw !== '') out.push(raw);
  }
  return out;
}

/** The path a written reference names, or undefined for a remote URL, a fragment or an empty value. */
function localPath(raw: string): string | undefined {
  const value = raw.trim();
  if (value === '' || value.startsWith('#') || value.startsWith('//')) return undefined;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return undefined;
  // Drop the query and fragment before decoding, so an encoded # stays part of the file name.
  const cut = value.search(/[?#]/);
  const pathPart = cut === -1 ? value : value.slice(0, cut);
  if (pathPart === '') return undefined;
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathPart);
  } catch {
    decoded = pathPart;
  }
  return decoded.replace(/\\/g, '/');
}

const keyOf = (path: string, caseSensitive: boolean): string => {
  const normal = path.replace(/\\/g, '/');
  return caseSensitive ? normal : normal.toLowerCase();
};

/**
 * The unreferenced candidates that a CSS, .opt or HTML file under the root names, each with the sources that
 * name it. Folders matching `excludeFolders` are not entered, as in the unreferenced walk; files outside the root
 * are ignored.
 */
export async function scanOutsideReferences(options: OutsideScanOptions): Promise<Map<string, string[]>> {
  const { root, host, candidates, excludeFolders, caseSensitive } = options;
  const candidateByKey = new Map<string, string>();
  for (const candidate of candidates) candidateByKey.set(keyOf(candidate, caseSensitive), candidate);
  const hits = new Map<string, Set<string>>();
  if (candidateByKey.size === 0) return new Map();

  const excludeDir = folderMatcher(splitPatterns(excludeFolders));
  const sources: string[] = [];
  const visit = async (dir: string): Promise<void> => {
    const entries = await host.listDir?.(dir);
    if (entries === undefined) return;
    for (const entry of entries) {
      const abs = join(dir, entry.name);
      const rel = relative(root, abs).replace(/\\/g, '/');
      if (entry.isDirectory) {
        if (!excludeDir(entry.name, rel)) await visit(abs);
      } else if (SOURCE_EXTENSIONS.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
        sources.push(abs);
      }
    }
  };
  await visit(root);

  for (const source of sources) {
    let text: string;
    try {
      text = await host.readFile(source);
    } catch {
      continue;
    }
    const values = source.toLowerCase().endsWith('.css') ? cssReferences(text) : attributeReferences(text);
    for (const value of values) {
      const local = localPath(value);
      if (local === undefined) continue;
      const abs = resolve(dirname(source), local);
      if (!isPathInside(root, abs)) continue;
      const candidate = candidateByKey.get(keyOf(abs, caseSensitive));
      if (candidate === undefined) continue;
      const set = hits.get(candidate);
      if (set === undefined) hits.set(candidate, new Set([source]));
      else set.add(source);
    }
  }

  const out = new Map<string, string[]>();
  for (const candidate of [...hits.keys()].sort(byCode)) {
    out.set(candidate, [...hits.get(candidate)!].sort(byCode));
  }
  return out;
}
