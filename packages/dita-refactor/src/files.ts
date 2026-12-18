// The files under a folder, by name, for the two things that need them: the index a broken link is looked up in,
// and the files inside a folder that is renamed.

import { readdirSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

/** Folders that are never part of a project's content. */
const SKIPPED_FOLDERS = new Set(['node_modules', '.git']);

/**
 * Folders at the top of the root that hold what a build wrote (DITA-OT's `out` and `temp`, and the usual `dist` and
 * `build`), not what a person maintains. A file found only there is not the file a broken reference was meant for.
 * Only the top of the root is looked at, so a topic folder that happens to be called `build` further down stays.
 */
export const OUTPUT_FOLDERS: ReadonlySet<string> = new Set(['out', 'dist', 'build', 'temp']);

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
 * out of the root, and the read boundary is what keeps a run inside it. `skipAtTop` names folders directly under
 * `dir` that are left out too.
 */
export function walkFiles(dir: string, cap = MAX_INDEXED_FILES, skipAtTop: ReadonlySet<string> = new Set()): FileList {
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
        if (!SKIPPED_FOLDERS.has(entry.name) && !(current === dir && skipAtTop.has(entry.name))) visit(full);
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

/** Whether two paths name one entry on this file system: a rename that only changes case, where case is ignored. */
export function sameEntry(a: string, b: string): boolean {
  try {
    const x = statSync(a);
    const y = statSync(b);
    return x.ino !== 0 && x.ino === y.ino && x.dev === y.dev;
  } catch {
    return false;
  }
}

/**
 * Whether moving `from` to `to` only changes the spelling of one entry: both paths name the same entry, and the
 * folder of `to` does not list the new spelling. A second name for the same file (a hard link) is listed, so it
 * is a name that is taken, not a rename to make.
 */
export function isCaseOnlyRename(from: string, to: string): boolean {
  if (!sameEntry(from, to)) return false;
  try {
    return !readdirSync(dirname(to)).includes(basename(to));
  } catch {
    return false;
  }
}
