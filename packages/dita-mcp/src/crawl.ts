// One crawl of the project, under the read boundary, for the tools that ask about references, keys and renames.
// The completeness check crawls in groups of its own (a DITAVAL changes what the crawl keeps), so it keeps that
// code in check.ts; these tools ask about one project as it is.

import { analysisHostFromFileSystem, crawlMaps, setReadRoots, type CrawlResult, type DitavalFilter } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { asOnDisk, type Boundary, enforceRoots, exactCase, readCrawlFilter } from 'dita-project';
import { exclusive } from './exclusive';
import type { Scope } from './project';

export interface ProjectCrawl {
  /** Absolute. */
  root: string;
  /** Absolute paths, each once, in the order given. */
  maps: string[];
  crawl: CrawlResult;
  /** The host the crawl read through; a tool that reads more (a rename preview) uses it, so the same limit holds. */
  host: Boundary['host'];
  /** What the analysis tried to read outside the root and was refused. */
  refused: string[];
  /** The DITAVAL applied to every map of this crawl, if any. */
  ditaval?: string;
  /** That DITAVAL as the crawl applied it, for whatever reads the maps again. */
  filter?: DitavalFilter;
}

/**
 * The crawl the tools share: every map of the scope at once, under the scope's DITAVAL when there is one. Maps
 * under different DITAVAL files cannot share a crawl, so a scope that mixes them is refused rather than
 * silently answered about one of the two sets of content.
 */
export async function crawlProject(scope: Scope): Promise<ProjectCrawl> {
  const ditavals = [...new Set(scope.entries.map((e) => e.ditaval).filter((d): d is string => d !== undefined))];
  if (ditavals.length > 1) {
    throw new Error(`the maps use different DITAVAL files (${ditavals.join(', ')}); a crawl takes one, so name maps that share it`);
  }
  const ditaval = ditavals[0] === undefined ? undefined : asOnDisk(scope.root, ditavals[0], ditavals[0]);
  const maps = scope.entries.map((e) => asOnDisk(scope.root, e.map, e.map));
  const filters = new Map<string, DitavalFilter>();
  if (ditaval !== undefined) filters.set(ditaval, readCrawlFilter(ditaval));
  const filter = ditaval === undefined ? undefined : filters.get(ditaval);
  const boundary = enforceRoots(exactCase(analysisHostFromFileSystem(nodePlatform), scope.root), [scope.root]);

  // The read roots of core are process-wide; one crawl at a time keeps two projects from seeing each other's.
  return exclusive(async () => {
    setReadRoots([scope.root]);
    try {
      const crawl = await crawlMaps(
        maps,
        boundary.host,
        { filter },
      );
      return {
        root: scope.root,
        maps: [...new Set(maps)],
        crawl,
        host: boundary.host,
        refused: boundary.refused(),
        ditaval,
        filter,
      };
    } finally {
      setReadRoots(undefined);
    }
  });
}
