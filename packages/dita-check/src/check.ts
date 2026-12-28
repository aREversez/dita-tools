// The check behind `dita-check`: the completeness checks of @dita-viewer/core on a map and everything it
// reaches, inside a read root, reported as plain findings with root-relative paths.

import { existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  analysisHostFromFileSystem,
  crawlMaps,
  makeCrawlTitleResolver,
  isPathInside,
  setReadRoots,
  type AnalysisHost,
  type CompletenessOptions,
  type DitavalFilter,
  type IssueCategory,
} from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { buildFeed } from 'dita-text';
import {
  asOnDisk,
  assertDitaMaps,
  CHECK_FLAGS,
  CHECK_OPTIONS,
  checkCrawl,
  completenessOptions,
  CONREF_CYCLE_CATEGORY,
  ENCODING_CATEGORY,
  ENCODING_MESSAGE,
  enforceRoots,
  exactCase,
  findRoot,
  isCheckFlag,
  notingReader,
  readCrawlFilter,
  reportPath,
  type CheckFlag,
  type ChecksOverride,
} from 'dita-project';
import type { Severity } from './exitCodes';
import { utf16Text, withDenied } from './diskHost';
import { byCode } from './order';
import { findOrphans, ORPHAN_CATEGORY, ORPHAN_SCAN_CATEGORY, type OrphanOptions } from './orphans';
import { matchTerms, TERMINOLOGY_CATEGORY, type TermRule } from './terminology';

/** What a finding is about: a category of core's checks, or one that dita-check adds. */
export type FindingCategory =
  | IssueCategory
  | typeof CONREF_CYCLE_CATEGORY
  | typeof ENCODING_CATEGORY
  | typeof ORPHAN_CATEGORY
  | typeof ORPHAN_SCAN_CATEGORY
  | typeof TERMINOLOGY_CATEGORY;

export interface Finding {
  /** Relative to the root, with "/". */
  file: string;
  /** 1-based. */
  line: number;
  severity: Severity;
  category: FindingCategory;
  message: string;
}

export interface CheckOptions {
  /** Checks to switch on or off, by the names of core's check flags. */
  checks?: ChecksOverride;
  /** A DITAVAL to apply; it must be inside the root. */
  ditaval?: string;
  /** What the analysis may read. Default: the repository the map is in, or the map's folder. */
  root?: string;
  /** Rules of the terminology check; absent: no terminology check. */
  terms?: readonly TermRule[];
}

export interface CheckResult {
  /** Absolute. */
  root: string;
  /** The maps that were checked, relative to the root, each once, in the order given. */
  maps: string[];
  findings: Finding[];
  /** What the analysis tried to read outside the root and was refused, relative to the root. */
  refused: string[];
  /**
   * Set (to true) when nothing named the root and there is no repository at it, so it is only the folder of the
   * map, which may be narrower than the project. Absent otherwise.
   */
  rootGuessed?: boolean;
  /** What the run looked at, so that a report can say it; `--json` carries its counts and flags. */
  scope?: Scope;
  /**
   * The title of the file of a finding as the publication of its run shows it, for the findings that have one.
   * A label for a report only; absent entries take the raw title of the file.
   */
  resolvedTitles?: ReadonlyMap<Finding, string>;
}

export interface Scope {
  /** The maps and topics that were read, each once. */
  files: number;
  /** The switches the checks ran with. */
  checks: CompletenessOptions;
  orphans: boolean;
  /** With `orphans`: how many folders could not be read, so that the search for topics no map reaches is partial. Absent when none. */
  orphansSkipped?: number;
  /** True when `orphans` was asked for and not searched, because a file could not be read; `orphans` is then false. */
  orphansLeftOut?: boolean;
  /** True when a DITAVAL filtered one of the runs. */
  filtered: boolean;
  /** True when the terminology check was on. */
  terms?: boolean;
  /** With `terms`: how many blocks have no language, so that no rule was matched against them. Absent when none. */
  termsSkipped?: number;
}

export { CHECK_FLAGS, CHECK_OPTIONS, completenessOptions, isCheckFlag, type CheckFlag, type ChecksOverride };

export interface MapEntry {
  map: string;
  /** A DITAVAL to apply to this map; it must be inside the root. */
  ditaval?: string;
}

/** What core says of a root map it cannot read; the same words for every other file, so that it is one finding. */
const UNREADABLE = { line: 1, severity: 'error', category: 'validation', message: 'File could not be read' } as const;

/**
 * Check several maps in one run, with one root.
 *
 * Maps that use the same DITAVAL file, or none, are crawled together: a topic that one map links to and another
 * lists is then not reported as "not referenced in any map". Duplicate ids and keys are still judged per publication,
 * by the maps one root map reaches together, so two maps that are separate publications do not report them. Maps that use different
 * DITAVAL files cannot share a crawl (a DITAVAL changes what the crawl keeps), so each file gets a run of its
 * own and those maps do not see each other. A finding that several runs report is returned once.
 *
 * With `orphans`, the `.dita` files under the root that none of the maps reaches are reported as well. What a
 * map reaches is taken from a crawl that applies no DITAVAL: a topic that a filter leaves out of one build is
 * still part of the project, and is not an orphan.
 *
 * A file that is there and cannot be read is an error: nothing in it was checked. What it links to is not known
 * either, so there is then no search for orphans.
 */
