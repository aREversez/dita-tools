// One concise overview of a DITA project for an agent meeting it for the first time: root and configuration,
// maps and publication contexts, bounded counts and examples of the findings `check` reports, what no map reaches,
// and what could not be read or analyzed. Read-only; terminology stays with `dita-check` and is reported as not
// checked here.

import { existsSync, readdirSync, statSync, type Dirent } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { isPathInside, setReadRoots, type DitavalFilter } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { MAX_INDEXED_FILES, OUTPUT_FOLDERS, unreadableCodes, unreadableNames, walkFiles, type ListFolder } from 'dita-refactor';
import { asOnDisk, findRoot, readCrawlFilter, reportPath, rootNote, samePath } from 'dita-project';
import {
  addFinding,
  analysisBoundary,
  analyzeRun,
  CHECK_FLAGS,
  encodingFinding,
  findingKey,
  reachRun,
  type AnalysisRun,
  type Finding,
  type ReachOutcome,
  type Severity,
} from './analysis';
import type { Config } from './config';
import { exclusive } from './exclusive';
import { normPath } from './extra';
import { byCode } from './order';
import type { ScopeArgs } from './project';
import { withTitles, type TitleOf } from './titles';

/** For tests: the folder lister the inventory walk uses; the default reads the disk. */
export interface DiagnosticsOptions {
  /** The read ceiling of the server (`--root` or the config root); a call may not leave it. */
  ceiling?: string;
  listFolder?: ListFolder;
  /** The client's workspace folders, when there are several and so none of them was taken as the root. */
  workspaceFolders?: readonly string[];
}

export type DiagnosticStatus = 'analyzed' | 'skipped' | 'failed';

export interface DiagnosticsConfig {
  status: 'loaded' | 'none';
  /** Relative to the root, or absolute when the config file is outside it. */
  file?: string;
  /** Checks switched off in dita-check.json; findings do not include them. */
  disabledChecks?: string[];
}

export interface DiagnosticsMapEntry {
  map: string;
  ditaval?: string;
  status: DiagnosticStatus;
}

export interface DiagnosticsDiscovered {
  count: number;
  examples: string[];
  complete: boolean;
}

export interface DiagnosticsMaps {
  configured: DiagnosticsMapEntry[];
  discovered: DiagnosticsDiscovered;
}

export interface DiagnosticsFilters {
  /** All that were found, also those `paths` leaves out. */
  count: number;
  /** Relative paths of the `.ditaval` files found under the root, sorted, at most `FILTER_LIMIT`. */
  paths: string[];
  complete: boolean;
}

export interface DiagnosticsProjectInventory {
  files: number;
  /** `.dita` files, by extension. */
  dita: number;
  /** `.ditamap` or `.bookmap` files, by extension. */
  maps: number;
  /** Everything else, including `.xml` files. */
  other: number;
  complete: boolean;
  unreadableFolders: number;
}

export interface DiagnosticsReachable {
  files: number;
  topics: number;
  maps: number;
  resources: number;
}

export interface DiagnosticsUnreferenced {
  total: number;
  examples: string[];
}

export interface DiagnosticsInventory {
  project?: DiagnosticsProjectInventory;
  reachable?: DiagnosticsReachable;
  unreferenced?: DiagnosticsUnreferenced;
}

export interface DiagnosticsRun {
  maps: string[];
  ditaval?: string;
  status: DiagnosticStatus;
  findings: number;
}

export interface DiagnosticsFindings {
  total: number;
  bySeverity: Record<Severity, number>;
  byCategory: Record<string, number>;
  examples: Array<Finding & { topicTitle?: string }>;
}

export interface DiagnosticsPaths {
  total: number;
  examples: string[];
}

export interface DiagnosticsAnalysis {
  status: 'complete' | 'partial' | 'not_run';
  runs?: DiagnosticsRun[];
  findings?: DiagnosticsFindings;
  refused?: DiagnosticsPaths;
  unreadable?: DiagnosticsPaths;
}

export interface DiagnosticIssue {
  code: string;
  severity: Severity;
  message: string;
  path?: string;
}

export interface DiagnosticsNotChecked {
  area: string;
  configured: boolean;
  reason: string;
}

export interface DiagnosticsNext {
  tool: string;
  args: Record<string, unknown>;
  why: string;
}

export interface DiagnosticsResult {
  /** Absolute. */
  root: string;
  rootGuessed?: true;
  config: DiagnosticsConfig;
  maps: DiagnosticsMaps;
  filters: DiagnosticsFilters;
  inventory: DiagnosticsInventory;
  analysis: DiagnosticsAnalysis;
  issues: DiagnosticIssue[];
  notChecked: DiagnosticsNotChecked[];
  warnings?: string[];
  next: DiagnosticsNext[];
}

