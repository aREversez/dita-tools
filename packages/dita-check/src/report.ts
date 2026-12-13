// Reports for the CI systems that show findings next to the code: GitHub's annotations and GitLab's Code Quality.
// Both are pure functions of a result and of the folder the CI system calls the root of the project, because
// that is the folder their paths are relative to, and it is not always the root dita-check was given (a root
// can be a folder of the repository).

import { createHash } from 'node:crypto';
import { isAbsolute, join, relative, sep } from 'node:path';
import type { CheckResult, Finding } from './check';
import { findingLine, scopeLines, summaryLines, type BaselineSummary } from './format';

/** A path as the CI system wants it: relative to `base`, with "/" and no "./"; the path under the root when that is outside `base`. */
function projectPath(result: CheckResult, finding: Finding, base: string): string {
  const fromBase = relative(base, join(result.root, finding.file));
  const parts = fromBase.split(sep);
  // `..` as a whole segment is what leaves `base`; a folder that merely starts with two dots (`..docs`) does not.
  if (fromBase === '' || parts[0] === '..' || isAbsolute(fromBase)) return finding.file;
  return parts.join('/');
}

// The rules of @actions/core: `%` first, so that the sequences added after it are not escaped again.
const escapeData = (s: string): string => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escapeProperty = (s: string): string => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

const GITHUB_LEVEL = { error: 'error', warning: 'warning', info: 'notice' } as const;

/**
 * How many annotations GitHub shows of one severity in a step (ten each of error and warning); it drops the rest
 * without a word, so the findings beyond this are printed as text lines instead of being lost.
 */
export const GITHUB_ANNOTATION_LIMIT = 10;

/**
 * GitHub workflow commands, then the summary and notes of the text report. At most `GITHUB_ANNOTATION_LIMIT`
 * findings of a severity become annotations: a repository with more than that would otherwise show the first
 * few and hide the rest, so the findings the annotations cannot carry follow as the text lines of the text
 * report, with a note that says why.
 */
export function formatGithub(result: CheckResult, where: { base: string }, baseline?: BaselineSummary): string[] {
  const annotated: string[] = [];
  const asText: string[] = [];
  const perLevel = new Map<Finding['severity'], number>();
  for (const f of result.findings) {
    const ofThisSeverity = (perLevel.get(f.severity) ?? 0) + 1;
    perLevel.set(f.severity, ofThisSeverity);
    if (ofThisSeverity > GITHUB_ANNOTATION_LIMIT) {
      asText.push(findingLine(f));
      continue;
    }
    annotated.push(
      `::${GITHUB_LEVEL[f.severity]} file=${escapeProperty(projectPath(result, f, where.base))},line=${f.line},title=${escapeProperty(f.category)}::${escapeData(f.message)}`,
    );
  }
  const one = asText.length === 1;
  const note =
    asText.length === 0
      ? []
      : [`note: ${asText.length} finding${one ? ' follows' : 's follow'} as text, not as annotations: GitHub shows ${GITHUB_ANNOTATION_LIMIT} annotations of a severity in one step`];
  return [...annotated, ...note, ...asText, ...summaryLines(result, baseline), ...scopeLines(result)];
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
