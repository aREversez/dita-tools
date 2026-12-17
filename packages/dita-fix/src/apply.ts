// Writing a plan. Nothing is written unless every file is still as it was when the plan was made, and every new
// text is computed before the first file is touched, so a stale plan or an edit that does not fit fails whole.
// The folders a move needs are created before the first file is written, so a blocked move leaves every file as it
// was. After that the files are written one by one. A failure in the middle (a full disk, a locked file, a move
// that is refused) puts back the files already written from the text they had, so the project is as it was; the
// error names the file, and says so if a file could not be put back. The folders that were made for the move are
// taken away again, the ones this write made and no others, and only while they are empty: a folder that has gained
// a file of someone else's is kept, and the error says so.

import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { applyEdits, type FilePlan, type Rename } from './edits';
import { sameEntry } from './files';

const BOM = '﻿';

export interface Written {
  files: number;
  moved: boolean;
}

/** The folders `mkdirSync(dir, { recursive: true })` has to make, outermost first. Empty when `dir` exists. */
function missingFolders(dir: string): string[] {
  const missing: string[] = [];
  for (let folder = dir; !existsSync(folder); ) {
    missing.push(folder);
    const parent = dirname(folder);
    if (parent === folder) break;
    folder = parent;
  }
  return missing.reverse();
}

/**
 * Takes away the folders `made` (outermost first), innermost first, with a plain `rmdir` that refuses a folder that
 * is not empty. It stops at the first one it cannot remove, since the ones above it hold it. Never throws: it runs
 * while another error is on its way. Returns the folder that was kept, if any.
 */
function removeMade(made: readonly string[]): string | undefined {
  for (const folder of [...made].reverse()) {
    try {
      rmdirSync(folder);
    } catch {
      return existsSync(folder) ? folder : undefined;
    }
  }
  return undefined;
}

export function writePlan(files: readonly FilePlan[], move?: Rename): Written {
  let made: string[] = [];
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
    made = missingFolders(dirname(move.newPath));
    try {
      mkdirSync(dirname(move.newPath), { recursive: true });
    } catch (err) {
      removeMade(made);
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
    const kept = removeMade(made);
    const folder = kept === undefined ? '' : `; ${kept} was kept, it is not empty`;
    if (stuck.length > 0) return `these could not be put back: ${stuck.join(', ')}${folder}`;
    return (putBack === 0 ? 'no file was changed' : 'the files written before it were put back') + folder;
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
