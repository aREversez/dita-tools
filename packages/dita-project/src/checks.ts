// What `dita-check` and the `check` and `project_diagnostics` tools of `dita-mcp` check, in one place, so that the
// two cannot come to report different things for one project: the switches, the reader that notes what it could not
// read or decode, and one run of the checks over a crawl. What each tool does with the result (orphans,
// terminology and baselines in dita-check; paging and the overview in dita-mcp) stays in that tool.

import {
  buildKeyMapFromMap,
  CHECK_IDS,
  conrefCycleIssues,
  DEFAULT_COMPLETENESS_OPTIONS,
  resolveTopicXml,
  runChecks,
  type AnalysisHost,
  type CompletenessOptions,
  type CrawlResult,
  type DitavalFilter,
  type Issue,
} from '@dita-viewer/core';
import {
  conkeyrefIssues,
  longdescrefIssues,
  normPath,
  publicationDuplicateFilter,
} from './checkAdditions';
import { decodedWithoutLoss } from './encoding';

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
 * `includeRemote`, which only works when the caller gives core a way to reach the web, and these tools do not.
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

/**
 * Throws when a file given as a map is not one. A topic passes every check on its own, so a wrong path in a build
 * job would stay green. A file that does not parse has no entry in the crawl and is reported as a finding.
 */
export function assertDitaMaps(crawl: CrawlResult, maps: Iterable<{ map: string; given: string }>): void {
  for (const { map, given } of maps) {
    const top = crawl.fileRoots.find((f) => f.file === map);
    if (top && !/\bmap\/map\b/.test(top.classValue ?? '') && !OTHER_MAP_ROOTS.has(top.tag)) {
      throw new Error(`${given}: not a DITA map (its root element is <${top.tag}>)`);
    }
  }
}

/** A file that is not there is a finding of the reference that names it, and one outside the root is refused. */
const isUnreadable = (err: unknown): boolean => {
  if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false;
  return !(err instanceof Error && (err.message.startsWith('outside the read root:') || err.message.startsWith('no such file:')));
};

/** What a reader notes while a crawl reads through it; a set or map that is left out is not filled. */
export interface ReadNotes {
  /** Files that are there and could not be read, as absolute paths. */
  unreadable: Set<string>;
  /** Files whose text is not valid UTF-8. */
  notUtf8?: Set<string>;
  /** The text of the files that name a `longdescref`, by normalized path, for `checkCrawl`. */
  longdescTexts?: Map<string, string>;
}

/** `host`, noting what it reads in `notes`. */
export function notingReader(host: AnalysisHost, notes: ReadNotes): AnalysisHost {
  return {
    ...host,
    readFile: async (path: string): Promise<string> => {
      let text: string;
      try {
        text = await host.readFile(path);
      } catch (err) {
        if (isUnreadable(err)) notes.unreadable.add(path);
        throw err;
      }
      // Asked of what the crawl reads, not of what it parsed: a UTF-16 file does not parse and is still to be named.
      if (notes.notUtf8 !== undefined && !decodedWithoutLoss(text, path)) notes.notUtf8.add(path);
      // Kept so that checking those references does not open every file of the project a second time.
      if (notes.longdescTexts !== undefined && /longdescref/i.test(text)) notes.longdescTexts.set(normPath(path, host.path.caseSensitive), text);
      return text;
    },
  };
}

export interface CrawlCheckOptions {
  host: AnalysisHost;
  checks?: ChecksOverride;
  /** The DITAVAL file the crawl applied, and the filter read from it. */
  ditaval?: string;
  filter?: DitavalFilter;
  longdescTexts?: ReadonlyMap<string, string>;
}

/**
 * The findings of one crawl: core's completeness checks (including the content reference loop check, which core
 * runs when the host supplies `conrefCycles`), plus what core leaves out (the element address of a conkeyref and
 * `@longdescref` targets), keeping only the duplicates whose two sides meet in one publication.
 */
export async function checkCrawl(crawl: CrawlResult, options: CrawlCheckOptions): Promise<Issue[]> {
  const { host, ditaval, filter, longdescTexts } = options;
  const runOptions = completenessOptions(options.checks, ditaval === undefined ? [] : [ditaval]);
  const conrefCycles = {
    filter,
    buildKeyMap: (map: string, f?: DitavalFilter) => buildKeyMapFromMap(map, { filter: f }),
    resolveTopic: resolveTopicXml,
  };
  const issues = await runChecks(crawl, runOptions, { host, conrefCycles });
  const extra = [
    ...conkeyrefIssues(crawl, host.path.caseSensitive),
    ...(runOptions.checkNonDita === false ? [] : await longdescrefIssues(crawl, host, filter, longdescTexts)),
    // Core runs its loop check only with checkNonDita; a content reference loop is reported whichever way that
    // switch is set, as it was before the rule moved to core.
    ...(runOptions.checkNonDita === false ? await conrefCycleIssues(crawl, host, conrefCycles) : []),
  ];
  return publicationDuplicateFilter(crawl, host.path.caseSensitive)([...issues, ...extra]);
}
