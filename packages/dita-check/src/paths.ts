// Paths in a report are relative to the root and use "/", so the same report is the same text on every
// machine and operating system, and a CI system can match a path to a file of the repository.

import { relative, sep } from 'node:path';

export function reportPath(root: string, absPath: string): string {
  return relative(root, absPath).split(sep).join('/');
}
