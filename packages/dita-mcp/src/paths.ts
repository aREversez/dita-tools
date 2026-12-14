// Paths in an answer are relative to the root and use "/", so the same answer is the same text on every machine
// and operating system, and a client can match a path to a file of the project. A path a tool is given is read
// the same way: relative to the root, with "/" or "\".

import { relative, resolve, sep } from 'node:path';

export function reportPath(root: string, absPath: string): string {
  return relative(root, absPath).split(sep).join('/');
}

/** A path inside the root, from a tool's argument: absolute, or relative to the root. */
export function insideRoot(root: string, path: string): string {
  return resolve(root, path);
}

/**
 * Whether two paths name the same file, by core's rule: backslashes become slashes, and case is ignored on a
 * file system that ignores it. Core compares its own paths this way; a path a client sends has to be compared
 * the same way to find the file it means.
 */
export function samePath(a: string, b: string, caseSensitive: boolean): boolean {
  // Slashes first: on a host where `\` is not a separator, resolve would keep it in a segment and the
  // `..` next to it would not be collapsed before the segment became a separator.
  const comparable = (p: string): string => {
    const slashed = resolve(p.replace(/\\/g, '/')).replace(/\\/g, '/');
    return caseSensitive ? slashed : slashed.toLowerCase();
  };
  return comparable(a) === comparable(b);
}
