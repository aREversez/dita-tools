// One crawl of the project, under the read boundary. The run is one command, so there is no queue here: the
// read roots of core are process-wide state, set for the crawl and cleared after it.
//
// Same crawl as packages/dita-mcp/src/crawl.ts, without the queue that a server needs for concurrent calls.

import { analysisHostFromFileSystem, crawlMaps, setReadRoots, type CrawlResult, type DitavalFilter } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { readCrawlFilter } from './ditaval';
import { asOnDisk, exactCase } from './exactCase';
import type { Scope } from './scope';
import { enforceRoots, type Boundary } from './readBoundary';

export interface ProjectCrawl {
  crawl: CrawlResult;
  /** The host the crawl read through; whatever reads more uses it, so the same limit holds. */
  host: Boundary['host'];
  /** What the crawl tried to read outside the root and was refused; absolute paths. */
  refused: string[];
  /** The DITAVAL of the run, as the crawl applied it; undefined when the run has none. */
  filter?: DitavalFilter;
}

/**
 * Every map of the scope at once, under the scope's DITAVAL when there is one. Maps under different DITAVAL
 * files cannot share a crawl, so a scope that mixes them is refused rather than repaired for one of the two sets
 * of content.
 */
export async function crawlProject(scope: Scope): Promise<ProjectCrawl> {
  const ditavals = [...new Set(scope.entries.map((e) => e.ditaval).filter((d): d is string => d !== undefined))];
  if (ditavals.length > 1) {
    throw new Error(`the maps use different DITAVAL files (${ditavals.join(', ')}); a run takes one, so name maps that share it`);
  }
  const ditaval = ditavals[0] === undefined ? undefined : asOnDisk(scope.root, ditavals[0], ditavals[0]);
  const maps = scope.entries.map((e) => asOnDisk(scope.root, e.map, e.map));
  const filters = new Map<string, DitavalFilter>();
  if (ditaval !== undefined) filters.set(ditaval, readCrawlFilter(ditaval));
  const boundary = enforceRoots(exactCase(analysisHostFromFileSystem(nodePlatform), scope.root), [scope.root]);

  setReadRoots([scope.root]);
  try {
    const crawl = await crawlMaps(maps, boundary.host, { filter: ditaval === undefined ? undefined : filters.get(ditaval) });
    return { crawl, host: boundary.host, refused: boundary.refused(), filter: ditaval === undefined ? undefined : filters.get(ditaval) };
  } finally {
    setReadRoots(undefined);
  }
}
