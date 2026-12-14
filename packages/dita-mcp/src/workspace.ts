// Where a relative path of a call is looked for when nothing names a root.
//
// "Relative to the root" has no meaning before the root is known, and without --root or a root in dita-check.json
// the root is worked out from the map -- so a relative map has nothing to be relative to except the folder the
// server happens to have been started in, which is rarely the project (an editor starts it from wherever it
// likes). A client that tells the server its workspace folders (the MCP "roots" capability) has said where the
// project is: a relative path is looked for there first, then in the folder the server runs in.

import { existsSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The folders of the roots a client lists; a root that is not a `file:` URI is not a folder of this machine. */
export function foldersOfRoots(uris: string[]): string[] {
  const folders: string[] = [];
  for (const uri of uris) {
    if (!uri.startsWith('file:')) continue;
    try {
      folders.push(fileURLToPath(uri));
    } catch {
      // a file: URI this system cannot make a path of (a UNC host on Linux, say) names nothing to look in
    }
  }
  return folders;
}

/**
 * The absolute path a call means: `path` itself when it is absolute, else where it exists in the first of `bases`.
 * Throws, naming every folder it looked in, when it exists in none -- the message says what the caller can do,
 * not only where the path was wrongly taken to be. `note` says why the client's workspace folders were not among
 * the places looked in, when they were not.
 */
export function placeInBases(path: string, bases: string[], what: 'map' | 'root', note?: string): string {
  if (isAbsolute(path)) return path;
  const looked = [...new Set(bases)];
  for (const base of looked) {
    const abs = resolve(base, path);
    if (existsSync(abs)) return abs;
  }
  const where = looked.length === 0 ? 'nowhere' : looked.join(', ');
  const fix = what === 'map' ? 'pass an absolute path, or set "root" to the folder the map is relative to' : 'pass an absolute path';
  const why = note === undefined ? '' : ` (${note})`;
  throw new Error(`${path}: no such ${what === 'map' ? 'file' : 'folder'}; a relative path was looked for in ${where}${why}. To read it, ${fix}`);
}

/** Why a client's workspace folders are not known: it does not offer them, or it offered and could not list them. */
export const NO_ROOTS_CAPABILITY = 'the client does not declare the MCP roots capability; start the server with --root, or pass an absolute path';
export const rootsFailed = (err: unknown): string => `the client declares the MCP roots capability but listing its roots failed: ${err instanceof Error ? err.message : String(err)}`;
