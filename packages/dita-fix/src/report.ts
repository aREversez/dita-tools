// What a run prints: what it found, what it changed (or would change), what it left, and what it could not take
// into account. A dry run says so on its last line, so a reader who skimmed is not left thinking it was written.

import type { EditLine } from 'dita-refactor';
import type { LinksPlan } from './links';
import type { RenamePlan } from './rename';

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const editLine = (e: EditLine): string => `  ${e.file}:${e.line}:${e.column}  ${e.oldText} -> ${e.newText}`;

const KIND_TEXT = {
  none: 'nothing of that name in the project',
  case: 'a file whose name differs in case only (--accept-case repairs it)',
  multiple: 'several files of that name',
  unique: 'one file of that name',
  submodule: 'inside a git submodule declared in .gitmodules; not repaired by name',
} as const;

export function formatLinks(plan: LinksPlan, write: boolean): string[] {
  const out: string[] = [];
  out.push(`${plural(plan.filesScanned, 'file', 'files')} read; ${plural(plan.brokenReferences, 'reference', 'references')} to ${plural(plan.brokenTargets, 'missing file', 'missing files')}.`);
  if (plan.fixes.length > 0) {
    const references = plan.fixes.reduce((n, f) => n + f.references, 0);
    out.push('', `${write ? 'Repaired' : 'Would repair'} ${plural(plan.fixes.length, 'missing file', 'missing files')}, ${plural(references, 'reference', 'references')}:`);
    for (const fix of plan.fixes) out.push(`  ${fix.target} -> ${fix.to}  (${plural(fix.references, 'reference', 'references')})`);
    out.push('', 'Edits:', ...plan.edits.map(editLine));
  }
  if (plan.left.length > 0) {
    out.push('', `Not repaired, ${plural(plan.left.length, 'missing file needs', 'missing files need')} a decision:`);
    for (const item of plan.left) {
      out.push(`  ${item.target}  (${plural(item.references, 'reference', 'references')}): ${KIND_TEXT[item.kind]}`);
      for (const candidate of item.candidates) out.push(`    ${candidate}`);
    }
  }
  for (const warning of plan.warnings) out.push('', `warning: ${warning}`);
  out.push('', closing(plan.edits.length > 0, write, plan.left.length));
  return out;
}

export function formatRename(plan: RenamePlan, write: boolean): string[] {
  const out: string[] = [];
  out.push(`${write ? 'Renamed' : 'Would rename'} ${plan.isFolder ? 'folder' : 'file'} ${plan.from} -> ${plan.to}${plan.createsFolders ? ' (creating the folders above it)' : ''}`);
  out.push(`${plural(plan.filesScanned, 'file', 'files')} read; ${plural(plan.edits.length, 'reference', 'references')} in ${plural(plan.files.length, 'file', 'files')} ${write ? 'rewritten' : 'to rewrite'}.`);
  if (plan.edits.length > 0) out.push('', 'Edits:', ...plan.edits.map(editLine));
  for (const warning of plan.warnings) out.push('', `warning: ${warning}`);
  out.push('', closing(true, write));
  return out;
}

function closing(changes: boolean, write: boolean, left = 0): string {
  if (left > 0 && !changes) return 'Nothing was written: the references above need a decision first.';
  if (write) return changes ? 'Done. Review the changes with your version control.' : 'Nothing to change.';
  return changes ? 'Dry run: nothing was written. Run again with --write to apply.' : 'Nothing to change.';
}

// The plans carry the text of the files they would write, for the apply step; the JSON report leaves that out.
export function jsonLinks(plan: LinksPlan, write: boolean): string {
  return JSON.stringify({ command: 'links', dryRun: !write, ...plan, files: undefined }, null, 2);
}

export function jsonRename(plan: RenamePlan, write: boolean): string {
  return JSON.stringify({ command: 'rename', dryRun: !write, ...plan, files: undefined, rename: undefined }, null, 2);
}
