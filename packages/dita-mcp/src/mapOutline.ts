// What a map is made of: its navigation elements -- the topicrefs, maprefs, keydefs and the rest -- each with the
// file and line it is written at. It is how an agent finds out what is in a project it has not read yet.
//
// Core's crawl gives these flat, without the nesting of the map, so the answer is a list in crawl order (document
// order inside each map, and a referenced map where the crawl reached it), not an indented tree: the file and
// line of each say where it sits.

import type { Config } from './config';
import { crawlProject } from './crawl';
import { pageOf, type Page } from './paging';
import { reportPath } from 'dita-project';
import { resolveScope, type ScopeArgs } from './project';
import { rootNote } from './rootNote';

export interface MapOutlineArgs extends ScopeArgs {
  offset?: number;
  limit?: number;
}

export interface OutlineEntry {
  /** The map the element is written in, relative to the root. */
  file: string;
  /** 1-based. */
  line: number;
  tag: string;
  /** The target as written, when the element has one. */
  href?: string;
  /** The keys the element defines, as written in `keys`. */
  keys?: string[];
  /** The key it points at, when it points at a key instead of a file. */
  keyref?: string;
  scope?: string;
  /** True when the element carries its own navigation title, rather than taking one from its target. */
  navTitle: boolean;
}

export interface MapOutlineResult {
  /** Absolute. */
  root: string;
  /** The maps that were crawled, relative to the root. */
  maps: string[];
  /** Every navigation element of the maps and the maps they reference, in crawl order. */
  entries: Page<OutlineEntry>;
  /**
   * Why this answer may be incomplete: a root guessed from the map kept the crawl from files the project names.
   * Absent when there is nothing to say.
   */
  warnings?: string[];
}

export async function mapOutline(args: MapOutlineArgs, config: Config | undefined, cwd: string): Promise<MapOutlineResult> {
  const scope = resolveScope(args, config, cwd);
  const { crawl, refused } = await crawlProject(scope);

  // Core lists the navigation elements and the key definitions apart, with no element id to join them, so they
  // are matched on what both record. Elements that agree on all of it (two on one line) cannot be told apart:
  // their keys are left out and the answer says so, rather than giving one element the keys of another.
  const elementOf = (file: string, line: number, href: string | undefined, keyref: string | undefined) =>
    JSON.stringify([file, line, href ?? null, keyref?.trim() ?? null]);
  const keysOf = new Map<string, string[]>();
  for (const d of crawl.keyDefs) {
    const id = elementOf(d.file, d.line, d.href, d.keyref);
    keysOf.set(id, [...(keysOf.get(id) ?? []), d.key]);
  }
  const elements = new Map<string, number>();
  for (const e of crawl.mapEntries) {
    const id = elementOf(e.file, e.line, e.href, e.keyref);
    elements.set(id, (elements.get(id) ?? 0) + 1);
  }
  const unmatched = new Set<string>();

  const entries = crawl.mapEntries.map((e): OutlineEntry => {
    const entry: OutlineEntry = { file: reportPath(scope.root, e.file), line: e.line, tag: e.tag, navTitle: e.navTitle };
    if (e.href !== undefined) entry.href = e.href;
    const id = elementOf(e.file, e.line, e.href, e.keyref);
    const keys = keysOf.get(id);
    if (keys !== undefined) {
      if (elements.get(id) === 1) entry.keys = keys;
      else unmatched.add(`${entry.file}:${entry.line}`);
    }
    if (e.keyref !== undefined) entry.keyref = e.keyref;
    if (e.scope !== undefined) entry.scope = e.scope;
    return entry;
  });

  const result: MapOutlineResult = {
    root: scope.root,
    maps: [...new Set(scope.entries.map((e) => reportPath(scope.root, e.map)))],
    entries: pageOf(entries, args.offset, args.limit),
  };
  const warnings = rootNote(scope, refused);
  if (unmatched.size > 0) {
    warnings.push(`"keys" is left out where several elements on one line cannot be told apart (${[...unmatched].join(', ')}): use list_keys`);
  }
  if (warnings.length > 0) result.warnings = warnings;
  return result;
}
