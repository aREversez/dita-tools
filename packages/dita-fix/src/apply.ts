// Writing a plan. Nothing is written unless every file is still as it was when the plan was made, and every new
// text is computed before the first file is touched, so a stale plan or an edit that does not fit fails whole.
// The folders a move needs are created before the first file is written, so a blocked move leaves every file as it
// was. After that the files are written one by one: a failure in the middle (a full disk, a locked file) leaves
// some written, which is what version control is for; the error names the file.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { applyEdits, type FilePlan, type Rename } from './edits';

const BOM = '﻿';

export interface Written {
  files: number;
  moved: boolean;
}

export function writePlan(files: readonly FilePlan[], move?: Rename): Written {
  const next: Array<{ path: string; content: string }> = [];
  for (const plan of files) {
    const raw = readFileSync(plan.path, 'utf8');
    const bom = raw.startsWith(BOM);
    const text = bom ? raw.slice(1) : raw;
    if (text !== plan.source.text || bom !== plan.source.bom) {
      throw new Error(`${plan.path} changed since it was read; nothing was written`);
    }
    next.push({ path: plan.path, content: (bom ? BOM : '') + applyEdits(text, plan.edits) });
  }
  if (move !== undefined) {
    if (!existsSync(move.oldPath)) throw new Error(`${move.oldPath} is gone; nothing was written`);
    // A rename that only changes case finds its own entry at the new path on a file system that ignores case.
    if (existsSync(move.newPath) && move.oldPath.toLowerCase() !== move.newPath.toLowerCase()) {
      throw new Error(`${move.newPath} now exists; nothing was written`);
    }
    try {
      mkdirSync(dirname(move.newPath), { recursive: true });
    } catch (err) {
      throw new Error(`${dirname(move.newPath)}: cannot be created (${err instanceof Error ? err.message : String(err)})`);
    }
  }

  for (const file of next) {
    try {
      writeFileSync(file.path, file.content);
    } catch (err) {
      throw new Error(`${file.path}: cannot be written (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  if (move !== undefined) {
    try {
      renameSync(move.oldPath, move.newPath);
    } catch (err) {
      throw new Error(`${move.oldPath}: cannot be moved (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  return { files: next.length, moved: move !== undefined };
}
