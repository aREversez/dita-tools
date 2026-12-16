// The files of the project, read once: every file the crawl opened that can hold a reference, plus any file the
// caller adds (the files of a renamed folder, which the maps may not reach). A file nothing in the project reads
// is not part of what a repair here has to keep valid.

import { isPathInside, type DitavalFilter } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { crawlProject } from './crawl';
import type { SourceText } from './edits';
import { exactExists } from './exactCase';
import { reportPath } from './paths';
import { rootNote } from './rootNote';
import type { Scope } from './scope';

/** The files a reference can be written in; a PNG has nothing to rewrite. */
export const REFERENCE_EXTENSIONS = new Set(['.dita', '.ditamap', '.bookmap', '.xml']);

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

export async function loadProject(scope: Scope, extra: readonly string[] = []): Promise<LoadedProject> {
  const { crawl, host, filter, refused } = await crawlProject(scope);
  const exists = exactExists(scope.root);
  const warnings: string[] = rootNote(scope, refused);

  const candidates = new Set<string>([...crawl.rootMaps, ...crawl.visited.values(), ...extra]);
  const texts = new Map<string, SourceText>();
  for (const path of [...candidates].sort()) {
    if (!REFERENCE_EXTENSIONS.has(nodePlatform.path.extname(path).toLowerCase())) continue;
    if (!isPathInside(scope.root, path)) continue;
    // The crawl records a reference to a file that is not there; that is a finding, not a file to read.
    if (!exists(path)) continue;
    try {
      const text = await host.readFile(path);
      // core counts offsets in the text without a byte order mark; the mark is put back when the file is written.
      const bom = text.charCodeAt(0) === 0xfeff;
      texts.set(path, { text: bom ? text.slice(1) : text, bom });
    } catch (err) {
      warnings.push(`${reportPath(scope.root, path)}: cannot be read (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  return { root: scope.root, texts, warnings, exists, filter };
}
