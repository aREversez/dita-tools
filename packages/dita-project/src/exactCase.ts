// Make every system read a file name the way Linux does. Windows and macOS open `Intro.dita` for a reference to
// `intro.dita`, so there the check found the file, read it, and reported less than the same project gets in a
// Linux CI job: no missing topic, no unreferenced file, and a baseline written there was short of findings.
//
// Only the part of a path below the root is compared. What is above it is not part of the project, and its
// spelling is whatever the person typed to get there.

import { existsSync, readdirSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, normalize, relative, sep } from 'node:path';
import type { AnalysisHost } from '@dita-viewer/core';

/** The names of `path` below `root`, or undefined when it is not below it (the read boundary deals with that). */
function namesBelow(root: string, path: string): string[] | undefined {
  const rel = relative(root, path);
  if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return undefined;
  return rel.split(sep);
}

/**
 * `host` with names that must be spelled as they are on disk: a file or folder written in another case does not
 * exist and cannot be read, and paths that differ only in case are different paths.
 */
export function exactCase(host: AnalysisHost, root: string): AnalysisHost {
  const listings = new Map<string, Promise<Set<string> | undefined>>();
  const namesIn = (dir: string): Promise<Set<string> | undefined> => {
    let names = listings.get(dir);
    if (!names) {
      names = (async () => {
        const entries = await host.readDir?.(dir);
        return entries && new Set(entries);
      })();
      listings.set(dir, names);
    }
    return names;
  };

  const spelledAsOnDisk = async (path: string): Promise<boolean> => {
    const names = namesBelow(root, path);
    if (!names) return true;
    let dir = path;
    for (let i = names.length - 1; i >= 0; i--) {
      dir = dirname(dir);
      const found = await namesIn(dir);
      // A folder that cannot be listed cannot be compared: leave the answer to the host.
      if (found && !found.has(names[i])) return false;
    }
    return true;
  };

  const strict: AnalysisHost = {
    ...host,
    path: { ...host.path, caseSensitive: true },
    readFile: async (path) => {
      if (!(await spelledAsOnDisk(path))) throw new Error(`no such file: ${path}`);
      return host.readFile(path);
    },
    exists: async (path) => (await spelledAsOnDisk(path)) && host.exists(path),
  };
  if (host.isDirectory) {
    const isDirectory = host.isDirectory.bind(host);
    strict.isDirectory = async (path) => (await spelledAsOnDisk(path)) && isDirectory(path);
  }
  if (host.readDir) {
    const readDir = host.readDir.bind(host);
    strict.readDir = async (path) => ((await spelledAsOnDisk(path)) ? readDir(path) : undefined);
  }
  if (host.listDir) {
    const listDir = host.listDir.bind(host);
    strict.listDir = async (path) => ((await spelledAsOnDisk(path)) ? listDir(path) : undefined);
  }
  return strict;
}

/**
 * The path of a map or DITAVAL a caller named, spelled as on disk. A name written in another case is an error, as
 * it is on Linux; a folder above it that was only typed differently (the current folder) is put right.
 */
export function asOnDisk(root: string, given: string, path: string): string {
  const names = namesBelow(root, path);
  if (!names) return path;
  let dir = path;
  for (let i = 0; i < names.length; i++) dir = dirname(dir);
  const onDisk: string[] = [];
  for (const name of names) {
    const entries = readdirSync(dir);
    const actual = entries.includes(name) ? name : (entries.find((e) => e.toLowerCase() === name.toLowerCase()) ?? name);
    onDisk.push(actual);
    dir = join(dir, actual);
  }
  const typed = normalize(given).split(sep).filter((part) => part !== '' && part !== '.' && part !== '..');
  for (let i = 1; i <= Math.min(typed.length, onDisk.length); i++) {
    const written = typed[typed.length - i];
    const actual = onDisk[onDisk.length - i];
    if (written !== actual && written.toLowerCase() === actual.toLowerCase()) {
      throw new Error(`${given}: no such file; the name on disk is "${actual}"`);
    }
  }
  return dir;
}

/**
 * A synchronous `exists` that spells names as `exactCase` does: a file whose name differs in case from the one
 * asked for does not exist. `findBrokenRefs` takes a synchronous probe, and without this a reference written in the
 * wrong case would pass on Windows and macOS and be reported broken on Linux, where it breaks a build.
 */
export function exactExists(root: string): (path: string) => boolean {
  const listings = new Map<string, Set<string> | undefined>();
  const namesIn = (dir: string): Set<string> | undefined => {
    if (!listings.has(dir)) {
      try {
        listings.set(dir, new Set(readdirSync(dir)));
      } catch {
        listings.set(dir, undefined);
      }
    }
    return listings.get(dir);
  };
  return (path) => {
    if (!existsSync(path)) return false;
    const names = namesBelow(root, path);
    if (!names) return true;
    let dir = path;
    for (let i = names.length - 1; i >= 0; i--) {
      dir = dirname(dir);
      const found = namesIn(dir);
      if (found && !found.has(names[i])) return false;
    }
    return true;
  };
}

/**
 * The spelling the folder uses for `path`, when the file name is listed in another case; `path` itself when it
 * is spelled as on disk, when the folder lists no such name, or when the folder cannot be read. A name the folder
 * does list is still compared exactly, as `asOnDisk` does; this is for choosing between two spellings of one file
 * that a caller gave together, without guessing at a name that is not there.
 */
export function spellingOnDisk(path: string): string {
  const dir = dirname(path);
  const name = basename(path);
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return path;
  }
  if (entries.includes(name)) return path;
  const actual = entries.find((entry) => entry.toLowerCase() === name.toLowerCase());
  return actual === undefined ? path : join(dir, actual);
}
