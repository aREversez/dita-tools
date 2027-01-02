// The analysis shared by `check` and `project_diagnostics`: one crawl per DITAVAL group, its checks (the same
// run the editor and dita-check use, core's runCheckSet — see core's CHECK-PARITY.md), and the files each crawl
// reached. Keeping this in one place lets the overview summarize the same run that `check` reports, without
// crawling the project again.

import {
  analysisHostFromFileSystem,
  buildKeyMapFromMap,
  crawlMaps,
  makeCrawlTitleResolver,
  resolveTopicXml,
  runCheckSet,
  type AnalysisHost,
  type CrawlResult,
  type DitavalFilter,
  type IssueCategory,
  type ProfilingPreferences,
} from '@dita-viewer/core';
import { notingReader, utf16Reader } from '@dita-viewer/core/internal';
import { nodePlatform } from '@dita-viewer/core/node';
import {
  CHECK_FLAGS,
  CHECK_OPTIONS,
  completenessOptions,
  enforceRoots,
  exactCase,
  isCheckFlag,
  normPath,
  reportPath,
  type Boundary,
  type CheckFlag,
  type ChecksOverride,
} from 'dita-project';
import { byCode } from './order';
import type { TitleOf } from './titles';

export type Severity = 'error' | 'warning' | 'info';

/** What a finding is about: a category of core's checks. */
export type FindingCategory = IssueCategory;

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
  /** The profiling attributes and values the project allows; absent: none are configured. */
  profiling?: ProfilingPreferences;
}

export interface CheckResult {
  /** Absolute. */
  root: string;
  /** The maps that were checked, relative to the root, each once, in the order given. */
  maps: string[];
  findings: Finding[];
  /** What the analysis tried to read outside the root and was refused, relative to the root. */
  refused: string[];
  /** Files that are there and could not be read, so that nothing in them was checked, relative to the root. */
  unreadable: string[];
}

export { CHECK_FLAGS, CHECK_OPTIONS, completenessOptions, isCheckFlag, type CheckFlag, type ChecksOverride };

export interface MapEntry {
  map: string;
  /** A DITAVAL to apply to this map; it must be inside the root. */
  ditaval?: string;
}

/** One map of an analysis run, absolute and spelled as on disk, with the spelling a message should use. */
export interface RunMap {
  map: string;
  given: string;
}

/** One crawl of the maps that share a DITAVAL (or of all maps with none). */
export interface AnalysisRun {
  maps: RunMap[];
  ditaval?: string;
  /** Read by the caller, so an invalid DITAVAL fails or is reported before the crawl starts. */
  filter?: DitavalFilter;
}

/** What one crawl reached, as comparable path keys. */
export interface ReachOutcome {
  reachable: string[];
  topics: string[];
  maps: string[];
  /** Files that are not well-formed XML: what they point at is not known. Absolute. */
  unparsed: string[];
}

export interface RunOutcome extends ReachOutcome {
  findings: Finding[];
  unreadable: string[];
  /** The titles as the publications of this run show them; see titles.ts. */
  titleOf: TitleOf;
}

/** The read boundary every crawl of one analysis reads through. */
export function analysisBoundary(root: string): Boundary {
  return enforceRoots(exactCase(analysisHostFromFileSystem(nodePlatform), root), [root]);
}

export function findingKey(f: Finding): string {
  return JSON.stringify([f.file, f.line, f.severity, f.category, f.message]);
}

export function addFinding(found: Map<string, Finding>, f: Finding): void {
  found.set(findingKey(f), f);
}

export function sortFindings(found: Iterable<Finding>): Finding[] {
  return [...found].sort((a, b) => byCode(a.file, b.file) || a.line - b.line || byCode(a.category, b.category) || byCode(a.message, b.message));
}

