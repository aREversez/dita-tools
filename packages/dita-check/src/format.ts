import type { CheckResult } from './check';

/** The findings as text, one per line in the form editors and CI systems pick up: file:line: severity: message. */
export function formatText(result: CheckResult): string[] {
  const lines = result.findings.map((f) => `${f.file}:${f.line}: ${f.severity}: ${f.message} [${f.category}]`);

  const count = (severity: string): number => result.findings.filter((f) => f.severity === severity).length;
  const parts = (['error', 'warning', 'info'] as const).filter((s) => count(s) > 0).map((s) => `${count(s)} ${s}${count(s) === 1 ? '' : 's'}`);
  lines.push(parts.length === 0 ? 'no issues' : `${result.findings.length} issue${result.findings.length === 1 ? '' : 's'}: ${parts.join(', ')}`);

  if (result.refused.length > 0) {
    lines.push(`note: ${result.refused.length} file${result.refused.length === 1 ? '' : 's'} outside the root ${result.refused.length === 1 ? 'was' : 'were'} not read:`);
    for (const f of result.refused) lines.push(`  ${f}`);
  }
  return lines;
}

/** What `--json` prints: the maps checked, the findings and the files that were refused; nothing that depends on the machine. */
export function formatJson(result: CheckResult): string {
  return JSON.stringify({ maps: result.maps, findings: result.findings, refused: result.refused }, null, 2);
}