export type DiagnosticsArgs = ScopeArgs;

/** How many examples a section carries at most. */
export const EXAMPLE_LIMIT = 3;

/** How many categories the findings examples cover at most: one example per category. */
export const FINDING_EXAMPLE_LIMIT = 5;

/** How many `.ditaval` paths the filters section lists at most. */
export const FILTER_LIMIT = 20;

const severityRank = (s: Severity): number => (s === 'error' ? 2 : s === 'warning' ? 1 : 0);

interface PlannedEntry {
  given: string;
  abs: string;
  ditavalGiven?: string;
  ditavalAbs?: string;
  map?: string;
  ditaval?: string;
  status: 'pending' | DiagnosticStatus;
}

interface PlannedRun {
  ditaval?: string;
  filter?: DitavalFilter;
  entries: PlannedEntry[];
  status: 'pending' | DiagnosticStatus;
  findings: number;
}

/** A name pattern of the unreferenced filters (`*` any run, `?` one character, no case). */
const glob = (pattern: string): RegExp =>
  new RegExp(
    `^${pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace(/\?/g, '.')}$`,
    'i',
  );

// What the inventory walk leaves out, written as filters of the `unreferenced` tool, so that the count here and the
// list the suggested call returns are of the same files. They replace that tool's defaults, so they repeat them:
// `.*` covers hidden files and the folders of version control.
const UNREFERENCED_EXCLUDE_FILES = ['.*', '*.ditaval', '*.xpr'];
const UNREFERENCED_EXCLUDE_FOLDERS = ['.*', 'CVS', '_svn', 'temp', 'out', 'node_modules'];
/** Build output the walk skips at the top of the root only; a filter of the tool matches a folder name anywhere. */
const TOP_BUILD_FOLDERS = ['dist', 'build'];
const MAP_EXTENSIONS = new Set(['.ditamap', '.bookmap']);

/** Files that can point at other files, so that not reading one leaves reachability unknown. */
const REFERRING_EXTENSIONS = new Set(['.dita', '.xml', ...MAP_EXTENSIONS]);

/** The maps that are there to be crawled, each once, whatever became of their checks. */
const readableMaps = (entries: readonly PlannedEntry[]): Array<{ map: string; given: string }> => [
  ...new Map(entries.flatMap((e) => (e.map === undefined ? [] : [[e.map, { map: e.map, given: e.given }] as const]))).values(),
];

/** The path as an answer spells it: relative to the root with "/". */
function shownPath(root: string, path: string): string {
  return reportPath(root, path);
}

/** A config file keeps its absolute path when it lives outside the root, since that is where dita-mcp read it. */
function configShown(root: string, path: string): string {
  const rel = reportPath(root, path);
  return rel === '..' || rel.startsWith('../') || isAbsolute(rel) ? path : rel;
}

/**
 * `isPathInside` follows symbolic links only for a path that exists. A file that is not there (a missing map or
 * DITAVAL) keeps the spelling it was given, and when the root is reached through a link (macOS: /tmp and /var)
 * that spelling is "outside" the root it is in. Such a path is judged by the folder it would be in.
 */
function isInsideRoot(root: string, path: string): boolean {
  if (isPathInside(root, path)) return true;
  if (existsSync(path)) return false;
  let nearest = resolve(path);
  for (let up = dirname(nearest); !existsSync(nearest) && up !== nearest; up = dirname(nearest)) nearest = up;
  return isPathInside(root, nearest);
}

/**
 * The files the unreferenced count is taken over, and the folder filter that makes `unreferenced` look at the same
 * ones. A top-level `dist` or `build` is left out by name, unless a folder further down has that name too: the filter
 * would drop that content with it, so the top one is counted instead.
 */
function unreferencedScope(root: string, scan: ProjectScan, listFolder?: ListFolder): { candidates: string[]; excludeFolders: string[] } {
  const folders = (file: string): string[] => reportPath(root, file).split('/').slice(0, -1);
  const excludeFolders = [...UNREFERENCED_EXCLUDE_FOLDERS];
  const files = [...scan.files];
  const nested = new Set(scan.files.flatMap((file) => folders(file).slice(1)).map((name) => name.toLowerCase()));
  for (const name of TOP_BUILD_FOLDERS) {
    const top = join(root, name);
    if (!existsSync(top) || !statSync(top).isDirectory()) continue;
    if (nested.has(name)) files.push(...walkFiles(top, MAX_INDEXED_FILES, new Set(), visibleFolder(listFolder)).paths);
    else excludeFolders.push(name);
  }
  const skippedFolders = excludeFolders.map(glob);
  const skippedFiles = UNREFERENCED_EXCLUDE_FILES.map(glob);
  const candidates = files.filter(
    (file) =>
      !folders(file).some((folder) => skippedFolders.some((re) => re.test(folder))) &&
      !skippedFiles.some((re) => re.test(basename(file))),
  );
  return { candidates, excludeFolders };
}

