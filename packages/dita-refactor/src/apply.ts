// Writing a plan. Nothing is written unless every file is still as it was when the plan was made, and every new
// text is computed before the first file is touched, so a stale plan or an edit that does not fit fails whole.
// The folders a move needs are created before the first file is written, so a blocked move leaves every file as it
// was. Each file is then replaced by a sibling temporary file and a rename, so an interrupted or failed write leaves
// the target whole, with its old text, and a failed write removes its temporary file. Files are replaced one by one:
// a failure in the middle (a full disk, a locked file, a move that is refused) puts back the files already written
// through another replacement, so the project is as it was; the error names the file, and says so if a file could
// not be put back. A process killed between two files can leave part of the plan applied. The folders that were made
// for the move are taken away again, the ones this write made and no others, and only while they are empty: a folder
// that has gained a file of someone else's is kept, and the error says so.
//
// A plan is only written inside the root it is given. Every path in it (the files, where they will be, the move) is
// checked before the first file is read, so a plan with a `../` in it, a path outside the root, or a path that
// leaves the root through a symbolic link, is refused whole. The check is not protection against a concurrent
// process replacing a checked directory with a symbolic link between the check and the write.

import { randomUUID } from 'node:crypto';
import { accessSync, chmodSync, constants, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { isPathInside } from '@dita-viewer/core';
import { decodedWithoutLoss } from 'dita-project';
import { applyEdits, type FilePlan, type Rename } from './edits';
import { moveEntry } from './moveEntry';
import { isCaseOnlyRename } from './files';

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
      // A directory may have disappeared since it was recorded. Keep walking so its empty parents are removed too.
      if (!existsSync(folder)) continue;
      return folder;
    }
  }
  return undefined;
}

/**
 * Replaces the file at `link` with `content` by writing a unique sibling and renaming it over the target, so a
 * failure at any point leaves the target whole, with the text it had. A symbolic link is followed to its real target,
 * so the target is replaced and the link stays a link. The sibling is in the same folder as the target, so the rename
 * stays on one file system and is atomic. A file the process cannot write is refused before its replacement is
 * written, as a direct write would be. The sibling's name is shortened to stay below the file system's name limit. A
 * failure removes the sibling. The file mode of the target is kept.
 */
function replaceAtomically(link: string, content: string): void {
  const path = realpathSync(link);
  accessSync(path, constants.W_OK);
  let temporary: string;
  do {
    const stem = Array.from(basename(path)).slice(0, 40).join('');
    temporary = join(dirname(path), `.${stem}.dita-refactor-${randomUUID()}`);
  } while (existsSync(temporary));
  const mode = statSync(path).mode & 0o7777;
  try {
    writeFileSync(temporary, content, { flag: 'wx', mode });
    try {
      chmodSync(temporary, mode);
    } catch {
      // Windows does not honour every mode bit; the write itself already used the mode where it can.
    }
    renameSync(temporary, path);
  } catch (err) {
    try {
      unlinkSync(temporary);
    } catch {
      // The sibling was never made, or the rename already moved it.
    }
    throw err;
  }
}

/**
 * `path` with every folder above it that exists resolved through symbolic links, and the part that does not exist yet
 * as written: where a write to `path` would land. `isPathInside` of core does the same for a path that exists, but
 * takes a path that does not exist as written, so a new file below a link that leads out would be taken for inside.
 */
function landing(path: string): string {
  const tail: string[] = [];
  for (let head = resolve(path); ; ) {
    try {
      return join(realpathSync(head), ...tail.reverse());
    } catch (err) {
      // A component that is missing (ENOENT), or a path below a file (ENOTDIR), is a tail that does not exist yet:
      // the walk up still resolves the nearest folder that does, so the check holds, and the write itself then
      // refuses what cannot be made, in its own words. Anything else (a permission error, a link loop) means the
      // path cannot be resolved, so it fails closed rather than weakening the confinement check.
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && code !== 'ENOTDIR') throw err;
      const parent = dirname(head);
      if (parent === head) return resolve(path);
      tail.push(basename(head));
      head = parent;
    }
  }
}

/**
 * Whether a write to `path` lands strictly below `root`, once every link on the way is followed: the question `confine`
 * asks before a write, for a caller that wants the answer before it plans one. A path that cannot be resolved is not
 * vouched for.
 */
