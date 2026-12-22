// Outside a repository a map's own folder is often not the whole project (maps/ beside topics/), and a root that
// stops there reports every topic as missing. When nothing names a root, grow it to hold the files the maps name
// and that are there.
//
// What the growth cannot reach (a file that is not there, such as a moved topic's old place) is told by the warning
// of `rootNote`.
//
// The growth needs a tool's own scope and crawl, which carry its configuration and its limits, so the tool passes
// them in (`FitRootTools`) and this holds the rule that is the same everywhere.

import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { isPathInside } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { samePath } from './paths';

/** How many times the root may grow; each pass can bring a file into view that names one still further away. */
const PASSES = 3;

/** What a call names of its project; the part of a tool's arguments that is the same in every tool. */
export interface ScopeArgs {
  /** What may be read; relative to the working folder. */
  root?: string;
  /** The maps to start from; relative to the root. */
  maps?: string[];
  /** A DITAVAL applied to every map of this call; relative to the root. */
  ditaval?: string;
  /** Set by `fitRoot` when it widened a root nothing named: the root it hands back is then still a guess. */
  rootGuessed?: boolean;
}

/** What `fitRoot` needs of a tool's scope. */
export interface FittableScope {
  /** Absolute. */
  root: string;
  /** Each with the absolute path of its map. */
  entries: { map: string }[];
}

/** The tool's own scope and crawl, which `fitRoot` runs to see what the maps name. */
export interface FitRootTools<Config extends { root?: string }, Scope extends FittableScope> {
  resolveScope(args: ScopeArgs, config: Config | undefined, cwd: string): Scope;
  /** Crawls the project with `scope.root` as the read boundary; `refused` lists the files it was kept from. */
  crawlProject(scope: Scope): Promise<{ refused: string[] }>;
}

/**
 * The nearest folder at or above `from` that holds `path`, or undefined when none does. On Windows a file on another
 * drive (or share) is held by no folder above this one, and climbing to the top of the drive never reaches it: the
 * climb has to stop there instead of asking again of the same folder. `contains` and `parent` are the file system's
 * own; they are parameters so that a test can stand in for Windows.
 */
export function ancestorHolding(
  from: string,
  path: string,
  contains: (folder: string, path: string) => boolean = isPathInside,
  parent: (folder: string) => string = dirname,
): string | undefined {
  let above = from;
  while (!contains(above, path)) {
    const next = parent(above);
    if (next === above) return undefined;
    above = next;
  }
  return above;
}

/** A disk or a home folder is not a project. */
const tooWide = (folder: string): boolean => dirname(folder) === folder || samePath(folder, homedir(), nodePlatform.path.caseSensitive);

export async function fitRoot<Config extends { root?: string }, Scope extends FittableScope>(
  args: ScopeArgs,
  config: Config | undefined,
  cwd: string,
  tools: FitRootTools<Config, Scope>,
): Promise<ScopeArgs> {
  if (args.root !== undefined || config?.root !== undefined) return args;
  let scope: Scope;
  try {
    scope = tools.resolveScope(args, config, cwd);
  } catch {
    return args; // the tool reports this in its own words
  }
  if (existsSync(join(scope.root, '.git'))) return args;

  let root = scope.root;
  for (let pass = 0; pass < PASSES; pass++) {
    const { refused } = await tools.crawlProject({ ...scope, root });
    let wider = root;
    for (const path of refused.filter((p) => existsSync(p))) {
      const above = ancestorHolding(wider, path);
      if (above !== undefined && !tooWide(above)) wider = above;
    }
    if (wider === root) break;
    root = wider;
  }
  if (root === scope.root) return args;
  // Relative paths of the call were read from the old root; make them absolute before the root moves.
  return {
    root,
    rootGuessed: true,
    maps: args.maps === undefined ? undefined : scope.entries.map((e) => e.map),
    ditaval: args.ditaval === undefined ? undefined : resolve(scope.root, args.ditaval),
  };
}