function summarizeFindings(found: Iterable<Finding>): DiagnosticsFindings {
  // Crawl order: each run reports its findings in crawl order and runs are added in order, which the Map keeps.
  const ordered = [...found];
  const bySeverity: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  const counts = new Map<string, number>();
  // Per category, the first finding in crawl order among those of its worst severity.
  const worst = new Map<string, Finding>();
  for (const f of ordered) {
    bySeverity[f.severity]++;
    counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
    const kept = worst.get(f.category);
    if (kept === undefined || severityRank(f.severity) > severityRank(kept.severity)) worst.set(f.category, f);
  }
  const byCategory: Record<string, number> = {};
  for (const category of [...counts.keys()].sort(byCode)) byCategory[category] = counts.get(category) as number;
  // One example per category: the worst severity first, so that errors are not crowded out by frequent warnings,
  // then the categories that occur most, so that a dominant category is not left out.
  const rankOf = (category: string): number => severityRank((worst.get(category) as Finding).severity);
  const categories = [...counts.keys()].sort(
    (a, b) => rankOf(b) - rankOf(a) || (counts.get(b) as number) - (counts.get(a) as number) || byCode(a, b),
  );
  return {
    total: ordered.length,
    bySeverity,
    byCategory,
    examples: categories.slice(0, FINDING_EXAMPLE_LIMIT).map((category) => worst.get(category) as Finding),
  };
}

interface ProjectScan {
  files: string[];
  complete: boolean;
  unreadable: Array<{ folder: string; code: string }>;
}

/** A folder lister that leaves hidden entries out. */
function visibleFolder(listFolder?: ListFolder): ListFolder {
  const list: ListFolder = listFolder ?? ((dir) => readdirSync(dir, { withFileTypes: true }));
  return (dir): Dirent[] => list(dir).filter((entry) => !entry.name.startsWith('.'));
}

/** One bounded walk of the project: no hidden folders, no links, no node_modules, no top-level build output. */
function scanProject(root: string, listFolder?: ListFolder): ProjectScan {
  const walked = walkFiles(root, MAX_INDEXED_FILES, OUTPUT_FOLDERS, visibleFolder(listFolder));
  return { files: walked.paths, complete: walked.complete && walked.unreadable.length === 0, unreadable: walked.unreadable };
}

const asList = (values: readonly string[], root: string, limit = EXAMPLE_LIMIT): string[] =>
  values.slice(0, limit).map((p) => shownPath(root, p));

export async function projectDiagnostics(
  args: DiagnosticsArgs,
  config: Config | undefined,
  cwd: string,
  options: DiagnosticsOptions = {},
): Promise<DiagnosticsResult> {
  // The read roots of core are process-wide; one whole overview at a time keeps another call from changing them.
  return exclusive(() => projectDiagnosticsIn(args, config, cwd, options));
}

