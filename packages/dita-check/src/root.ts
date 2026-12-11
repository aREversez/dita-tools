import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * The folder the analysis may read from when the caller names none: the nearest folder above the map that
 * holds a `.git` (a folder, or the file a worktree or a submodule has), or the map's own folder when the map
 * is not in a repository.
 */
export function findRoot(mapAbs: string): string {
  const start = dirname(mapAbs);
  for (let dir = start; ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return dir;
    if (dirname(dir) === dir) return start;
  }
}
