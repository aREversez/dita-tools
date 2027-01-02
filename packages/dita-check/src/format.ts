import { titleAdder } from 'dita-project';
import type { CheckResult, Finding } from './check';
import { byCode } from './order';

/** What the baseline did to a result: how many findings it covered and how many entries of it no longer occur. */
export interface BaselineSummary {
  known: number;
  stale: number;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** One line per finding, in the form editors and CI systems pick up: file:line: severity: message. */
export function findingLine(f: Finding): string {
  return `${f.file}:${f.line}: ${f.severity}: ${f.message} [${f.category}]`;
}

function findingLines(result: CheckResult): string[] {
  return result.findings.map(findingLine);
}

/**
 * The count, and the notes about the baseline and about files that were not read. With a baseline,
 * `result.findings` holds only the findings it did not cover, and the count says "new".
 */
export function summaryLines(result: CheckResult, baseline?: BaselineSummary): string[] {
  const lines: string[] = [];
  const count = (severity: string): number => result.findings.filter((f) => f.severity === severity).length;
  const parts = (['error', 'warning', 'info'] as const).filter((s) => count(s) > 0).map((s) => `${count(s)} ${s}${count(s) === 1 ? '' : 's'}`);
  const kind = baseline ? 'new issue' : 'issue';
  lines.push(parts.length === 0 ? `no ${kind}s` : `${plural(result.findings.length, kind, `${kind}s`)}: ${parts.join(', ')}`);

  if (baseline && baseline.known > 0) {
    lines.push(`note: ${plural(baseline.known, 'known issue is', 'known issues are')} in the baseline`);
  }
  if (baseline && baseline.stale > 0) {
    lines.push(
      baseline.stale === 1
        ? 'note: 1 known issue in the baseline no longer occurs; --update-baseline removes it'
        : `note: ${baseline.stale} known issues in the baseline no longer occur; --update-baseline removes them`,
    );
  }
  if (result.refused.length > 0) {
    lines.push(`note: ${result.refused.length} file${result.refused.length === 1 ? '' : 's'} outside the root ${result.refused.length === 1 ? 'was' : 'were'} not read:`);
    for (const f of result.refused) lines.push(`  ${f}`);
    if (result.rootGuessed === true) {
      lines.push(
        'note: no repository was found above the map and no root was named, so the root is the folder of the map; ' +
          'a reference that leaves it is reported as missing. Pass --root with the folder of the whole project',
      );
    }
  }
  return lines;
}

// What each switch looks for, in the words of the report. `reportProfilingPreferences` compares against the
// `profiling` preferences the config gives; without them it only says they are not configured.
const LOOKED_FOR = [
  ['checkNonDita', 'images and other files'],
  ['checkNonDita', 'the spelling and form of references'],
  ['batchValidate', 'XML and DITA structure'],
  ['reportUnreferencedLinks', 'links to topics in no map'],
  ['reportTableProblems', 'table layout'],
  ['checkDuplicateTopicIds', 'duplicate topic ids'],
  ['reportDuplicateKeys', 'duplicate keys'],
  ['reportUnreferencedKeys', 'unused keys'],
  ['reportUnreferencedReusable', 'unused reusable elements'],
  ['reportMultipleRefs', 'topics referenced more than once'],
  ['reportOutsideMapFolder', 'references outside the map folder'],
  ['identifyProfilingConflicts', 'profiling conflicts'],
  ['reportProfilingPreferences', 'profiling preferences'],
] as const;

/** The checks that are on unless a config file says otherwise; one of these switched off is worth saying. */
const USUAL = new Set<string>(['checkNonDita', 'batchValidate', 'reportUnreferencedLinks', 'reportTableProblems', 'checkDuplicateTopicIds', 'reportDuplicateKeys']);

/**
 * What was looked at and what was not, so that "no issues" is not read as "nothing is wrong". Empty for a result
 * that does not say what its run looked at.
 */
export function scopeLines(result: CheckResult): string[] {
  const scope = result.scope;
  if (!scope) return [];
  const looked = ['missing topics and maps', 'undefined keys', 'files that are not UTF-8', 'content reference cycles', ...LOOKED_FOR.filter(([flag]) => scope.checks[flag]).map(([, words]) => words)];
  if (scope.orphans) looked.push(scope.orphansSkipped === undefined ? 'topics no map reaches' : `topics no map reaches (partly: ${plural(scope.orphansSkipped, 'folder', 'folders')} could not be read)`);
  if (scope.terms) looked.push('forbidden terms');
  const not = ['schema validity', ...LOOKED_FOR.filter(([flag]) => USUAL.has(flag) && !scope.checks[flag]).map(([, words]) => `${words} (switched off)`)];
  if (scope.terms) not.push('terms in map titles');
  if (scope.termsSkipped) not.push(`terms in ${scope.termsSkipped} ${scope.termsSkipped === 1 ? 'block' : 'blocks'} with no xml:lang`);
  if (!scope.orphans) not.push(`topics no map reaches (${scope.orphansLeftOut ? 'a file could not be read' : 'set "orphans" in dita-check.json'})`);
  const filtered = scope.filtered ? ', filtered by DITAVAL' : '';
  return [
    `checked: ${plural(scope.files, 'DITA file', 'DITA files')}, starting from ${plural(result.maps.length, 'map', 'maps')}${filtered}`,
    `looked for: ${looked.join(', ')}`,
    `not checked: ${not.join('; ')}`,
  ];
}

/** The findings as text, then the summary, then `repair` (the hint of repair.ts) when there is one. */
export function formatText(result: CheckResult, baseline?: BaselineSummary, repair: readonly string[] = []): string[] {
  return [...findingLines(result), ...summaryLines(result, baseline), ...repair, ...scopeLines(result)];
}

/**
 * What `--json` prints: the maps checked, the findings (only the new ones when a baseline is used, with its
 * counts), the files that were refused and, under `scope`, how far the run looked; nothing that depends on the machine.
 * A finding about a file with a title carries it as `topicTitle`, added here so that the baseline and the exit code
 * never see it: the title as the publication of the run shows it (`resolvedTitles`), else the raw one of the file.
 */
export function formatJson(result: CheckResult, baseline?: BaselineSummary): string {
  const s = result.scope;
  const scope = s && {
    files: s.files,
    filtered: s.filtered,
    orphans: s.orphans,
    orphansSkipped: s.orphansSkipped ?? 0,
    terms: s.terms === true,
    termsSkipped: s.termsSkipped ?? 0,
  };
  // Counts of the findings below (with a baseline, the new ones), so that a gate need not add them up itself.
  const severity: Record<Finding['severity'], number> = { error: 0, warning: 0, info: 0 };
  const category = new Map<string, number>();
  for (const f of result.findings) {
    severity[f.severity]++;
    category.set(f.category, (category.get(f.category) ?? 0) + 1);
  }
  const summary = { total: result.findings.length, severity, category: Object.fromEntries([...category].sort(([a], [b]) => byCode(a, b))) };
  const titled = titleAdder(result.root);
  const findings = result.findings.map((f) => {
    const title = result.resolvedTitles?.get(f);
    return title === undefined ? titled(f, f.file) : { ...f, topicTitle: title };
  });
  return JSON.stringify(
    { maps: result.maps, ...(baseline ? { baseline: { known: baseline.known, stale: baseline.stale } } : {}), summary, findings, refused: result.refused, ...(scope ? { scope } : {}) },
    null,
    2,
  );
}