async function projectDiagnosticsIn(
  args: DiagnosticsArgs,
  config: Config | undefined,
  cwd: string,
  options: DiagnosticsOptions,
): Promise<DiagnosticsResult> {
  const caseSensitive = nodePlatform.path.caseSensitive;
  const issues: DiagnosticIssue[] = [];
  const warnings: string[] = [];
  const addIssue = (code: string, severity: Severity, message: string, path?: string): void => {
    issues.push({ code, severity, message, ...(path === undefined ? {} : { path }) });
  };

  const configured = config?.maps ?? [];
  const mapsArg = args.maps !== undefined && args.maps.length > 0 ? args.maps : undefined;
  if (config === undefined) {
    addIssue('config-absent', 'info', 'No dita-check.json is in use; maps and check defaults come from the call or command line.');
  }

  if (options.workspaceFolders !== undefined) {
    addIssue(
      'several-workspace-folders',
      'warning',
      `The client has several workspace folders, so none was taken as the project; call again with "root" set to one of: ${options.workspaceFolders.join(', ')}`,
    );
  }

  let root: string | undefined;
  let rootFromMap = false;
  let rootFallback = false;
  let rootInvalid = false;
  const validateRoot = (candidate: string, given: string): void => {
    if (!existsSync(candidate)) {
      rootInvalid = true;
      addIssue('root-missing', 'error', `${given}: no such folder`, candidate);
    } else if (!statSync(candidate).isDirectory()) {
      rootInvalid = true;
      addIssue('root-not-folder', 'error', `${given}: the root is not a folder`, candidate);
    }
  };

  if (args.root !== undefined) {
    root = resolve(cwd, args.root);
    validateRoot(root, args.root);
  } else if (config?.root !== undefined) {
    root = resolve(config.root);
    validateRoot(root, config.root);
  }

  let planned: PlannedEntry[] = [];
  if (!rootInvalid) {
    if (root === undefined) {
      if (mapsArg !== undefined) {
        planned = mapsArg.map((given): PlannedEntry => {
          const abs = resolve(cwd, given);
          const known = configured.find((c) => samePath(c.map, abs, caseSensitive));
          return {
            given,
            abs,
            status: 'pending',
            ...(known?.ditaval === undefined ? {} : { ditavalGiven: known.ditaval, ditavalAbs: known.ditaval }),
          };
        });
        root = findRoot(planned[0].abs);
        rootFromMap = true;
      } else if (configured.length > 0) {
        planned = configured.map((e): PlannedEntry => ({
          given: e.map,
          abs: e.map,
          status: 'pending',
          ...(e.ditaval === undefined ? {} : { ditavalGiven: e.ditaval, ditavalAbs: e.ditaval }),
        }));
        root = findRoot(planned[0].abs);
        rootFromMap = true;
      } else {
        root = resolve(cwd);
        rootFallback = true;
      }
    } else {
      if (mapsArg !== undefined) {
        planned = mapsArg.map((given): PlannedEntry => {
          const abs = resolve(root as string, given);
          const known = configured.find((c) => samePath(c.map, abs, caseSensitive));
          return {
            given,
            abs,
            status: 'pending',
            ...(known?.ditaval === undefined ? {} : { ditavalGiven: known.ditaval, ditavalAbs: known.ditaval }),
          };
        });
      } else {
        planned = configured.map((e): PlannedEntry => ({
          given: e.map,
          abs: e.map,
          status: 'pending',
          ...(e.ditaval === undefined ? {} : { ditavalGiven: e.ditaval, ditavalAbs: e.ditaval }),
        }));
      }
    }
    validateRoot(root, root);
  }

  if (root === undefined) throw new Error('the project root could not be resolved');

  const disabledChecks = CHECK_FLAGS.filter((flag) => config?.checks?.[flag] === false);
  const configInfo: DiagnosticsConfig = config === undefined
    ? { status: 'none' }
    : { status: 'loaded', file: configShown(root, config.file), ...(disabledChecks.length === 0 ? {} : { disabledChecks }) };

  const notChecked: DiagnosticsNotChecked[] = [
    {
      area: 'terminology',
      configured: (config?.terms?.length ?? 0) > 0,
      reason:
        (config?.terms?.length ?? 0) > 0
          ? 'Terminology is configured in dita-check.json but is checked by dita-check, not by project_diagnostics.'
          : 'Terminology is checked by dita-check, not by project_diagnostics.',
    },
  ];

  if (disabledChecks.length > 0) {
    warnings.push(
      `${disabledChecks.length} check${disabledChecks.length === 1 ? ' is' : 's are'} switched off in dita-check.json (${disabledChecks.join(', ')}): findings do not include ${disabledChecks.length === 1 ? 'it' : 'them'}`,
    );
  }
  if ((config?.orphansIgnore?.length ?? 0) > 0) {
    warnings.push('orphans.ignore in dita-check.json is not applied: inventory.unreferenced uses the unreferenced defaults');
  }
  if (config?.baseline !== undefined) {
    warnings.push('baseline in dita-check.json is not applied: findings are not baselined');
  }

  let rootGuessed = false;
  if (!rootInvalid) {
    if (rootFallback) {
      rootGuessed = true;
      const tooWide = dirname(root) === root || samePath(root, homedir(), caseSensitive);
      if (tooWide) {
        addIssue('root-undetermined', 'warning', `No root or map is named and ${root} is not a project folder to scan; name "root" or a map.`);
      }
    } else if (rootFromMap) {
      rootGuessed = args.rootGuessed === true || !existsSync(`${root}/.git`);
    } else {
      rootGuessed = args.rootGuessed === true;
    }
    if (options.ceiling !== undefined && !isPathInside(options.ceiling, root)) {
      throw new Error(`${root} is outside what this server may read (${options.ceiling}); start dita-mcp with --root to widen it`);
    }
  }

  const emptyResult = (): DiagnosticsResult => ({
    root: root as string,
    ...(rootGuessed ? { rootGuessed: true as const } : {}),
    config: configInfo,
    maps: { configured: [], discovered: { count: 0, examples: [], complete: false } },
    filters: { count: 0, paths: [], complete: false },
    inventory: {},
    analysis: { status: 'not_run' },
    issues,
    notChecked,
    ...(warnings.length === 0 ? {} : { warnings }),
    next: [],
  });

  if (rootInvalid) return emptyResult();

  // The project walk supplies the inventory, discovered maps and unreferenced candidates. It reads no file contents.
  const tooWide = rootFallback && (dirname(root) === root || samePath(root, homedir(), caseSensitive));
  const scan = tooWide ? undefined : scanProject(root, options.listFolder);
  if (scan !== undefined && scan.unreadable.length > 0) {
    const names = unreadableNames(scan.unreadable, (p) => reportPath(root, p), EXAMPLE_LIMIT);
    warnings.push(
      `${scan.unreadable.length} project folder${scan.unreadable.length === 1 ? '' : 's'} could not be read (${unreadableCodes(scan.unreadable)}), so the project inventory is incomplete: ${names}`,
    );
  }

  // A DITAVAL in the call replaces the one of the config before that config DITAVAL is checked, as resolveScope does.
  const overridePath = args.ditaval === undefined ? undefined : resolve(root, args.ditaval);
  let overrideChecked = false;
  let overrideInvalid = false;
  let callDitaval: string | undefined;
  const checkOverride = (): boolean => {
    if (overrideChecked || overridePath === undefined || args.ditaval === undefined) return overrideInvalid;
    overrideChecked = true;
    if (!isInsideRoot(root as string, overridePath)) {
      overrideInvalid = true;
      addIssue('ditaval-outside-root', 'error', `${args.ditaval} is outside the root ${root}`, shownPath(root as string, overridePath));
    } else if (!existsSync(overridePath)) {
      overrideInvalid = true;
      addIssue('ditaval-missing', 'error', `${args.ditaval}: no such file`, shownPath(root as string, overridePath));
    } else if (!statSync(overridePath).isFile()) {
      overrideInvalid = true;
      addIssue('ditaval-not-file', 'error', `${args.ditaval}: not a file`, shownPath(root as string, overridePath));
    } else {
      try {
        callDitaval = asOnDisk(root as string, args.ditaval, overridePath);
      } catch (err) {
        overrideInvalid = true;
        addIssue('ditaval-missing', 'error', err instanceof Error ? err.message : String(err), shownPath(root as string, overridePath));
      }
    }
    return overrideInvalid;
  };

  // Validate each map and its DITAVAL, keeping a broken entry as an issue rather than failing the whole overview.
  const entries: PlannedEntry[] = [];
  const validKeys = new Set<string>();
  for (const raw of planned) {
    let map = raw.abs;
    if (!isInsideRoot(root, map)) {
      raw.status = 'skipped';
      entries.push(raw);
      addIssue('map-outside-root', 'error', `${raw.given} is outside the root ${root}`, shownPath(root, map));
      continue;
    }
    if (!existsSync(map)) {
      raw.status = 'skipped';
      entries.push(raw);
      addIssue('map-missing', 'error', `${raw.given}: no such file`, shownPath(root, map));
      continue;
    }
    if (!statSync(map).isFile()) {
      raw.status = 'skipped';
      entries.push(raw);
      addIssue(
        'map-not-file',
        'error',
        statSync(map).isDirectory() ? `${raw.given}: a folder, not a file: name a .ditamap or .bookmap in it` : `${raw.given}: not a file`,
        shownPath(root, map),
      );
      continue;
    }
    try {
      map = asOnDisk(root, raw.given, map);
    } catch (err) {
      raw.status = 'skipped';
      entries.push(raw);
      addIssue('map-missing', 'error', err instanceof Error ? err.message : String(err), shownPath(root, map));
      continue;
    }
    raw.map = map;

    if (args.ditaval !== undefined) {
      if (checkOverride()) {
        raw.status = 'skipped';
        entries.push(raw);
        continue;
      }
      raw.ditavalGiven = args.ditaval;
      raw.ditavalAbs = overridePath;
      raw.ditaval = callDitaval;
    } else if (raw.ditavalAbs !== undefined) {
      let ditaval = raw.ditavalAbs;
      if (!isInsideRoot(root, ditaval)) {
        raw.status = 'skipped';
        entries.push(raw);
        addIssue('ditaval-outside-root', 'error', `${raw.ditavalGiven ?? ditaval} is outside the root ${root}`, shownPath(root, ditaval));
        continue;
      }
      if (!existsSync(ditaval)) {
        raw.status = 'skipped';
        entries.push(raw);
        addIssue('ditaval-missing', 'error', `${raw.ditavalGiven ?? ditaval}: no such file`, shownPath(root, ditaval));
        continue;
      }
      if (!statSync(ditaval).isFile()) {
        raw.status = 'skipped';
        entries.push(raw);
        addIssue('ditaval-not-file', 'error', `${raw.ditavalGiven ?? ditaval}: not a file`, shownPath(root, ditaval));
        continue;
      }
      try {
        ditaval = asOnDisk(root, raw.ditavalGiven ?? ditaval, ditaval);
      } catch (err) {
        raw.status = 'skipped';
        entries.push(raw);
        addIssue('ditaval-missing', 'error', err instanceof Error ? err.message : String(err), shownPath(root, ditaval));
        continue;
      }
      raw.ditaval = ditaval;
    }

    const key = `${raw.ditaval === undefined ? '' : normPath(raw.ditaval, true)}\u0000${normPath(map, true)}`;
    if (validKeys.has(key)) continue;
    validKeys.add(key);
    entries.push(raw);
  }

  if (planned.length === 0) addIssue('no-maps', 'info', 'No map is configured or named; maps and structure were scanned but checks were not run.');

  const pending = entries.filter((entry) => entry.status === 'pending' && entry.map !== undefined);
  const groups = new Map<string, PlannedEntry[]>();
  for (const entry of pending) {
    const key = entry.ditaval ?? '';
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }

  const runs: PlannedRun[] = [];
  const filters = new Map<string, DitavalFilter | Error>();
  for (const group of groups.values()) {
    const ditaval = group[0].ditaval;
    let filter: DitavalFilter | undefined;
    if (ditaval !== undefined) {
      let known = filters.get(ditaval);
      if (known === undefined) {
        try {
          known = readCrawlFilter(ditaval);
        } catch (err) {
          known = err instanceof Error ? err : new Error(String(err));
        }
        filters.set(ditaval, known);
      }
      if (known instanceof Error) {
        for (const entry of group) entry.status = 'skipped';
        runs.push({ ditaval, entries: group, status: 'skipped', findings: 0 });
        addIssue('ditaval-invalid', 'error', known.message, shownPath(root, ditaval));
        continue;
      }
      filter = known;
    }
    runs.push({ ditaval, ...(filter === undefined ? {} : { filter }), entries: group, status: 'pending', findings: 0 });
  }

  const found = new Map<string, Finding>();
  // By finding key: the titles of the run that reported the finding, the first one when several did.
  const titleOf = new Map<string, TitleOf>();
  const unreadableAbs = new Set<string>();
  let reachable: ReachOutcome | undefined;
  let refusedAbs: string[] = [];
  const anyDitaval = runs.some((run) => run.ditaval !== undefined);
  let successful = 0;

  if (runs.some((run) => run.status === 'pending')) {
    const boundary = analysisBoundary(root);
    setReadRoots([root]);
    try {
      const notUtf8 = new Set<string>();
      for (const run of runs) {
        if (run.status !== 'pending') continue;
        const input: AnalysisRun = {
          maps: [...new Map(run.entries.map((e) => [e.map as string, { map: e.map as string, given: e.given }])).values()],
          ...(run.ditaval === undefined ? {} : { ditaval: run.ditaval, filter: run.filter }),
        };
        try {
          const outcome = await analyzeRun(input, root, boundary.host, config?.checks);
          run.status = 'analyzed';
          run.findings = outcome.findings.length;
          successful++;
          for (const f of outcome.findings) {
            addFinding(found, f);
            if (!titleOf.has(findingKey(f))) titleOf.set(findingKey(f), outcome.titleOf);
          }
          for (const path of outcome.notUtf8) notUtf8.add(path);
          for (const path of outcome.unreadable) unreadableAbs.add(path);
          for (const entry of run.entries) entry.status = 'analyzed';
          if (!anyDitaval) reachable = outcome;
        } catch (err) {
          run.status = 'failed';
          run.findings = 0;
          for (const entry of run.entries) entry.status = 'failed';
          const message = err instanceof Error ? err.message : String(err);
          addIssue(/not a DITA map/.test(message) ? 'not-a-dita-map' : 'run-failed', 'error', message);
        }
      }
      // What a map points at does not depend on its DITAVAL or on its checks having run: a map that was skipped or
      // failed still has to count here, or the files only it uses would be listed as unused.
      if (anyDitaval || entries.some((entry) => entry.map !== undefined && entry.status !== 'analyzed')) {
        reachable = undefined;
        try {
          const outcome = await reachRun({ maps: readableMaps(entries) }, boundary.host);
          reachable = outcome;
          for (const path of outcome.unreadable) unreadableAbs.add(path);
        } catch (err) {
          addIssue(
            'run-failed',
            'error',
            `The unfiltered crawl for unreferenced files failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
      for (const path of notUtf8) addFinding(found, encodingFinding(root, path));
      refusedAbs = boundary.refused();
    } finally {
      setReadRoots(undefined);
    }
  }

  const configuredOut: DiagnosticsMapEntry[] = entries.map((entry) => ({
    map: shownPath(root, entry.map ?? entry.abs),
    ...(entry.ditaval === undefined ? {} : { ditaval: shownPath(root, entry.ditaval) }),
    status: entry.status === 'pending' ? 'skipped' : entry.status,
  }));

  const discoveredAbs = scan === undefined ? [] : scan.files.filter((file) => MAP_EXTENSIONS.has(extname(file).toLowerCase()));
  const discovered: DiagnosticsDiscovered = {
    count: discoveredAbs.length,
    examples: asList(discoveredAbs, root),
    complete: scan?.complete ?? false,
  };

  // The `.ditaval` files the same project walk found: a hint of the filters that exist, not a pairing with maps.
  const filterAbs = scan === undefined ? [] : scan.files.filter((file) => extname(file).toLowerCase() === '.ditaval');
  const filtersOut: DiagnosticsFilters = {
    count: filterAbs.length,
    paths: filterAbs.map((file) => shownPath(root, file)).sort(byCode).slice(0, FILTER_LIMIT),
    complete: scan?.complete ?? false,
  };

  const project = scan === undefined
    ? undefined
    : {
        files: scan.files.length,
        dita: scan.files.filter((file) => extname(file).toLowerCase() === '.dita').length,
        maps: discoveredAbs.length,
        other: scan.files.length - scan.files.filter((file) => extname(file).toLowerCase() === '.dita').length - discoveredAbs.length,
        complete: scan.complete,
        unreadableFolders: scan.unreadable.length,
      };

  const reachableOut = scan === undefined || reachable === undefined
    ? undefined
    : (() => {
        const projectByKey = new Map<string, string>();
        for (const file of scan.files) projectByKey.set(normPath(file, true), file);
        const reachKeys = new Set(reachable.reachable);
        const topicKeys = new Set(reachable.topics);
        const mapKeys = new Set(reachable.maps);
        const reached = [...projectByKey.entries()].filter(([key]) => reachKeys.has(key));
        let topics = 0;
        let maps = 0;
        let resources = 0;
        for (const [key] of reached) {
          if (mapKeys.has(key)) maps++;
          else if (topicKeys.has(key)) topics++;
          else resources++;
        }
        return { files: reached.length, topics, maps, resources };
      })();

  // "Unreferenced" is a claim that nothing uses a file, and an agent may delete on it. With part of what the maps
  // reach unread, it cannot be made.
  const gaps: string[] = [];
  const unopened = entries.filter((entry) => entry.map === undefined).length;
  const unparsed = reachable?.unparsed.length ?? 0;
  const outside = refusedAbs.filter((p) => REFERRING_EXTENSIONS.has(extname(p).toLowerCase()) && existsSync(p)).length;
  if (unopened > 0) gaps.push(`${unopened} map${unopened === 1 ? '' : 's'} could not be opened`);
  if (unreadableAbs.size > 0) gaps.push(`${unreadableAbs.size} file${unreadableAbs.size === 1 ? '' : 's'} could not be read`);
  if (unparsed > 0) gaps.push(`${unparsed} file${unparsed === 1 ? ' is' : 's are'} not well-formed XML`);
  if (outside > 0) gaps.push(`${outside} file${outside === 1 ? '' : 's'} outside the root ${outside === 1 ? 'was' : 'were'} not read`);
  if (reachable !== undefined && gaps.length > 0) {
    warnings.push(
      `inventory.unreferenced is left out, and inventory.reachable may be too low: ${gaps.join(', ')}, so a file used only from there would be listed as unused`,
    );
  }

  let unreferenced: DiagnosticsUnreferenced | undefined;
  let excludeFolders: string[] = [];
  if (scan !== undefined && reachable !== undefined && gaps.length === 0) {
    const reachKeys = new Set(reachable.reachable);
    const searched = unreferencedScope(root, scan, options.listFolder);
    excludeFolders = searched.excludeFolders;
    const unref = searched.candidates
      .filter((file) => !reachKeys.has(normPath(file, true)))
      .map((file) => shownPath(root, file))
      .sort(byCode);
    unreferenced = { total: unref.length, examples: unref.slice(0, EXAMPLE_LIMIT) };
  }

  const findings = summarizeFindings(found.values());
  findings.examples = await withTitles(root, findings.examples, (f) => f.file, (f) => titleOf.get(findingKey(f)));
  const refusedRel = [...new Set(refusedAbs.map((p) => shownPath(root, p)))].sort(byCode);
  const unreadableRel = [...new Set([...unreadableAbs].map((p) => shownPath(root, p)))].sort(byCode);

  let status: DiagnosticsAnalysis['status'];
  if (successful === 0) status = 'not_run';
  else if (
    entries.some((entry) => entry.status !== 'analyzed') ||
    runs.some((run) => run.status !== 'analyzed') ||
    refusedAbs.length > 0 ||
    unreadableAbs.size > 0
  ) {
    status = 'partial';
  } else status = 'complete';

  const analysis: DiagnosticsAnalysis =
    status === 'not_run'
      ? { status }
      : {
          status,
          runs: runs.map((run) => ({
            maps: [...new Set(run.entries.map((e) => shownPath(root, e.map as string)))],
            ...(run.ditaval === undefined ? {} : { ditaval: shownPath(root, run.ditaval) }),
            status: run.status === 'pending' ? 'skipped' : run.status,
            findings: run.findings,
          })),
          findings,
          refused: { total: refusedRel.length, examples: refusedRel.slice(0, EXAMPLE_LIMIT) },
          unreadable: { total: unreadableRel.length, examples: unreadableRel.slice(0, EXAMPLE_LIMIT) },
        };

  if (rootGuessed && refusedAbs.length > 0) {
    warnings.push(
      ...rootNote(
        { root, rootGuessed },
        refusedAbs,
        'so what they hold is missing from this answer. Call again with "root" set to the folder of the whole project',
      ),
    );
  }

  const analyzed = entries.filter((entry) => entry.status === 'analyzed' && entry.map !== undefined);
  const analyzedMaps = [...new Set(analyzed.map((entry) => entry.map as string))];
  const firstMap = analyzed[0]?.map ?? discoveredAbs[0];
  const overrideDitaval =
    args.ditaval !== undefined && analyzed.length > 0 ? shownPath(root, resolve(root, args.ditaval)) : undefined;
  const next: DiagnosticsNext[] = [];
  if (status !== 'not_run' && findings.total > 0 && analyzedMaps.length > 0) {
    next.push({
      tool: 'check',
      args: {
        root,
        maps: analyzedMaps,
        ...(overrideDitaval === undefined ? {} : { ditaval: overrideDitaval }),
        ...(findings.bySeverity.error > 0 ? { severity: 'error' } : {}),
      },
      why:
        findings.bySeverity.error > 0
          ? `List the ${findings.bySeverity.error} error finding${findings.bySeverity.error === 1 ? '' : 's'} with file and line.`
          : `List the ${findings.total} finding${findings.total === 1 ? '' : 's'} with file and line.`,
    });
  }
  // The suggested call has to start from every map counted here, and resolves each map's config DITAVAL, so one that
  // is not there would make it fail.
  const reachedFrom = readableMaps(entries).map((m) => m.map);
  const callable = reachedFrom.every((map) => {
    const ditaval = configured.find((c) => samePath(c.map, map, caseSensitive))?.ditaval;
    return ditaval === undefined || (isPathInside(root, ditaval) && existsSync(ditaval) && statSync(ditaval).isFile());
  });
  if (unreferenced !== undefined && unreferenced.total > 0 && analyzedMaps.length > 0 && callable) {
    next.push({
      tool: 'unreferenced',
      args: { root, maps: reachedFrom, exclude: UNREFERENCED_EXCLUDE_FILES.join(','), excludeFolders: excludeFolders.join(',') },
      why: `List the ${unreferenced.total} file${unreferenced.total === 1 ? '' : 's'} no map reaches.`,
    });
  }
  if (firstMap !== undefined && next.length < 3) {
    next.push({
      tool: 'map_outline',
      args: {
        root,
        maps: [firstMap],
        ...(overrideDitaval !== undefined ? { ditaval: overrideDitaval } : {}),
      },
      why: `Show the navigation structure of ${shownPath(root, firstMap)}.`,
    });
  }

  return {
    root,
    ...(rootGuessed ? { rootGuessed: true as const } : {}),
    config: configInfo,
    maps: { configured: configuredOut, discovered },
    filters: filtersOut,
    inventory: {
      ...(project === undefined ? {} : { project }),
      ...(reachableOut === undefined ? {} : { reachable: reachableOut }),
      ...(unreferenced === undefined ? {} : { unreferenced }),
    },
    analysis,
    issues,
    notChecked,
    ...(warnings.length === 0 ? {} : { warnings }),
    next,
  };
}
