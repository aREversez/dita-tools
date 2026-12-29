// Keyword search over the text of the project as a reader meets it (conrefs and keys filled in, the DITAVAL applied),
// with `dita-search`. Read-only.
//
// The index is built on the first call and kept. What makes it stale is not tracked: a change to a shared snippet or a
// key map changes the text of other topics, so "read only the file that changed" would be wrong. Before each call the
// size and the modification time of every file that can hold DITA under the root are compared with what they were when
// the index was built, and any difference builds it again, whole. The result says when the index was built.

import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { extname } from 'node:path';
import { buildSearchIndex, type Built } from 'dita-search';
import { walkFiles } from 'dita-refactor';
import { reportPath } from 'dita-project';
import type { Hit } from 'dita-search';
import type { Config } from './config';
import { exclusive } from './exclusive';
import { pageOfSlice, type Page } from './paging';
import { resolveScope, type Scope, type ScopeArgs } from './project';

/** What can hold the text of a project, or change it: topics, maps and the DITAVAL that filters them. */
const WATCHED = new Set(['.dita', '.xml', '.ditamap', '.bookmap', '.ditaval']);
/** Indexes kept at once, one for each project or DITAVAL asked about lately. */
const KEPT = 4;

export interface SearchArgs extends ScopeArgs {
  query: string;
  /** Only files whose path starts with this, relative to the root. */
  in?: string;
  kind?: 'prose' | 'code';
  /** Only text in this language (`en` matches `en-US`); text that names none is taken to be in it when the project is read. */
  lang?: string;
  offset?: number;
  limit?: number;
}

export interface SearchResult {
  /** Absolute. */
  root: string;
  /** The maps that were read, relative to the root. */
  maps: string[];
  /** The dita-check.json in effect, absolute; `null` when there is none. */
  config: string | null;
  /** The DITAVAL each map was read with, relative to the root; `null` for a map that was not filtered. */
  filters: Array<{ map: string; ditaval: string | null }>;
  /** When the index the hits come from was built, as an ISO time. */
  builtAt: string;
  /** True when this call built it: a first call, or a file had changed since the one before. */
  rebuilt: boolean;
  /** How many blocks of text the index holds. */
  blocks: number;
  hits: Page<Hit>;
  /** Topics that could not be read: their text is not in the index, so the answer is not about the whole project. Absent when there are none. */
  notRead?: string[];
  /** Why this answer may be incomplete or surprising. Absent when there is nothing to say. */
  warnings?: string[];
}

interface Kept {
  signature: string | undefined;
  built: Promise<{ built: Built; builtAt: string }>;
}

/** What the files under `root` were, as one string; `undefined` when there are too many to watch, so that nothing is trusted. */
export function signatureOf(root: string): string | undefined {
  const files = walkFiles(root);
  if (!files.complete) return undefined;
  const hash = createHash('sha1');
  for (const path of files.paths) {
    if (!WATCHED.has(extname(path).toLowerCase())) continue;
    try {
      const stat = statSync(path);
      hash.update(`${path}\0${stat.size}\0${stat.mtimeMs}\n`);
    } catch {
      // gone since the walk: the next call sees that it is not there
    }
  }
  // A folder that could not be listed is a part of the project that cannot be watched either.
  for (const folder of files.unreadable) hash.update(`unreadable\0${folder.folder}\n`);
  return hash.digest('hex');
}

/** The indexes of one server. */
export class SearchIndexes {
  private readonly kept = new Map<string, Kept>();

  /** The index of what `scope` names, built again when a file under its root differs from what it was. */
  async of(scope: Scope, lang: string | undefined): Promise<{ built: Built; builtAt: string; rebuilt: boolean }> {
    const key = JSON.stringify([scope.root, scope.entries.map((e) => [e.map, e.ditaval ?? null]), lang ?? null]);
    const signature = signatureOf(scope.root);
    const have = this.kept.get(key);
    if (have !== undefined && signature !== undefined && have.signature === signature) {
      return { ...(await have.built), rebuilt: false };
    }
    // The read roots of core are process-wide; one build at a time keeps two projects from seeing each other's.
    const built = exclusive(async () => ({ built: await buildSearchIndex(scope, { lang }), builtAt: new Date().toISOString() }));
    const fresh: Kept = { signature, built };
    this.kept.delete(key);
    this.kept.set(key, fresh);
    while (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value as string);
    try {
      return { ...(await built), rebuilt: true };
    } catch (err) {
      if (this.kept.get(key) === fresh) this.kept.delete(key);
      throw err;
    }
  }
}

export async function search(args: SearchArgs, config: Config | undefined, cwd: string, indexes: SearchIndexes): Promise<SearchResult> {
  const scope = resolveScope(args, config, cwd);
  const { built, builtAt, rebuilt } = await indexes.of(scope, args.lang);
  const { total, hits } = built.index.query(args.query, { in: args.in, kind: args.kind, lang: args.lang, offset: args.offset, limit: args.limit });

  const result: SearchResult = {
    root: scope.root,
    maps: [...new Set(scope.entries.map((e) => reportPath(scope.root, e.map)))],
    config: config?.file ?? null,
    filters: scope.entries.map((e) => ({ map: reportPath(scope.root, e.map), ditaval: e.ditaval === undefined ? null : reportPath(scope.root, e.ditaval) })),
    builtAt,
    rebuilt,
    blocks: built.index.size,
    hits: pageOfSlice(hits, total, args.offset, args.limit),
  };
  if (built.skipped.length > 0) result.notRead = built.skipped;
  const warnings = [...built.notes, ...built.unresolved.map((u) => `${u}`)];
  if (built.skipped.length > 0) warnings.unshift(`${built.skipped.length} topic${built.skipped.length === 1 ? '' : 's'} could not be read, so their text is not searched`);
  if (warnings.length > 0) result.warnings = warnings;
  return result;
}
