// The check behind the `check` tool: the completeness checks of @dita-viewer/core on a map and everything it
// reaches, inside a read root, reported as plain findings with root-relative paths.
//
// Same code as packages/dita-check/src/check.ts, with the report of a run turned into a page here; what both need
// to load a project (root, read boundary, DITAVAL, paths, file-name case) is in dita-project.

import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  analysisHostFromFileSystem,
  CHECK_IDS,
  crawlMaps,
  DEFAULT_COMPLETENESS_OPTIONS,
  isPathInside,
  runChecks,
  setReadRoots,
  type CompletenessOptions,
  type DitavalFilter,
  type Issue,
  type IssueCategory,
} from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import type { Config } from './config';
import { asOnDisk, decodedWithoutLoss, enforceRoots, exactCase, findRoot, readCrawlFilter, reportPath } from 'dita-project';
import { exclusive } from './exclusive';
import { conkeyrefIssues, ENCODING_CATEGORY, ENCODING_MESSAGE, longdescrefIssues, normPath, publicationDuplicateFilter } from './extra';
import { byCode } from './order';
import { pageOf, type Page } from './paging';
import { resolveScope, type ScopeArgs } from './project';
import { rootNote } from './rootNote';

type Severity = Issue['severity'];

/** What a finding is about: a category of core's checks, or one that is added to them. */
export type FindingCategory = IssueCategory | typeof ENCODING_CATEGORY;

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
}

export interface CheckResult {
  /** Absolute. */
  root: string;
  /** The maps that were checked, relative to the root, each once, in the order given. */
  maps: string[];
  findings: Finding[];
  /** What the analysis tried to read outside the root and was refused, relative to the root. */
  refused: string[];
}

/**
 * The core defaults are Oxygen's. A build also wants to know that two topics share an id and that a key is
 * defined twice, which Oxygen leaves off.
 */
export const CHECK_OPTIONS: CompletenessOptions = {
  ...DEFAULT_COMPLETENESS_OPTIONS,
  checkDuplicateTopicIds: true,
  reportDuplicateKeys: true,
};

/**
 * The checks a caller can switch: core's list less `useDitaval`, which a DITAVAL file implies, and
 * `includeRemote`, which only works when the caller gives core a way to reach the web, and this package does not.
 */
export type CheckFlag = Exclude<(typeof CHECK_IDS)[number], 'useDitaval' | 'includeRemote'>;

export const CHECK_FLAGS: readonly CheckFlag[] = CHECK_IDS.filter((id): id is CheckFlag => id !== 'useDitaval' && id !== 'includeRemote');

export function isCheckFlag(name: string): name is CheckFlag {
  return (CHECK_FLAGS as readonly string[]).includes(name);
}

/** Checks to switch on or off; what is not named keeps its default. */
export type ChecksOverride = Partial<Record<CheckFlag, boolean>>;

/**
 * The options handed to core: `CHECK_OPTIONS` with the caller's switches on top.
 */
export function completenessOptions(checks: ChecksOverride | undefined, ditavalFiles: string[]): CompletenessOptions {
  const o: CompletenessOptions = { ...CHECK_OPTIONS, ditavalFiles };
  for (const flag of CHECK_FLAGS) {
    const on = checks?.[flag];
    if (typeof on === 'boolean') o[flag] = on; // an undefined value is "not told", not "off"
  }
  return o;
}

/**
 * Map roots from the OASIS shells that core 1.3.0 has no default @class for. Without this, a file that has only
 * its DOCTYPE to say what it is would be refused.
 */
const OTHER_MAP_ROOTS = new Set(['subjectScheme', 'learningMap', 'learningBookmap']);

export interface MapEntry {
  map: string;
  /** A DITAVAL to apply to this map; it must be inside the root. */
  ditaval?: string;
}

export async function checkMaps(entries: readonly MapEntry[], options: { root?: string; checks?: ChecksOverride } = {}): Promise<CheckResult> {
  // The read roots of core are process-wide; one run at a time keeps two projects from seeing each other's.
  return exclusive(() => checkMapsIn(entries, options));
}

/**
 * Check several maps in one run, with one root.
 *
 * Maps that use the same DITAVAL file, or none, are crawled together: a topic that one map links to and another
 * lists is then not reported as "not referenced in any map". Duplicate ids and keys are still judged per publication,
 * by the maps one root map reaches together, so two maps that are separate publications do not report them. Maps that use different
 * DITAVAL files cannot share a crawl (a DITAVAL changes what the crawl keeps), so each file gets a run of its
 * own and those maps do not see each other. A finding that several runs report is returned once.
 */