/** The files a crawl opened or any reference or key definition points at, as comparable path keys. */
function reachOf(crawl: CrawlResult, caseSensitive: boolean): ReachOutcome {
  const key = (path: string): string => normPath(path, caseSensitive);
  const reachable = new Set<string>();
  for (const path of crawl.visited.values()) reachable.add(key(path));
  for (const path of crawl.rootMaps) reachable.add(key(path));
  for (const ref of crawl.refs) if (ref.target) reachable.add(key(ref.target));
  for (const def of crawl.keyDefs) if (def.target) reachable.add(key(def.target));
  const topics = new Set<string>();
  for (const path of crawl.topics) topics.add(key(path));
  const maps = new Set<string>();
  for (const path of crawl.rootMaps) maps.add(key(path));
  for (const path of crawl.maps) maps.add(key(path));
  const unparsed = crawl.fileIssues.filter((issue) => issue.msg.code === 'val.xml').map((issue) => issue.file);
  return { reachable: [...reachable].sort(byCode), topics: [...topics].sort(byCode), maps: [...maps].sort(byCode), unparsed };
}

/** The completeness checks of one run, its findings and what its crawl reached. */
export async function analyzeRun(
  run: AnalysisRun,
  root: string,
  host: AnalysisHost,
  checks: ChecksOverride | undefined,
  profiling?: ProfilingPreferences,
): Promise<RunOutcome> {
  // One DITAVAL group, so the shared run is this run: the host is already case-strict below the root (the
  // boundary wrapped it), and the unreadable files stay this tool's own list rather than findings.
  const result = await runCheckSet(
    {
      maps: run.maps.map((m) => ({ map: m.map, given: m.given, ...(run.ditaval === undefined ? {} : { ditaval: run.ditaval }) })),
      config: { preset: 'build', checks, ...(profiling === undefined ? {} : { profiling }) },
      reportUnreadable: false,
    },
    host,
    {
      conrefCycles: {
        buildKeyMap: (map, filter) => buildKeyMapFromMap(map, { filter }),
        resolveTopic: resolveTopicXml,
      },
    },
  );
  const crawl = result.runs[0].crawl;
  // The run's kept findings plus the set's `non-utf8-file` warnings; the unreadable files are returned apart.
  const kept = result.findings;
  // Crawl order: the order the crawl visited a file, then the line within it. The checks that run after the
  // crawl's own walk (the encoding warning, say) report in their own order, so reorder here for callers that pick
  // "the first finding of a category in crawl order". A finding whose file the crawl did not read keeps the order
  // the checks reported it in, after the files it did read.
  const visitOrder = new Map<string, number>();
  for (const key of crawl.visited.keys()) visitOrder.set(key, visitOrder.size);
  const findings = kept
    .map((issue, index) => ({ issue, index, visit: visitOrder.get(normPath(issue.file, host.path.caseSensitive)) }))
    .sort((a, b) => {
      if (a.visit !== b.visit) {
        if (a.visit === undefined) return 1;
        if (b.visit === undefined) return -1;
        return a.visit - b.visit;
      }
      return a.issue.line - b.issue.line || a.index - b.index;
    })
    .map(({ issue: i }): Finding => ({ file: reportPath(root, i.file), line: i.line, severity: i.severity, category: i.category, message: i.message }));
  return {
    findings,
    ...reachOf(crawl, host.path.caseSensitive),
    unreadable: result.unreadable,
    titleOf: makeCrawlTitleResolver(crawl),
  };
}

/**
 * One crawl without a DITAVAL, only to know which files the maps and the files they reach point at. It runs no
 * checks, so its encoding does not become a finding; a file it could not read still makes reachability partial.
 * Its UTF-16 decoding matches `analyzeRun`'s, so a decoded file reaches what it names here too.
 */
export async function reachRun(run: AnalysisRun, host: AnalysisHost): Promise<ReachOutcome & { unreadable: string[] }> {
  const unreadable = new Set<string>();
  const reader = notingReader(utf16Reader(host, new Set<string>()), { unreadable });
  const crawl = await crawlMaps(
    run.maps.map((m) => m.map),
    reader,
    { filter: undefined },
  );
  return { ...reachOf(crawl, host.path.caseSensitive), unreadable: [...unreadable] };
}
