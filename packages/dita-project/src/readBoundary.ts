// Keep an analysis inside a folder. A map can name a topic with `../../elsewhere/topic.dita`; without a limit
// the crawl follows it and reports on files that are not part of the project, or reads whatever a build
// machine happens to have next to the repository. A tool that is asked about a file also must not answer about
// anything outside the root.
//
// `setReadRoots` of @dita-viewer/core limits the readers of the renderers and the reference resolvers, but
// not the crawl behind the completeness checks (core 1.3.0), so the limit is also put on the host the crawl
// reads through. `isPathInside` follows symbolic links, so a link inside the root that points outside it is
// refused too.

import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { isPathInside, type AnalysisHost } from '@dita-viewer/core';

export interface Boundary {
  host: AnalysisHost;
  /** Every file the analysis tried to read or find and was refused, in the order first asked. Folders are refused too, but not listed. */
  refused(): string[];
}

/**
 * `host` restricted to `roots`. A file outside them cannot be read and does not exist, a folder outside them
 * cannot be listed. "Does not exist" is on purpose: the reference to it then shows up as a broken reference
 * at the place that names it, instead of the file being skipped without a word.
 */
export function enforceRoots(host: AnalysisHost, roots: readonly string[]): Boundary {
  const absRoots = roots.map((r) => resolve(r));
  const refused = new Set<string>();

  // `isPathInside` follows links only for a path that exists. A file that is not there (a broken reference, a link
  // to nowhere) keeps the spelling it was asked for, and when the root is reached through a link (macOS: /tmp and
  // /var) that spelling is "outside" the root it is in. Such a file is judged by the folder it would be in.
  const nearestExisting = (path: string): string => {
    let at = resolve(path);
    for (let up = dirname(at); !existsSync(at) && up !== at; up = dirname(at)) at = up;
    return at;
  };
  const isInside = (root: string, path: string): boolean =>
    isPathInside(root, path) || (!existsSync(path) && isPathInside(root, nearestExisting(path)));

  const isAllowed = (path: string): boolean => absRoots.some((r) => isInside(r, path));

  // A file the project asked for: a refusal is recorded, so the answer can say what was left unread.
  const allowedFile = (path: string): boolean => {
    const ok = isAllowed(path);
    if (!ok) refused.add(path);
    return ok;
  };

  const guarded: AnalysisHost = {
    ...host,
    readFile: async (path) => {
      if (!allowedFile(path)) throw new Error(`outside the read root: ${path}`);
      return host.readFile(path);
    },
    exists: async (path) => allowedFile(path) && host.exists(path),
  };
  if (host.isDirectory) {
    const isDirectory = host.isDirectory.bind(host);
    guarded.isDirectory = async (path) => isAllowed(path) && isDirectory(path);
  }
  if (host.readDir) {
    const readDir = host.readDir.bind(host);
    guarded.readDir = async (path) => (isAllowed(path) ? readDir(path) : undefined);
  }
  if (host.listDir) {
    const listDir = host.listDir.bind(host);
    guarded.listDir = async (path) => (isAllowed(path) ? listDir(path) : undefined);
  }
  return { host: guarded, refused: () => [...refused] };
}
