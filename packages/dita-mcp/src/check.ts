// The check behind the `check` tool: the completeness checks of @dita-viewer/core on a map and everything it
// reaches, inside a read root, reported as plain findings with root-relative paths.
//
// What it checks is what dita-check and the editor check: the run itself is core's runCheckSet (core's
// CHECK-PARITY.md), and dita-project loads the project for them (root, read boundary, DITAVAL, paths, file-name
// case). The arguments of a run and its report, here a page, are this package's own; what `check` shares with
// `project_diagnostics` is in analysis.ts.

import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildKeyMapFromMap, isPathInside, makeCrawlTitleResolver, resolveTopicXml, runCheckSet, setReadRoots, type ProfilingPreferences } from '@dita-viewer/core';
import { asOnDisk, findRoot, readCrawlFilter, reportPath } from 'dita-project';
import {
  addFinding,
  analysisBoundary,
  findingKey,
  sortFindings,
  type CheckResult,
  type ChecksOverride,
  type Finding,
  type MapEntry,
  type Severity,
} from './analysis';
import type { Config } from './config';
import { exclusive } from './exclusive';
import { byCode } from './order';
import { pageOf, type Page } from './paging';
import { resolveScope, type ScopeArgs } from './project';
import { rootNote } from './rootNote';
import { withTitles, type TitleOf } from './titles';

export {
  CHECK_FLAGS,
  CHECK_OPTIONS,
  completenessOptions,
  isCheckFlag,
  type CheckFlag,
  type CheckOptions,
  type ChecksOverride,
  type Finding,
  type FindingCategory,
  type MapEntry,
} from './analysis';

export async function checkMaps(entries: readonly MapEntry[], options: { root?: string; checks?: ChecksOverride; profiling?: ProfilingPreferences } = {}): Promise<CheckResult> {
  // The read roots of core are process-wide; one run at a time keeps two projects from seeing each other's.
  return exclusive(async () => (await checkMapsIn(entries, options)).result);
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
async function checkMapsIn(
  entries: readonly MapEntry[],
  options: { root?: string; checks?: ChecksOverride; profiling?: ProfilingPreferences } = {},
): Promise<{ result: CheckResult; titleOf: Map<string, TitleOf> }> {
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

  // A DITAVAL that cannot be read or is not one fails before any crawl, with the same words the run would
  // throw with; the run reads each file again through the host, inside the boundary.
  for (const ditaval of new Set(wanted.map((w) => w.ditaval).filter((d): d is string => d !== undefined))) readCrawlFilter(ditaval);

  const boundary = analysisBoundary(root);
  // The renderers and resolvers of core consult this; the crawl is held by the host above. Both, so that a
  // later core that widens one cannot open the other. It is process-wide state: put it back when done.
  setReadRoots([root]);
  try {
    // The host is already case-strict below the root; the unreadable files stay this tool's own list, not findings.
    const outcome = await runCheckSet(
      {
        maps: wanted.map((w) => ({ map: w.map, given: w.given, ...(w.ditaval === undefined ? {} : { ditaval: w.ditaval }) })),
        config: { preset: 'build', checks: options.checks, ...(options.profiling === undefined ? {} : { profiling: options.profiling }) },
        reportUnreadable: false,
      },
      boundary.host,
      {
        conrefCycles: {
          buildKeyMap: (map, filter) => buildKeyMapFromMap(map, { filter }),
          resolveTopic: resolveTopicXml,
        },
      },
    );
    const found = new Map<string, Finding>();
    // By finding key: the titles of the run that reported the finding, the first one when several did. The
    // set's own findings (a `non-utf8-file` warning) belong to no one run and take the first publication.
    const titleOf = new Map<string, TitleOf>();
    for (const run of outcome.runs) {
      const titles = makeCrawlTitleResolver(run.crawl);
      for (const issue of run.findings) {
        const key = findingKey({ file: reportPath(root, issue.file), line: issue.line, severity: issue.severity, category: issue.category, message: issue.message });
        if (!titleOf.has(key)) titleOf.set(key, titles);
      }
    }
    for (const issue of outcome.findings) {
      addFinding(found, { file: reportPath(root, issue.file), line: issue.line, severity: issue.severity, category: issue.category, message: issue.message });
    }
    const result: CheckResult = {
      root,
      maps: [...new Set(wanted.map((w) => reportPath(root, w.map)))],
      findings: sortFindings(found.values()),
      refused: boundary.refused().map((p) => reportPath(root, p)),
      unreadable: [...new Set(outcome.unreadable)].map((p) => reportPath(root, p)).sort(byCode),
    };
    return { result, titleOf };
  } finally {
    setReadRoots(undefined);
  }
}

export interface CheckToolArgs extends ScopeArgs {
  /** The least severe finding to keep: "error" keeps errors only, "warning" keeps warnings and errors. */
  severity?: Severity;
  /** A category to keep, e.g. "missing-reference"; a category nothing has keeps nothing. */
  category?: Finding['category'];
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
  /** A finding about a file with a title carries it as `topicTitle`. */
  findings: Page<Finding & { topicTitle?: string }>;
  /** What the analysis tried to read outside the root and was refused, relative to the root. */
  refused: string[];
  /** Files that could not be read, so that nothing in them was checked, relative to the root. */
  unreadable: string[];
  /**
   * Why this answer may be incomplete: a file could not be read, or a root guessed from the map kept the crawl from
   * files the project names. Absent when there is nothing to say.
   */
  warnings?: string[];
}

/** The `check` tool: the project's maps, checked with the switches of its dita-check.json, filtered and paged. */
export async function checkProject(args: CheckToolArgs, config: Config | undefined, cwd: string): Promise<CheckToolResult> {
  const scope = resolveScope(args, config, cwd);
  const { result, titleOf } = await exclusive(() => checkMapsIn(scope.entries, { root: scope.root, checks: config?.checks, profiling: config?.profiling }));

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
  // Only the findings of the page are looked up: the others are not in the answer.
  const page = pageOf(kept, args.offset, args.limit);
  const items = await withTitles(result.root, page.items, (f) => f.file, (f) => titleOf.get(findingKey(f)));
  const findings = { ...page, items };
  const out: CheckToolResult = { root: result.root, maps: result.maps, findings, refused: result.refused, unreadable: result.unreadable };
  // `refused` is relative to the root, and the note names files from their absolute paths.
  const warnings = rootNote(scope, result.refused.map((p) => resolve(scope.root, p)));
  const unread = result.unreadable.length;
  if (unread > 0) {
    warnings.push(
      `${unread} file${unread === 1 ? '' : 's'} could not be read, so nothing in ${unread === 1 ? 'it' : 'them'} was checked: see "unreadable"`,
    );
  }
  if (warnings.length > 0) out.warnings = warnings;
  return out;
}
