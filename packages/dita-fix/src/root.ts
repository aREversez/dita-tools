// The folder the analysis may read from when the caller names none: the nearest folder above the map that
// holds a `.git` (a folder, or the file a worktree or a submodule has), or the map's own folder when the map
// is not in a repository.
//
// Same rule in dita-check, dita-fix, dita-mcp and dita-text (src/root.ts); the copies are kept in step by hand
// until the project loading is shared (roadmap: the search and RAG tools need it too). A test in
// packages/dita-check/test/syncedCopies.test.ts fails when they drift.

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function findRoot(mapAbs: string): string {
  const start = dirname(mapAbs);
  for (let dir = start; ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return dir;
    if (dirname(dir) === dir) return start;
  }
}
