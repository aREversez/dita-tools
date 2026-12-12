// Reports for the CI systems that show findings next to the code: GitHub's annotations and GitLab's Code Quality.
// Both are pure functions of a result and of the folder the CI system calls the root of the project, because
// that is the folder their paths are relative to, and it is not always the root dita-check was given (a root
// can be a folder of the repository).

import { createHash } from 'node:crypto';
import { isAbsolute, join, relative, sep } from 'node:path';
import type { CheckResult, Finding } from './check';
import { summaryLines, type BaselineSummary } from './format';

/** A path as the CI system wants it: relative to `base`, with "/" and no "./"; the path under the root when that is outside `base`. */
function projectPath(result: CheckResult, finding: Finding, base: string): string {
  const fromBase = relative(base, join(result.root, finding.file));
  if (fromBase === '' || fromBase.startsWith('..') || isAbsolute(fromBase)) return finding.file;
  return fromBase.split(sep).join('/');
}

// The rules of @actions/core: `%` first, so that the sequences added after it are not escaped again.
const escapeData = (s: string): string => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escapeProperty = (s: string): string => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

const GITHUB_LEVEL = { error: 'error', warning: 'warning', info: 'notice' } as const;

/**
 * GitHub workflow commands, one annotation per finding, then the summary and notes of the text report. The
 * findings are not repeated as text: an annotation already shows in the job log.
 */
export function formatGithub(result: CheckResult, where: { base: string }, baseline?: BaselineSummary): string[] {
  const annotations = result.findings.map(
    (f) =>
      `::${GITHUB_LEVEL[f.severity]} file=${escapeProperty(projectPath(result, f, where.base))},line=${f.line},title=${escapeProperty(f.category)}::${escapeData(f.message)}`,
  );
  return [...annotations, ...summaryLines(result, baseline)];
}

const GITLAB_SEVERITY = { error: 'major', warning: 'minor', info: 'info' } as const;

/**
 * GitLab's Code Quality report: one JSON array, to be saved as a file and declared as a `codequality` artifact.
 * The fingerprint identifies an issue the way the baseline does, by file, category and message and not by line,
 * with the position among identical findings added so that two of them are two issues; so an issue that only
 * moves keeps its fingerprint, and GitLab does not report it as fixed and new.
 */
export function formatGitlab(result: CheckResult, where: { base: string }): string {
  const seen = new Map<string, number>();
  const entries = result.findings.map((f) => {
    const key = JSON.stringify([f.file, f.category, f.message]);
    const nth = seen.get(key) ?? 0;
    seen.set(key, nth + 1);
    return {
      description: f.message,
      check_name: f.category,
      fingerprint: createHash('sha256').update(JSON.stringify([f.file, f.category, f.message, nth])).digest('hex'),
      severity: GITLAB_SEVERITY[f.severity],
      location: { path: projectPath(result, f, where.base), lines: { begin: f.line } },
    };
  });
  return JSON.stringify(entries, null, 2);
}
