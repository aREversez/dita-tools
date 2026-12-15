// Writing a plan. Nothing is written unless every file is still as it was when the plan was made, and every new
// text is computed before the first file is touched, so a stale plan or an edit that does not fit fails whole.
// The folders a move needs are created before the first file is written, so a blocked move leaves every file as it
// was. After that the files are written one by one. A failure in the middle (a full disk, a locked file, a move
// that is refused) puts back the files already written from the text they had, so the project is as it was; the
// error names the file, and says so if a file could not be put back.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { applyEdits, type FilePlan, type Rename } from './edits';
import { sameEntry } from './files';

const BOM = '﻿';

export interface Written {
  files: number;
  moved: boolean;
}

export function writePlan(files: readonly FilePlan[], move?: Rename): Written {
  const next: Array<{ path: string; raw: string; content: string }> = [];
  for (const plan of files) {
    const raw = readFileSync(plan.path, 'utf8');
    const bom = raw.startsWith(BOM);
    const text = bom ? raw.slice(1) : raw;
    if (text !== plan.source.text || bom !== plan.source.bom) {
      throw new Error(`${plan.path} changed since it was read; nothing was written`);
    }
    next.push({ path: plan.path, raw, content: (bom ? BOM : '') + applyEdits(text, plan.edits) });
  }
  if (move !== undefined) {
    if (!existsSync(move.oldPath)) throw new Error(`${move.oldPath} is gone; nothing was written`);
    // A rename that only changes case finds its own entry at the new path on a file system that ignores case.
    if (existsSync(move.newPath) && !sameEntry(move.oldPath, move.newPath)) {
      throw new Error(`${move.newPath} now exists; nothing was written`);
    }
    try {
      mkdirSync(dirname(move.newPath), { recursive: true });
    } catch (err) {
      throw new Error(`${dirname(move.newPath)}: cannot be created (${err instanceof Error ? err.message : String(err)})`);
    }
  }

  // A file whose write started is put back too: a write that failed may have cut the file short. Each one is read
  // back first, because a write refused at the open (a locked or read-only file) left the file as it was: it is
  // then neither written nor reported as a file that could not be put back.
  const started: typeof next = [];
  const undo = (): string => {
    const stuck: string[] = [];
    let putBack = 0;
    for (const file of started) {
      try {
        if (readFileSync(file.path, 'utf8') === file.raw) continue;
      } catch {
        stuck.push(file.path);
        continue;
      }
      try {
        writeFileSync(file.path, file.raw);
        putBack++;
      } catch {
        stuck.push(file.path);
      }
    }
    if (stuck.length > 0) return `these could not be put back: ${stuck.join(', ')}`;
    return putBack === 0 ? 'no file was changed' : 'the files written before it were put back';
  };

  for (const file of next) {
    started.push(file);
    try {
      writeFileSync(file.path, file.content);
    } catch (err) {
      throw new Error(`${file.path}: cannot be written (${err instanceof Error ? err.message : String(err)}); ${undo()}`);
    }
  }
  if (move !== undefined) {
    try {
      renameSync(move.oldPath, move.newPath);
    } catch (err) {
      throw new Error(`${move.oldPath}: cannot be moved (${err instanceof Error ? err.message : String(err)}); ${undo()}`);
    }
  }
  return { files: next.length, moved: move !== undefined };
}
