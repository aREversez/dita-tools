// What `dita-check` and the `check` and `project_diagnostics` tools of `dita-mcp` check, in one place, so that the
// two cannot come to report different things for one project: the switches, the reader that notes what it could not
// read, and one run of the checks over a crawl. What each tool does with the result (orphans,
// terminology and baselines in dita-check; paging and the overview in dita-mcp) stays in that tool.
//
// The rules themselves are core's, shared with the editor: the build preset and its option resolution, the
// unreadable-file reader and the publication duplicate filter come from core (see core's CHECK-PARITY.md). What
// stays here is the build tools' own narrower switch list (no web probe) and the single-crawl runner they share.

import {
  buildKeyMapFromMap,
  CHECK_IDS,
  resolveCheckOptions,
  resolveTopicXml,
  runChecks,
  type AnalysisHost,
  type CompletenessOptions,
  type CrawlResult,
  type DitavalFilter,
  type Issue,
} from '@dita-viewer/core';
import { assertDitaMaps, notingReader, publicationDuplicateFilter, type ReadNotes } from '@dita-viewer/core/internal';

export { assertDitaMaps, notingReader, type ReadNotes };

/**
 * The core defaults are Oxygen's. A build also wants to know that two topics share an id and that a key is
 * defined twice, which Oxygen leaves off: core's `build` preset, resolved by the same function the editor uses.
 */
export const CHECK_OPTIONS: CompletenessOptions = resolveCheckOptions({ preset: 'build' }, []);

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
 * The options handed to core: the `build` preset with the caller's switches on top. An undefined value is
 * "not told", not "off"; a name outside the switch list is left to the caller's config reader to refuse.
 */
export function completenessOptions(checks: ChecksOverride | undefined, ditavalFiles: string[]): CompletenessOptions {
  const explicit: ChecksOverride = {};
  for (const flag of CHECK_FLAGS) {
    const on = checks?.[flag];
    if (typeof on === 'boolean') explicit[flag] = on; // an undefined value is "not told", not "off"
  }
  return resolveCheckOptions({ preset: 'build', checks: explicit }, ditavalFiles);
}

export interface CrawlCheckOptions {
  host: AnalysisHost;
  checks?: ChecksOverride;
  /** The DITAVAL file the crawl applied, and the filter read from it. */
  ditaval?: string;
  filter?: DitavalFilter;
}

/**
 * The findings of one crawl: core's completeness checks (including the conkeyref address, `@longdescref` target
 * and content reference loop checks, which core runs from the crawl and the host), keeping only the duplicates
 * whose two sides meet in one publication.
 */
export async function checkCrawl(crawl: CrawlResult, options: CrawlCheckOptions): Promise<Issue[]> {
  const { host, ditaval, filter } = options;
  const runOptions = completenessOptions(options.checks, ditaval === undefined ? [] : [ditaval]);
  const conrefCycles = {
    filter,
    buildKeyMap: (map: string, f?: DitavalFilter) => buildKeyMapFromMap(map, { filter: f }),
    resolveTopic: resolveTopicXml,
  };
  const issues = await runChecks(crawl, runOptions, { host, conrefCycles });
  return publicationDuplicateFilter(crawl, host.path.caseSensitive)(issues);
}