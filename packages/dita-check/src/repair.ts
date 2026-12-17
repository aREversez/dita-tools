// The hint that closes a text report: how many findings `dita-fix links` may be able to repair, and the command
// that shows it. Nothing is read from dita-fix: the count is by category, so that a stale report cannot disagree
// with a tool that looks at the files again.

import type { Args } from './args';
import type { CheckResult } from './check';

/**
 * The categories of references to a file that is not there, or that is there under a name that differs in case.
 * What `dita-fix links` does with one depends on the files (a name that exists once is repaired, one that exists
 * in several places or nowhere is only listed), so a finding of these categories is one it may repair.
 */
export const REPAIRABLE_CATEGORIES: ReadonlySet<string> = new Set(['missing-reference', 'missing-resource', 'incorrect-case-reference']);

const SAFE = /^[\w@%+=:,./\\-]+$/;
const quote = (value: string): string => (SAFE.test(value) ? value : `"${value.replace(/"/g, '\\"')}"`);

/**
 * `dita-fix links` with what decides the project: the maps, root, config and DITAVAL of this run, as they were
 * given. What came from `dita-check.json` is not repeated; `dita-fix` reads the same file from the same folder.
 */
export function fixCommand(args: Args): string {
  const parts = ['dita-fix', 'links'];
  for (const map of args.maps) parts.push('--map', quote(map));
  if (args.root !== undefined) parts.push('--root', quote(args.root));
  if (args.config !== undefined) parts.push('--config', quote(args.config));
  if (args.ditaval !== undefined) parts.push('--ditaval', quote(args.ditaval));
  return parts.join(' ');
}

/** Empty when no finding is one `dita-fix links` could repair. */
export function repairLines(result: CheckResult, args: Args): string[] {
  const n = result.findings.filter((f) => REPAIRABLE_CATEGORIES.has(f.category)).length;
  if (n === 0) return [];
  return [
    `note: ${n} ${n === 1 ? 'finding is a broken file reference' : 'findings are broken file references'} that dita-fix links may be able to repair`,
    `  see what it would change: ${fixCommand(args)}   (--write makes the changes)`,
  ];
}