export function landsInside(root: string, path: string): boolean {
  try {
    const where = landing(root);
    const at = landing(path);
    return at !== where && isPathInside(where, at);
  } catch {
    return false;
  }
}

/** Throws, naming the path, unless every path of the plan is below `root`. Nothing is read or written here. */
function confine(root: string, files: readonly FilePlan[], move: Rename | undefined): void {
  const paths = files.flatMap((f) => (f.after === undefined ? [f.path] : [f.path, f.after]));
  if (move !== undefined) paths.push(move.oldPath, move.newPath);
  const where = landing(root);
  for (const path of paths) {
    if (!isAbsolute(path)) throw new Error(`${path} is not an absolute path; nothing was written`);
    const at = landing(path);
    // The root itself is not a file to write or a name to move to; `isPathInside` takes it for inside.
    if (at === where || !isPathInside(where, at)) throw new Error(`${path} is outside the root ${root}; nothing was written`);
  }
}

/**
 * Writes `files`, and moves `move` once they are written, inside `root` and nowhere else. Nothing is written when
 * a path lies outside it, a file changed since the plan was made, or an edit does not fit.
 */
export function writePlan(root: string, files: readonly FilePlan[], move?: Rename): Written {
  confine(root, files, move);
  let made: string[] = [];
  const next: Array<{ path: string; raw: string; content: string }> = [];
  for (const plan of files) {
    const raw = readFileSync(plan.path, 'utf8');
    const bom = raw.startsWith(BOM);
    const text = bom ? raw.slice(1) : raw;
    if (text !== plan.source.text || bom !== plan.source.bom) {
      throw new Error(`${plan.path} changed since it was read; nothing was written`);
    }
    // A file that is only moved keeps its bytes whatever they are. One that is rewritten is written as UTF-8 text, so
    // a byte that is not UTF-8 (GBK, say) would be replaced with U+FFFD for good.
    if (!plan.validateOnly && !decodedWithoutLoss(raw, plan.path)) {
      throw new Error(`${plan.path} is not valid UTF-8, so rewriting it would replace its bytes; nothing was written`);
    }
    if (plan.validateOnly) continue;
    // Asked here for every file, so that a read-only one is found before an earlier file is replaced.
    try {
      accessSync(plan.path, constants.W_OK);
    } catch (err) {
      throw new Error(`${plan.path}: cannot be written (${err instanceof Error ? err.message : String(err)}); nothing was written`);
    }
    next.push({ path: plan.path, raw, content: (bom ? BOM : '') + applyEdits(text, plan.edits) });
  }
  if (move !== undefined) {
    if (!existsSync(move.oldPath)) throw new Error(`${move.oldPath} is gone; nothing was written`);
    // A rename that only changes case finds its own entry at the new path on a file system that ignores case.
    if (move.oldPath !== move.newPath && existsSync(move.newPath) && !isCaseOnlyRename(move.oldPath, move.newPath)) {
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

  // The target is never written in place: a failed or interrupted write leaves it holding its old text, so a file
  // only has to be put back once its replacement rename succeeded. Each is read back first, because a file whose
  // replacement never happened still holds its original text: it is neither written nor reported as one that could
  // not be put back.
  const started: typeof next = [];
  const undo = (): string => {
    const stuck: string[] = [];
    let putBack = 0;
    for (const file of started) {
      let current: string;
      try {
        current = readFileSync(file.path, 'utf8');
      } catch {
        stuck.push(file.path);
        continue;
      }
      if (current === file.raw) continue;
      // Do not overwrite a change made after this transaction wrote the file. A file that no longer contains
      // our planned output cannot safely be distinguished from an independent concurrent edit.
      if (current !== file.content) {
        stuck.push(file.path);
        continue;
      }
      try {
        replaceAtomically(file.path, file.raw);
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
      replaceAtomically(file.path, file.content);
    } catch (err) {
      throw new Error(`${file.path}: cannot be written (${err instanceof Error ? err.message : String(err)}); ${undo()}`);
    }
  }
  if (move !== undefined) {
    try {
      moveEntry(move.oldPath, move.newPath);
    } catch (err) {
      throw new Error(`${move.oldPath}: cannot be moved (${err instanceof Error ? err.message : String(err)}); ${undo()}`);
    }
  }
  return { files: next.length, moved: move !== undefined };
}
