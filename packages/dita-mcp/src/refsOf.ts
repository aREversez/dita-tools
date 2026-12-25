// The other direction of `where_used`: what a file points at. Before changing a file, an agent wants both -- who
// will notice this change, and what this file depends on.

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

export interface RefsOfArgs extends ScopeArgs {
  /** The file to ask about; relative to the root. */
  file: string;
  offset?: number;
  limit?: number;
}

export interface RefsOfRef {
  /** 1-based, in the file that holds the reference. */
  line: number;
  /** The value as written (for a keyref: the key definition's href). */
  href: string;
  /** The file it points at, relative to the root; absent for a same-file `#id` and for a URL. */
  to?: string;
  kind: GraphEdge['kind'];
  via: GraphEdge['via'];
  /** External or peer scope, or an absolute URL. */
  remote: boolean;
  /** The title of `to`, when it has one. */
  topicTitle?: string;
}

export interface RefsOfResult {
  /** Absolute. */
  root: string;
  /** The maps that were crawled, relative to the root. */
  maps: string[];
  /** The file as asked, relative to the root. */
  file: string;
  exists: boolean;
  /** False when the crawl never opened this file: it is not a map, a topic of the project, or a file a reference names. */
  known: boolean;
  kind?: 'map' | 'topic' | 'other';
  refs: Page<RefsOfRef>;
  /**
   * Why this answer may be incomplete: a root guessed from the map kept the crawl from files the project names.
   * Absent when there is nothing to say.
   */
  warnings?: string[];
}

export async function refsOf(args: RefsOfArgs, config: Config | undefined, cwd: string): Promise<RefsOfResult> {
  const scope = resolveScope(args, config, cwd);
  const target = insideRoot(scope.root, args.file);
  if (!isPathInside(scope.root, target)) throw new Error(`${args.file} is outside the root ${scope.root}`);

  const { crawl, refused } = await crawlProject(scope);
  const caseSensitive = nodePlatform.path.caseSensitive;
  const graph = buildReferenceGraph(crawl, caseSensitive);

  const known = [...graph.files.values()].find((f) => samePath(f.path, target, caseSensitive));
  const refs = graph.edges
    .filter((e) => samePath(e.from, target, caseSensitive))
    .map((e): RefsOfRef => {
      const ref: RefsOfRef = { line: e.line, href: e.href, kind: e.kind, via: e.via, remote: e.remote };
      if (e.to !== undefined) ref.to = reportPath(scope.root, e.to);
      return ref;
    })
    .sort((a, b) => a.line - b.line || byCode(a.to ?? '', b.to ?? '') || byCode(a.href, b.href));

  const page = pageOf(refs, args.offset, args.limit);
  const titleOf = makeCrawlTitleResolver(crawl);
  const items = await withTitles(scope.root, page.items, (r) => r.to, () => titleOf);

  const result: RefsOfResult = {
    root: scope.root,
    maps: [...new Set(scope.entries.map((e) => reportPath(scope.root, e.map)))],
    file: reportPath(scope.root, target),
    exists: existsSync(target),
    known: known !== undefined,
    refs: { ...page, items },
  };
  if (known !== undefined) result.kind = known.kind;
  const warnings = rootNote(scope, refused);
  if (warnings.length > 0) result.warnings = warnings;
  return result;
}
