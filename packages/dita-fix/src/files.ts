// The files under a folder, by name, for the two things that need them: the index a broken link is looked up in,
// and the files inside a folder that is renamed.

import { readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Folders that are never part of a project's content. */
const SKIPPED_FOLDERS = new Set(['node_modules', '.git']);

/** Far above what a documentation repository holds; the same figure core uses for its own file index. */
export const MAX_INDEXED_FILES = 100000;

export interface FileList {
  /** Absolute paths. */
  paths: string[];
  /** False when the walk stopped at the cap, so a name found once is not known to exist once. */
  complete: boolean;
}

/**
 * Every file under `dir`, sorted by path. Symbolic links are not followed and not listed: a link can lead
 * out of the root, and the read boundary is what keeps a run inside it.
 */
export function walkFiles(dir: string, cap = MAX_INDEXED_FILES): FileList {
  const paths: string[] = [];
  let complete = true;
  const visit = (current: string): void => {
    if (!complete) return;
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return; // a folder that cannot be listed holds nothing this run can use
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_FOLDERS.has(entry.name)) visit(full);
      } else if (entry.isFile()) {
        if (paths.length >= cap) {
          complete = false;
          return;
        }
        paths.push(full);
      }
    }
  };
  visit(dir);
  return { paths, complete };
}
