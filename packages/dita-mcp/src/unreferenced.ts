// Files no map, and no topic those maps reach, refers to: core's Find Unreferenced Resources, which is the
// question "what can I delete, and what did the build forget to include?".

import { existsSync, statSync } from 'node:fs';
import {
  analysisHostFromFileSystem,
  findUnreferencedResources,
  isPathInside,
  setReadRoots,
  type UnreferencedFilters,
} from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import type { Config } from './config';
import { exclusive } from './exclusive';
import { byCode } from './order';
import { scanOutsideReferences } from './outsideRefs';
import { pageOf, type Page } from './paging';
import { asOnDisk, enforceRoots, exactCase, insideRoot, reportPath, titleAdder } from 'dita-project';
import { resolveScope, type ScopeArgs } from './project';
import { rootNote } from './rootNote';

/**
 * Core's defaults for the filters -- its `DEFAULT_UNREFERENCED_FILTERS`, which the package does not export. The
 * search is Oxygen's Find Unreferenced Resources, so the defaults are its: editor droppings and DITAVAL files
 * are not candidates, and neither are version-control folders.
 */
const DEFAULT_FILTERS: UnreferencedFilters = {
  includeFiles: '*',
  excludeFiles: '.DS_Store,.gitignore,.hgignore,*.ditaval,*.xpr',
  excludeFolders: 'CVS,.svn,_svn,.git,.hg,temp,out',
};

export interface UnreferencedArgs extends ScopeArgs {
  /** The folders to look in, relative to the root. Default: the root itself. */
  folders?: string[];
  /** File name patterns to keep, comma-separated, with * and ?. Default: every file. */
  include?: string;
  /** File name patterns to leave out. Default: core's (`.DS_Store,.gitignore,.hgignore,*.ditaval,*.xpr`). */
  exclude?: string;
  /** Folder name patterns not to descend into. Default: core's (`CVS,.svn,_svn,.git,.hg,temp,out`). */
  excludeFolders?: string;
  offset?: number;
  limit?: number;
}

export interface ReferencedOutsideDita {
  /** Relative to the root. */
  file: string;
  /** The CSS, .opt and HTML files under the root that name it, relative to the root, sorted. */
  referencedBy: string[];
}

export interface UnreferencedResult {
  /** Absolute. */
  root: string;
  /** The maps that were crawled, relative to the root. */
  maps: string[];
  /** The folders that were searched, relative to the root. */
  folders: string[];
  /** Files considered, after the filters. */
  scanned: number;
  /** Relative to the root, sorted. */
  unreferenced: Page<string>;
  /**
   * Files no map reaches, but a CSS url(), an Oxygen .opt resource or an HTML src/href under the root names;
   * not safe to delete. Paged with the same offset and limit as `unreferenced`.
   */
  referencedOutsideDita: Page<ReferencedOutsideDita>;
  /** Path to title, for the files of this page that have one; absent when none has. */
  topicTitles?: Record<string, string>;
  /** What the analysis tried to read outside the root and was refused, relative to the root. */
  refused: string[];
  /** What this search could not take into account. */
  warnings: string[];
}

export async function findUnreferenced(args: UnreferencedArgs, config: Config | undefined, cwd: string): Promise<UnreferencedResult> {
  const scope = resolveScope(args, config, cwd);
  const folders = (args.folders ?? ['.']).map((folder) => insideRoot(scope.root, folder));
  for (const folder of folders) {
    if (!isPathInside(scope.root, folder)) throw new Error(`${reportPath(scope.root, folder)} is outside the root ${scope.root}`);
    if (!existsSync(folder)) throw new Error(`${reportPath(scope.root, folder)}: no such folder`);
    if (!statSync(folder).isDirectory()) throw new Error(`${reportPath(scope.root, folder)}: not a folder`);
  }

  const warnings: string[] = [];
  if (scope.entries.some((entry) => entry.ditaval !== undefined)) {
    warnings.push('a DITAVAL does not apply to this search: core finds unreferenced files in the crawl of the maps as they are');
  }

  const filters: UnreferencedFilters = {
    includeFiles: args.include !== undefined && args.include.trim() !== '' ? args.include : DEFAULT_FILTERS.includeFiles,
    // An exclusion may be emptied on purpose, so only a missing value falls back.
    excludeFiles: args.exclude ?? DEFAULT_FILTERS.excludeFiles,
    excludeFolders: args.excludeFolders ?? DEFAULT_FILTERS.excludeFolders,
  };
  const boundary = enforceRoots(exactCase(analysisHostFromFileSystem(nodePlatform), scope.root), [scope.root]);
  const maps = scope.entries.map((e) => asOnDisk(scope.root, e.map, e.map));

  // The read roots of core are process-wide; one search at a time keeps two projects from seeing each other's.
  const found = await exclusive(async () => {
    setReadRoots([scope.root]);
    try {
      return await findUnreferencedResources({ maps, folders, filters }, boundary.host);
    } finally {
      setReadRoots(undefined);
    }
  });

  warnings.push(...rootNote(scope, boundary.refused()));

  const outside = await scanOutsideReferences({
    root: scope.root,
    host: boundary.host,
    candidates: found.unreferenced,
    excludeFolders: filters.excludeFolders,
    caseSensitive: nodePlatform.path.caseSensitive,
  });
  const unreferenced = found.unreferenced
    .filter((p) => !outside.has(p))
    .map((p) => reportPath(scope.root, p))
    .sort(byCode);
  const outsideDita = found.unreferenced
    .filter((p) => outside.has(p))
    .map((p): ReferencedOutsideDita => ({
      file: reportPath(scope.root, p),
      referencedBy: outside.get(p)!.map((source) => reportPath(scope.root, source)).sort(byCode),
    }))
    .sort((a, b) => byCode(a.file, b.file));
  const page = pageOf(unreferenced, args.offset, args.limit);
  const outsidePage = pageOf(outsideDita, args.offset, args.limit);
  // Beside the list and not in it: the items stay the paths they were.
  const titled = titleAdder(scope.root);
  const titles = page.items.flatMap((file) => {
    const { topicTitle } = titled({}, file);
    return topicTitle === undefined ? [] : [[file, topicTitle] as const];
  });

  return {
    root: scope.root,
    maps: [...new Set(scope.entries.map((e) => reportPath(scope.root, e.map)))],
    folders: folders.map((f) => reportPath(scope.root, f) || '.'),
    scanned: found.scanned,
    unreferenced: page,
    referencedOutsideDita: outsidePage,
    ...(titles.length === 0 ? {} : { topicTitles: Object.fromEntries(titles) }),
    refused: boundary.refused().map((p) => reportPath(scope.root, p)),
    warnings,
  };
}
