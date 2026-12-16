// Outside a repository a map's own folder is often not the whole project (maps/ beside topics/), and a root that
// stops there reports every topic as missing. When nothing names a root, grow it to hold the files the maps name
// and that are there. What the growth cannot reach (a file that is not there, such as a moved topic's old place) is
// told by the warning of rootNote.
//
// Same code as packages/dita-fix/src/fitRoot.ts; see root.ts on why it is copied.

import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { isPathInside } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import type { Config } from './config';
import { crawlProject } from './crawl';
import { samePath } from './paths';
import { resolveScope, type Scope, type ScopeArgs } from './project';

/** How many times the root may grow; each pass can bring a file into view that names one still further away. */
const PASSES = 3;

/** A disk or a home folder is not a project. */
const tooWide = (folder: string): boolean => dirname(folder) === folder || samePath(folder, homedir(), nodePlatform.path.caseSensitive);

export async function fitRoot(args: ScopeArgs, config: Config | undefined, cwd: string): Promise<ScopeArgs> {
  if (args.root !== undefined || config?.root !== undefined) return args;
  let scope: Scope;
  try {
    scope = resolveScope(args, config, cwd);
  } catch {
    return args; // the tool reports this in its own words
  }
  if (existsSync(join(scope.root, '.git'))) return args;

  let root = scope.root;
  for (let pass = 0; pass < PASSES; pass++) {
    const { refused } = await crawlProject({ ...scope, root });
    let wider = root;
    for (const path of refused.filter((p) => existsSync(p))) {
      let above = wider;
      while (!isPathInside(above, path)) above = dirname(above);
      if (!tooWide(above)) wider = above;
    }
    if (wider === root) break;
    root = wider;
  }
  if (root === scope.root) return args;
  // Relative paths of the call were read from the old root; make them absolute before the root moves.
  return {
    root,
    // The root is named now, but nothing named it: the warning of rootNote must still come when a file is out of reach.
    rootGuessed: true,
    maps: args.maps === undefined ? undefined : scope.entries.map((e) => e.map),
    ditaval: args.ditaval === undefined ? undefined : resolve(scope.root, args.ditaval),
  };
}
