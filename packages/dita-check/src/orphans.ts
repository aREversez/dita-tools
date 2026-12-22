// Files nobody reaches. The completeness checks of core start from the maps and see what they reach, so a
// topic that no map lists and nothing links to is invisible to them: it never builds, and nobody notices that
// it went stale. This looks for those files in the folders under the root.

import { readdirSync, type Dirent } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { Finding } from './check';
import { reportPath } from 'dita-project';

export interface OrphanOptions {
  /** Absolute. A file, or a folder with everything under it, that is allowed to be unreferenced. */
  ignore: string[];
}

export const ORPHAN_CATEGORY = 'unreferenced-file';
/** A folder the search could not read: the files in it were not looked at, so the list of orphans is not the whole of it. */
export const ORPHAN_SCAN_CATEGORY = 'orphan-scan-incomplete';

/** Lists a folder. A parameter of `findOrphans` so that a folder that cannot be read can be made in a test: a process that runs as root reads every folder. */
export type ListFolder = (dir: string) => Dirent[];

const listFolder: ListFolder = (dir) => readdirSync(dir, { withFileTypes: true });

/** Folders that are never searched: their files are not the project's own. */
const SKIPPED_FOLDERS = new Set(['node_modules']);

// Both relative to the root; the root itself is the empty string.
const isInside = (parent: string, path: string): boolean => parent === '' || path === parent || path.startsWith(parent + sep);

/**
 * Every `.dita` file under `root`, without folders that start with a dot, `node_modules`, or links; and the folders
 * that could not be read, with the error code. A folder that cannot be read does not stop the search: the files in
 * the others are still found, and the caller says which folders were left out. The root itself is different: with
 * nothing readable there is no search, so that is an error.
 */
function scan(root: string, list: ListFolder): { files: string[]; unreadable: Array<{ folder: string; code: string }> } {
  const files: string[] = [];
  const unreadable: Array<{ folder: string; code: string }> = [];
  const visit = (dir: string): void => {
    let entries: Dirent[];
    try {
      entries = list(dir);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? (err instanceof Error ? err.message : String(err));
      if (dir === root) throw new Error(`${root}: cannot be read (${code}), so no file could be checked for being unreferenced`);
      unreadable.push({ folder: dir, code });
      return;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!entry.name.startsWith('.') && !SKIPPED_FOLDERS.has(entry.name)) visit(path);
      } else if (entry.isFile() && /\.dita$/i.test(entry.name)) {
        files.push(path);
      }
    }
  };
  visit(root);
  return { files, unreadable };
}

/**
 * The `.dita` files under `root` that are not in `reached` (absolute paths of what the crawl opened) and not
 * under an ignored path. Ordered by path.
 *
 * A folder under the root that cannot be read is a warning of its own category, in the place of the files in it that
 * were not looked at, so that a list without it is not taken for the whole. One that is under an ignored path is not
 * reported: nothing in it was meant to be found. The root that cannot be read throws.
 */
export function findOrphans(root: string, reached: Iterable<string>, options: OrphanOptions, list: ListFolder = listFolder): Finding[] {
  // Names are compared as written, so that every system reports the same files: `a.dita` does not reach `A.dita`
  // (see exactCase.ts). Relative to the root, so that the spelling of the folders above it does not count.
  const key = (path: string): string => relative(root, resolve(path));
  const seen = new Set<string>();
  for (const path of reached) seen.add(key(path));
  const ignored = options.ignore.map(key);
  const found: Finding[] = [];
  const { files, unreadable } = scan(root, list);
  for (const { folder, code } of unreadable) {
    if (ignored.some((i) => isInside(i, key(folder)))) continue;
    found.push({
      file: reportPath(root, folder),
      line: 1,
      severity: 'warning',
      category: ORPHAN_SCAN_CATEGORY,
      message: `Folder could not be read (${code}): the .dita files in it were not checked for being unreferenced`,
    });
  }
  for (const path of files) {
    const name = key(path);
    if (seen.has(name) || ignored.some((i) => isInside(i, name))) continue;
    found.push({
      file: reportPath(root, path),
      line: 1,
      severity: 'warning',
      category: ORPHAN_CATEGORY,
      message: 'File is not reached from the maps that were checked: no map lists it and no reached file links to it',
    });
  }
  return found.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
}