async function checkMapsIn(entries: readonly MapEntry[], options: { root?: string; checks?: ChecksOverride }): Promise<CheckResult> {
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
  if (options.root !== undefined) {
    root = resolve(options.root);
    if (!existsSync(root)) throw new Error(`${options.root}: no such folder`);
    if (!statSync(root).isDirectory()) throw new Error(`${options.root}: the root is not a folder`);
  } else {
    const roots = [...new Set(wanted.map((w) => findRoot(w.map)))];
    if (roots.length > 1) throw new Error(`the maps are in different repositories (${roots.join(', ')}); name the root`);
    root = roots[0];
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
  // The renderers and resolvers of core consult this; the crawl is held by the host above. Both, so that a
  // later core that widens one cannot open the other. It is process-wide state: put it back when done.
  setReadRoots([root]);
  try {
    const found = new Map<string, Finding>();
    // Asked of what the crawl reads, not of what it parsed: a UTF-16 file does not parse and is still to be named.
    const notUtf8 = new Set<string>();
    for (const run of runs.values()) {
      // The text of the few files that name a longdescref, kept while the crawl reads them, so that checking those
      // references does not open every file of the project a second time.
      const longdescTexts = new Map<string, string>();
      const reader = {
        ...boundary.host,
        readFile: async (path: string): Promise<string> => {
          const text = await boundary.host.readFile(path);
          if (!decodedWithoutLoss(text, path)) notUtf8.add(path);
          if (/longdescref/i.test(text)) longdescTexts.set(normPath(path, boundary.host.path.caseSensitive), text);
          return text;
        },
      };
      const crawl = await crawlMaps([...run.maps.keys()], reader, { filter: run.ditaval === undefined ? undefined : filters.get(run.ditaval) });
      // A topic passes every check on its own, so a wrong path in a build job would stay green. A file that
      // does not parse has no entry here and is reported as a finding.
      for (const [map, given] of run.maps) {
        const top = crawl.fileRoots.find((f) => f.file === map);
        if (top && !/\bmap\/map\b/.test(top.classValue ?? '') && !OTHER_MAP_ROOTS.has(top.tag)) {
          throw new Error(`${given}: not a DITA map (its root element is <${top.tag}>)`);
        }
      }
      const filter = run.ditaval === undefined ? undefined : filters.get(run.ditaval);
      const runOptions = completenessOptions(options.checks, run.ditaval === undefined ? [] : [run.ditaval]);
      const issues = await runChecks(crawl, runOptions, { host: boundary.host });
      // The same additions dita-check makes to core's checks: conkeyref element addresses, @longdescref targets,
      // and duplicate findings scoped to one publication of the run.
      const extra = [
        ...conkeyrefIssues(crawl, boundary.host.path.caseSensitive),
        ...(runOptions.checkNonDita === false ? [] : await longdescrefIssues(crawl, boundary.host, filter, longdescTexts)),
      ];
      const kept = publicationDuplicateFilter(crawl, boundary.host.path.caseSensitive)([...issues, ...extra]);
      for (const i of kept) {
        const f: Finding = { file: reportPath(root, i.file), line: i.line, severity: i.severity, category: i.category, message: i.message };
        found.set(JSON.stringify([f.file, f.line, f.severity, f.category, f.message]), f);
      }
    }
    for (const path of notUtf8) {
      const f: Finding = { file: reportPath(root, path), line: 1, severity: 'warning', category: ENCODING_CATEGORY, message: ENCODING_MESSAGE };
      found.set(JSON.stringify([f.file, f.line, f.severity, f.category, f.message]), f);
    }
    const findings = [...found.values()].sort((a, b) => byCode(a.file, b.file) || a.line - b.line || byCode(a.category, b.category) || byCode(a.message, b.message));
    const maps = [...new Set(wanted.map((w) => reportPath(root, w.map)))];
    return { root, maps, findings, refused: boundary.refused().map((p) => reportPath(root, p)) };
  } finally {
    setReadRoots(undefined);
  }
}

export interface CheckToolArgs extends ScopeArgs {
  /** The least severe finding to keep: "error" keeps errors only, "warning" keeps warnings and errors. */
  severity?: Severity;
  /** A category to keep, e.g. "missing-reference"; a category nothing has keeps nothing. */
  category?: FindingCategory;
  /** A file or folder to keep findings under, relative to the root. */
  filePrefix?: string;
  offset?: number;
  limit?: number;
}

const SEVERITY_RANK: Record<Severity, number> = { info: 0, warning: 1, error: 2 };

export interface CheckToolResult {
  /** Absolute. */
  root: string;
  /** The maps that were checked, relative to the root. */
  maps: string[];
  findings: Page<Finding>;
  /** What the analysis tried to read outside the root and was refused, relative to the root. */
  refused: string[];
  /**
   * Why this answer may be incomplete: a root guessed from the map kept the crawl from files the project names.
   * Absent when there is nothing to say.
   */
  warnings?: string[];
}

/** The `check` tool: the project's maps, checked with the switches of its dita-check.json, filtered and paged. */
export async function checkProject(args: CheckToolArgs, config: Config | undefined, cwd: string): Promise<CheckToolResult> {
  const scope = resolveScope(args, config, cwd);
  const result = await checkMaps(scope.entries, { root: scope.root, checks: config?.checks });

  // "At least this severe", because an agent asking for errors does not want to ask again for the warnings of
  // the same run; the page then counts what was asked for, not what was found.
  const least = args.severity === undefined ? -1 : SEVERITY_RANK[args.severity];
  const prefix = args.filePrefix?.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  const kept = result.findings.filter(
    (f) =>
      (least < 0 || SEVERITY_RANK[f.severity] >= least) &&
      (args.category === undefined || f.category === args.category) &&
      (prefix === undefined || prefix === '' || f.file === prefix || f.file.startsWith(`${prefix}/`)),
  );
  const out: CheckToolResult = { root: result.root, maps: result.maps, findings: pageOf(kept, args.offset, args.limit), refused: result.refused };
  // `refused` is relative to the root, and the note names files from their absolute paths.
  const warnings = rootNote(scope, result.refused.map((p) => resolve(scope.root, p)));
  if (warnings.length > 0) out.warnings = warnings;
  return out;
}
