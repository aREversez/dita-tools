// "What uses this file": the references of the crawled maps that point at it, which is core's reference graph
// read backwards. Read-only: the answer is about the project as it is on disk.

import { existsSync } from 'node:fs';
import { buildReferenceGraph, isPathInside, makeCrawlTitleResolver, type GraphEdge } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import type { Config } from './config';
import { crawlProject } from './crawl';
import { byCode } from './order';
import { pageOf, type Page } from './paging';
import { insideRoot, reportPath, samePath } from 'dita-project';
import { resolveScope, type ScopeArgs } from './project';
import { rootNote } from './rootNote';
import { withTitles } from './titles';

export interface WhereUsedArgs extends ScopeArgs {
  /** The file to ask about; relative to the root. */
  file: string;
  offset?: number;
  limit?: number;
}

export interface WhereUsedUse {
  /** The file that holds the reference, relative to the root. */
  file: string;
  /** 1-based. */
  line: number;
  /** The value as written (for a keyref: the key definition's href). */
  href: string;
  kind: GraphEdge['kind'];
  via: GraphEdge['via'];
  /** External or peer scope, or an absolute URL. */
  remote: boolean;
  /** The title of `file`, when it has one. */
  topicTitle?: string;
}

export interface WhereUsedResult {
  /** Absolute. */
  root: string;
  /** The maps that were crawled, relative to the root. */
  maps: string[];
  /** The file as asked, relative to the root. */
  file: string;
  /** Whether the file is on disk. A file that is missing can still be known, as the target of a broken reference. */
  exists: boolean;
  /** False when neither a map nor a reference names this file: "nothing uses it" is then about a file of no project here. */
  known: boolean;
  kind?: 'map' | 'topic' | 'other';
  /** True when a root map reaches the file through references. */
  reachable: boolean;
  uses: Page<WhereUsedUse>;
  /**
   * Why this answer may be incomplete: a root guessed from the map kept the crawl from files the project names.
   * Absent when there is nothing to say.
   */
  warnings?: string[];
}

export async function whereUsed(args: WhereUsedArgs, config: Config | undefined, cwd: string): Promise<WhereUsedResult> {
  const scope = resolveScope(args, config, cwd);
  const target = insideRoot(scope.root, args.file);
  if (!isPathInside(scope.root, target)) throw new Error(`${args.file} is outside the root ${scope.root}`);

  const { crawl, refused } = await crawlProject(scope);
  const caseSensitive = nodePlatform.path.caseSensitive;
  const graph = buildReferenceGraph(crawl, caseSensitive);

  const known = [...graph.files.values()].find((f) => samePath(f.path, target, caseSensitive));
  const reachable = [...graph.reachableFrom(crawl.rootMaps)].some((p) => samePath(p, target, caseSensitive));
  const uses = graph
    .referencedBy(target)
    .map((e): WhereUsedUse => ({ file: reportPath(scope.root, e.from), line: e.line, href: e.href, kind: e.kind, via: e.via, remote: e.remote }))
    .sort((a, b) => byCode(a.file, b.file) || a.line - b.line || byCode(a.href, b.href));

  const page = pageOf(uses, args.offset, args.limit);
  const titleOf = makeCrawlTitleResolver(crawl);
  const items = await withTitles(scope.root, page.items, (u) => u.file, () => titleOf);

  const result: WhereUsedResult = {
    root: scope.root,
    maps: [...new Set(scope.entries.map((e) => reportPath(scope.root, e.map)))],
    file: reportPath(scope.root, target),
    exists: existsSync(target),
    known: known !== undefined,
    reachable,
    uses: { ...page, items },
  };
  if (known !== undefined) result.kind = known.kind;
  const warnings = rootNote(scope, refused);
  if (warnings.length > 0) result.warnings = warnings;
  return result;
}
