// The check behind `dita-check`: the completeness checks of @dita-viewer/core on a map and everything it
// reaches, inside a read root, reported as plain findings with root-relative paths.

import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  analysisHostFromFileSystem,
  crawlMaps,
  DEFAULT_COMPLETENESS_OPTIONS,
  isPathInside,
  runChecks,
  setReadRoots,
  type CompletenessOptions,
  type IssueCategory,
} from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { readCrawlFilter } from './ditaval';
import type { Severity } from './exitCodes';
import { reportPath } from './paths';
import { enforceRoots } from './readBoundary';
import { findRoot } from './root';

export interface Finding {
  /** Relative to the root, with "/". */
  file: string;
  /** 1-based. */
  line: number;
  severity: Severity;
  category: IssueCategory;
  message: string;
}

export interface CheckOptions {
  /** A DITAVAL to apply; it must be inside the root. */
  ditaval?: string;
  /** What the analysis may read. Default: the repository the map is in, or the map's folder. */
  root?: string;
}

export interface CheckResult {
  /** Absolute. */
  root: string;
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
 * Map roots from the OASIS shells that core 1.1.0 has no default @class for. Without this, a file that has
 * only its DOCTYPE to say what it is would be refused.
 */
const OTHER_MAP_ROOTS = new Set(['subjectScheme', 'learningMap', 'learningBookmap']);

/** By character code: localeCompare follows the language of the machine, which orders Chinese names differently. */
const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export async function check(mapPath: string, options: CheckOptions = {}): Promise<CheckResult> {
  const map = resolve(mapPath);
  if (!existsSync(map)) throw new Error(`${mapPath}: no such file`);
  if (!statSync(map).isFile()) throw new Error(`${mapPath}: not a file`);
  const root = resolve(options.root ?? findRoot(map));
  if (!existsSync(root)) throw new Error(`${options.root}: no such folder`);
  if (!statSync(root).isDirectory()) throw new Error(`${options.root}: the root is not a folder`);
  if (!isPathInside(root, map)) throw new Error(`${mapPath} is outside the root ${root}`);

  let ditaval: string | undefined;
  let filter;
  if (options.ditaval !== undefined) {
    ditaval = resolve(options.ditaval);
    if (!isPathInside(root, ditaval)) throw new Error(`${options.ditaval} is outside the root ${root}`);
    filter = readCrawlFilter(ditaval);
  }

  const boundary = enforceRoots(analysisHostFromFileSystem(nodePlatform), [root]);
  // The renderers and resolvers of core consult this; the crawl is held by the host above. Both, so that a
  // later core that widens one cannot open the other. It is process-wide state: put it back when done.
  setReadRoots([root]);
  try {
    const crawl = await crawlMaps([map], boundary.host, { filter });
    // A topic passes every check on its own, so a wrong path in a build job would stay green. A file that
    // does not parse has no entry here and is reported as a finding.
    const top = crawl.fileRoots.find((f) => f.file === map);
    if (top && !/\bmap\/map\b/.test(top.classValue ?? '') && !OTHER_MAP_ROOTS.has(top.tag)) {
      throw new Error(`${mapPath}: not a DITA map (its root element is <${top.tag}>)`);
    }
    const issues = await runChecks(crawl, { ...CHECK_OPTIONS, ditavalFiles: ditaval ? [ditaval] : [] }, { host: boundary.host });
    const findings = issues
      .map((i): Finding => ({ file: reportPath(root, i.file), line: i.line, severity: i.severity, category: i.category, message: i.message }))
      .sort((a, b) => byCode(a.file, b.file) || a.line - b.line || byCode(a.category, b.category) || byCode(a.message, b.message));
    return { root, findings, refused: boundary.refused().map((p) => reportPath(root, p)) };
  } finally {
    setReadRoots(undefined);
  }
}
