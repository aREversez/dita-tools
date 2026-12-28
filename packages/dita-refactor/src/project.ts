// The files of the project, read once: every file the crawl opened that can hold a reference, plus any file the
// caller adds (the files of a renamed folder, which the maps may not reach). A file nothing in the project reads
// is not part of what a repair here has to keep valid.
//
// The crawl and the words of the root warning are the tool's own (each tool resolves its scope and runs its crawl
// its own way), so the tool hands them in, as `fitRoot` of dita-project takes its `resolveScope` and `crawlProject`.

import { isPathInside, type CrawlResult, type DitavalFilter } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { decodedWithoutLoss, exactExists, reportPath, type Boundary, type GuessableScope } from 'dita-project';
import type { SourceText } from './edits';
import { byCode } from './order';

/** The files a reference can be written in; a PNG has nothing to rewrite. */
export const REFERENCE_EXTENSIONS = new Set(['.dita', '.ditamap', '.bookmap', '.xml']);

/** What a run is told about where to look. A tool's own scope has this shape and may carry more. */
export interface RefactorScope extends GuessableScope {
  /** Absolute. */
  root: string;
  /** The maps to start from, absolute, each with the DITAVAL it is read under, if any. */
  entries: Array<{ map: string; ditaval?: string }>;
  /** The config file the run read, and every path in it: a rename says when it moves a file the config names. */
  config?: { file: string; paths: Array<{ key: string; path: string }> };
}

/** What a tool's crawl hands back; the tool may hand back more. */
export interface ProjectCrawl {
  crawl: CrawlResult;
  /** The host the crawl read through; whatever reads more uses it, so the same limit holds. */
  host: Boundary['host'];
  /** What the crawl tried to read outside the root and was refused; absolute paths. */
  refused: string[];
  /** The DITAVAL of the run, as the crawl applied it; undefined when the run has none. */
  filter?: DitavalFilter;
}

/** What the tool brings: its crawl, and the warning for a root that was guessed, in its own words. */
export interface RefactorTools<Scope extends RefactorScope> {
  crawlProject(scope: Scope): Promise<ProjectCrawl>;
  rootNote(scope: Scope, refused: readonly string[]): string[];
}

/** How many of the refused files a warning names; the rest are counted. */
const NAMED_REFUSED = 3;

/** The warning for files the maps name outside the root: they were not read, so their references are left alone. */
function refusedNote(root: string, refused: readonly string[]): string {
  const names = refused.map((p) => reportPath(root, p)).sort(byCode);
  const one = names.length === 1;
  const more = names.length - NAMED_REFUSED;
  const listed = names.slice(0, NAMED_REFUSED).join(', ') + (more > 0 ? `, and ${more} more` : '');
  const subject = one ? '1 file the project names lies outside the root and was not read' : `${names.length} files the project names lie outside the root and were not read`;
  return `${subject} (${listed}); references in ${one ? 'it are' : 'them are'} not checked or rewritten`;
}

export interface LoadedProject {
  /** Absolute. */
  root: string;
  /** The files that hold references, by absolute path. */
  texts: Map<string, SourceText>;
  /** What could not be read. */
  warnings: string[];
  /** A synchronous `exists` that spells names as on disk, for the broken-link probe. */
  exists: (path: string) => boolean;
  /** The DITAVAL of the run; undefined when there is none. */
  filter?: DitavalFilter;
}

export async function loadProject<Scope extends RefactorScope>(
  scope: Scope,
  tools: RefactorTools<Scope>,
  extra: readonly string[] = [],
): Promise<LoadedProject> {
  const { crawl, host, filter, refused } = await tools.crawlProject(scope);
  const exists = exactExists(scope.root);
  const warnings: string[] = [...tools.rootNote(scope, refused)];
  // A guessed root is already explained by the tool's root warning; a named or repository root is not.
  if (!scope.rootGuessed && refused.length > 0) warnings.push(refusedNote(scope.root, refused));

  const candidates = new Set<string>([...crawl.rootMaps, ...crawl.visited.values(), ...extra]);
  const texts = new Map<string, SourceText>();
  for (const path of [...candidates].sort()) {
    if (!REFERENCE_EXTENSIONS.has(nodePlatform.path.extname(path).toLowerCase())) continue;
    if (!isPathInside(scope.root, path)) continue;
    // The crawl records a reference to a file that is not there; that is a finding, not a file to read.
    if (!exists(path)) continue;
    try {
      const text = await host.readFile(path);
      // A file that is not UTF-8 was read with U+FFFD in place of its bytes. Edits computed from that text would be
      // written over the file and the bytes would be gone, so such a file is neither searched nor rewritten.
      if (!decodedWithoutLoss(text, path)) {
        warnings.push(
          `${reportPath(scope.root, path)}: is not valid UTF-8 (a GBK or UTF-16 file, perhaps), so it is neither searched for references nor rewritten; the references in it are not updated`,
        );
        continue;
      }
      // core counts offsets in the text without a byte order mark; the mark is put back when the file is written.
      const bom = text.charCodeAt(0) === 0xfeff;
      texts.set(path, { text: bom ? text.slice(1) : text, bom });
    } catch (err) {
      warnings.push(`${reportPath(scope.root, path)}: cannot be read (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  return { root: scope.root, texts, warnings, exists, filter };
}
