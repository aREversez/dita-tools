// Text edits: what core's `computeRefEdits` proposes for a set of renames, kept per file with the text it was
// computed from, so that what is written is exactly what was shown, and nothing is written if a file changed in
// between. Offsets are UTF-16 code units, as core counts them, into the text without a byte order mark.

import { computeRefEdits, offsetToLineCol, type FileInput } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { byCode } from './order';
import { reportPath } from 'dita-project';

/** A file as it was read. `text` is without the byte order mark that `bom` says it had. */
export interface SourceText {
  text: string;
  bom: boolean;
}

export interface TextEdit {
  start: number;
  end: number;
  newText: string;
}

/** The old and new absolute path of a file or folder. */
export interface Rename {
  oldPath: string;
  newPath: string;
}

/** The edits to one file. `path` is where the file is when the edits are written: before any move. */
export interface FilePlan {
  path: string;
  /** Where the file will be after the renames, when it is one of the renamed files or inside a renamed folder. */
  after?: string;
  source: SourceText;
  edits: TextEdit[];
  /** Check this file as part of a transaction without rewriting it. Used to guard a move source. */
  validateOnly?: boolean;
}

/** One edit as a person reads it. */
export interface EditLine {
  /** Relative to the root, with "/". */
  file: string;
  /** 1-based. */
  line: number;
  /** 1-based, in UTF-16 code units. */
  column: number;
  oldText: string;
  newText: string;
}

/** The edits that keep every reference in `texts` valid once `renames` have happened, per file, in path order. */
export function planEdits(texts: ReadonlyMap<string, SourceText>, renames: Rename[]): FilePlan[] {
  const files: FileInput[] = [...texts].map(([path, source]) => ({ path, text: source.text }));
  const plans: FilePlan[] = [];
  for (const fileEdit of computeRefEdits({ renames, files, pathOps: nodePlatform.path })) {
    const source = texts.get(fileEdit.sourcePath);
    if (source === undefined || fileEdit.edits.length === 0) continue; // a file core was not handed, or a moved file with nothing to change
    const plan: FilePlan = { path: fileEdit.sourcePath, source, edits: [...fileEdit.edits].sort((a, b) => a.start - b.start) };
    if (fileEdit.path !== fileEdit.sourcePath) plan.after = fileEdit.path;
    plans.push(plan);
  }
  return plans.sort((a, b) => byCode(a.path, b.path));
}

/** `text` with the edits made. Edits that overlap or reach past the text are a bug, not something to guess at. */
export function applyEdits(text: string, edits: readonly TextEdit[]): string {
  const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end);
  let out = '';
  let at = 0;
  for (const edit of sorted) {
    if (edit.start < at || edit.end < edit.start || edit.end > text.length) {
      throw new Error(`cannot apply the edit at ${edit.start}-${edit.end}: it overlaps another edit or lies outside the file`);
    }
    out += text.slice(at, edit.start) + edit.newText;
    at = edit.end;
  }
  return out + text.slice(at);
}

/** The edits as lines a person can read: where, what it is now and what it becomes. */
export function describeEdits(root: string, plans: readonly FilePlan[]): EditLine[] {
  const lines: EditLine[] = [];
  for (const plan of plans) {
    for (const edit of plan.edits) {
      const at = offsetToLineCol(plan.source.text, edit.start);
      lines.push({
        file: reportPath(root, plan.path),
        line: at.line + 1,
        column: at.col + 1,
        oldText: plan.source.text.slice(edit.start, edit.end),
        newText: edit.newText,
      });
    }
  }
  return lines;
}
