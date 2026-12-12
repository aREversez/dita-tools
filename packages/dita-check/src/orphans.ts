// Files nobody reaches. The completeness checks of core start from the maps and see what they reach, so a
// topic that no map lists and nothing links to is invisible to them: it never builds, and nobody notices that
// it went stale. This looks for those files in the folders under the root.

import { readdirSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import type { Finding } from './check';
import { reportPath } from './paths';

export interface OrphanOptions {
  /** Absolute. A file, or a folder with everything under it, that is allowed to be unreferenced. */
  ignore: string[];
}

export const ORPHAN_CATEGORY = 'unreferenced-file';

/** Folders that are never searched: their files are not the project's own. */
const SKIPPED_FOLDERS = new Set(['node_modules']);

// A file system that ignores case reaches `A.dita` with `a.dita`; core reports the difference on its own.
const fold = (path: string): string => (process.platform === 'win32' || process.platform === 'darwin' ? path.toLowerCase() : path);

const isInside = (parent: string, path: string): boolean => path === parent || path.startsWith(parent.endsWith(sep) ? parent : parent + sep);

/** Every `.dita` file under `dir`, without folders that start with a dot, `node_modules`, or links. */
function ditaFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!entry.name.startsWith('.') && !SKIPPED_FOLDERS.has(entry.name)) ditaFiles(path, out);
    } else if (entry.isFile() && /\.dita$/i.test(entry.name)) {
      out.push(path);
    }
  }
  return out;
}

/**
 * The `.dita` files under `root` that are not in `reached` (absolute paths of what the crawl opened) and not
 * under an ignored path. Ordered by path.
 */
export function findOrphans(root: string, reached: Iterable<string>, options: OrphanOptions): Finding[] {
  const seen = new Set<string>();
  for (const path of reached) seen.add(fold(resolve(path)));
  const ignored = options.ignore.map((p) => fold(resolve(p)));
  const found: Finding[] = [];
  for (const path of ditaFiles(root)) {
    const key = fold(path);
    if (seen.has(key) || ignored.some((i) => isInside(i, key))) continue;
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
