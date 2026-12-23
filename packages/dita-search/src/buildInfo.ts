// What built an index: the versions of the packages that decide its content, and when. The one part of the saved form
// that reads files (the packages' own `package.json`), so it is here and not in `searchIndex.ts`.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { IndexBuild } from './searchIndex';

/**
 * The version of the package that `from` is a file of. Found by walking up, because `@dita-viewer/core` does not export
 * its `package.json`.
 */
function versionAbove(from: string, name: string): string {
  for (let dir = dirname(from); ; dir = dirname(dir)) {
    const file = join(dir, 'package.json');
    if (existsSync(file)) {
      const pkg = JSON.parse(readFileSync(file, 'utf8')) as { name?: unknown; version?: unknown };
      if (pkg.name === name) return String(pkg.version);
    }
    if (dirname(dir) === dir) return 'unknown';
  }
}

export function buildInfo(): IndexBuild {
  const text = require.resolve('dita-text');
  return {
    search: versionAbove(__filename, 'dita-search'),
    text: versionAbove(text, 'dita-text'),
    // The copy `dita-text` reads with, which is the one that decides the text.
    core: versionAbove(require.resolve('@dita-viewer/core', { paths: [dirname(text)] }), '@dita-viewer/core'),
    at: new Date().toISOString(),
  };
}