export async function checkMaps(
  entries: readonly MapEntry[],
  options: { root?: string; checks?: ChecksOverride; orphans?: OrphanOptions; terms?: readonly TermRule[]; titles?: boolean } = {},
): Promise<CheckResult> {
  if (entries.length === 0) throw new Error('no map given');
  const wanted = entries.map((e) => ({
    given: e.map,
    map: resolve(e.map),
    givenDitaval: e.ditaval,
    ditaval: e.ditaval === undefined ? undefined : resolve(e.ditaval),
  }));
  for (const w of wanted) {
    if (!existsSync(w.map)) throw new Error(`${w.given}: no such file`);
    if (!statSync(w.map).isFile()) throw new Error(`${w.given}: not a file`);
  }

  let root: string;
  let rootGuessed = false;
  if (options.root !== undefined) {
    root = resolve(options.root);
    if (!existsSync(root)) throw new Error(`${options.root}: no such folder`);
    if (!statSync(root).isDirectory()) throw new Error(`${options.root}: the root is not a folder`);
  } else {
    const roots = [...new Set(wanted.map((w) => findRoot(w.map)))];
    if (roots.length > 1) throw new Error(`the maps are in different repositories (${roots.join(', ')}); name the root with --root`);
    root = roots[0];
    rootGuessed = !existsSync(join(root, '.git'));
  }
  for (const w of wanted) {
    if (!isPathInside(root, w.map)) throw new Error(`${w.given} is outside the root ${root}`);
    if (w.ditaval !== undefined && !isPathInside(root, w.ditaval)) throw new Error(`${w.givenDitaval} is outside the root ${root}`);
    w.map = asOnDisk(root, w.given, w.map);
    if (w.ditaval !== undefined) w.ditaval = asOnDisk(root, w.givenDitaval ?? w.ditaval, w.ditaval);
  }

  // One run per DITAVAL file (and one for none); a map given twice with the same DITAVAL is one entry.
  const runs = new Map<string, { ditaval?: string; maps: Map<string, string> }>();
  for (const w of wanted) {
    const key = w.ditaval ?? '';
    const run = runs.get(key) ?? { ditaval: w.ditaval, maps: new Map<string, string>() };
    if (!run.maps.has(w.map)) run.maps.set(w.map, w.given);
    runs.set(key, run);
  }
  const filters = new Map<string, DitavalFilter>();
  for (const run of runs.values()) if (run.ditaval !== undefined) filters.set(run.ditaval, readCrawlFilter(run.ditaval));

  const boundary = enforceRoots(exactCase(analysisHostFromFileSystem(nodePlatform), root), [root]);
  // Asked of the boundary, not of `isPathInside`: with a root reached through a link (macOS: /var) the root is
  // resolved while a file that does not exist keeps the link's spelling, and would read as outside it.
  const host = withDenied(boundary.host, (path) => !boundary.refused().includes(path));
  // The renderers and resolvers of core consult this; the crawl is held by the host above. Both, so that a
  // later core that widens one cannot open the other. It is process-wide state: put it back when done.
  setReadRoots([root]);
  try {
    const found = new Map<string, Finding>();
    // Asked of what the crawl reads, not of what it parsed: a UTF-16 file does not parse and is still to be named.
    const notUtf8 = new Set<string>();
    const read = new Set<string>();
    // Core says nothing about a referenced topic it cannot open, so that is noted where the crawls read.
    const unreadable = new Set<string>();
    // A UTF-16 file with a byte order mark is decoded and checked, and still named as not UTF-8. It is read first
    // through the root boundary, so that the boundary has had its say before the bytes are read again.
    const readable: AnalysisHost = {
      ...host,
      readFile: async (path: string): Promise<string> => {
        const text = await host.readFile(path);
        const utf16 = text.includes('\uFFFD') ? utf16Text(path) : undefined;
        if (utf16 === undefined) return text;
        notUtf8.add(path);
        return utf16;
      },
    };
    const crawls: Array<Awaited<ReturnType<typeof crawlMaps>>> = [];
    // The titles as each run's publications show them, and by finding key the run that reported the finding first.
    const titleSources: Array<(path: string) => string | undefined> = [];
    const titleOf = new Map<string, (path: string) => string | undefined>();
    for (const run of runs.values()) {
      const longdescTexts = new Map<string, string>();
      const reader = notingReader(readable, { unreadable, notUtf8, longdescTexts });
      const crawl = await crawlMaps([...run.maps.keys()], reader, { filter: run.ditaval === undefined ? undefined : filters.get(run.ditaval) });
      crawls.push(crawl);
      const runTitles = makeCrawlTitleResolver(crawl);
      titleSources.push(runTitles);
      for (const f of crawl.fileRoots) read.add(f.file);
      assertDitaMaps(crawl, Array.from(run.maps, ([map, given]) => ({ map, given })));
      const filter = run.ditaval === undefined ? undefined : filters.get(run.ditaval);
      const kept = await checkCrawl(crawl, { host, checks: options.checks, ditaval: run.ditaval, filter, longdescTexts });
      for (const i of kept) {
        const f: Finding = { file: reportPath(root, i.file), line: i.line, severity: i.severity, category: i.category, message: i.message };
        const key = JSON.stringify([f.file, f.line, f.severity, f.category, f.message]);
        found.set(key, f);
        if (!titleOf.has(key)) titleOf.set(key, runTitles);
      }
    }
    for (const path of notUtf8) {
      const f: Finding = { file: reportPath(root, path), line: 1, severity: 'warning', category: ENCODING_CATEGORY, message: ENCODING_MESSAGE };
      found.set(JSON.stringify([f.file, f.line, f.severity, f.category, f.message]), f);
    }
    let searched = false;
    if (options.orphans !== undefined) {
      const reached = new Set<string>();
      // One crawl without a filter reaches everything any map lists; the runs above already did that when none used a DITAVAL.
      const unfiltered = [...runs.values()].every((r) => r.ditaval === undefined)
        ? undefined
        : await crawlMaps(wanted.map((w) => w.map), notingReader(readable, { unreadable }));
      for (const crawl of unfiltered === undefined ? crawls : [unfiltered]) {
        for (const original of crawl.visited.values()) reached.add(original);
        for (const ref of crawl.refs) if (ref.target) reached.add(ref.target);
      }
      // A topic that only an unread file links to would be reported as unreached, and it may be deleted on that word.
      searched = unreadable.size === 0;
      if (searched) {
        for (const f of findOrphans(root, reached, options.orphans)) found.set(JSON.stringify([f.file, f.line, f.severity, f.category, f.message]), f);
      }
    }
    for (const path of unreadable) {
      const f: Finding = { file: reportPath(root, path), ...UNREADABLE };
      found.set(JSON.stringify([f.file, f.line, f.severity, f.category, f.message]), f);
    }
    let termsSkipped = 0;
    if (options.terms !== undefined && options.terms.length > 0) {
      // The same project read a second time, through the one place that reads DITA for its text. The term check
      // leaves code-like inline elements out, so a file name or command name is not taken for prose.
      const feed = await buildFeed(
        {
          root,
          entries: wanted.map((w) => ({ map: w.map, ...(w.ditaval === undefined ? {} : { ditaval: w.ditaval }) })),
          rootGuessed,
        },
        { inlineCode: 'omit' },
      );
      termsSkipped = feed.records.filter((r) => r.lang === null).length;
      for (const term of matchTerms(feed.records, options.terms)) {
        const f: Finding = { file: term.file, line: term.line, severity: term.severity, category: term.category, message: term.message };
        found.set(JSON.stringify([f.file, f.line, f.severity, f.category, f.message]), f);
      }
    }
    const findings = [...found.values()].sort((a, b) => byCode(a.file, b.file) || a.line - b.line || byCode(a.category, b.category) || byCode(a.message, b.message));
    const maps = [...new Set(wanted.map((w) => reportPath(root, w.map)))];
    const orphansSkipped = findings.filter((f) => f.category === ORPHAN_SCAN_CATEGORY).length;
    const scope: Scope = {
      files: read.size,
      checks: completenessOptions(options.checks, []),
      orphans: searched,
      ...(orphansSkipped > 0 ? { orphansSkipped } : {}),
      ...(options.orphans !== undefined && !searched ? { orphansLeftOut: true } : {}),
      filtered: filters.size > 0,
      ...(options.terms === undefined ? {} : { terms: true }),
      ...(termsSkipped > 0 ? { termsSkipped } : {}),
    };
    // Looked up here, while the read roots are set. Not part of a finding, so that no baseline, exit code or
    // count can come to depend on a title.
    const resolvedTitles = new Map<Finding, string>();
    if (options.titles !== false) {
      for (const f of findings) {
        const path = resolve(root, f.file);
        const own = titleOf.get(JSON.stringify([f.file, f.line, f.severity, f.category, f.message]));
        // A finding that no run reported (a forbidden term, say) takes the first publication that has its file.
        for (const lookup of own === undefined ? titleSources : [own]) {
          const title = lookup(path);
          if (title === undefined) continue;
          resolvedTitles.set(f, title);
          break;
        }
      }
    }
    return { resolvedTitles, root, maps, findings, refused: boundary.refused().map((p) => reportPath(root, p)), ...(rootGuessed ? { rootGuessed } : {}), scope };
  } finally {
    setReadRoots(undefined);
  }
}

export async function check(mapPath: string, options: CheckOptions = {}): Promise<CheckResult> {
  return checkMaps([{ map: mapPath, ditaval: options.ditaval }], { root: options.root, checks: options.checks, terms: options.terms });
}
