// Files under the root that the run did not read, but that name a path a rename moves.
//
// A rename searches the files the maps of the run reach (and the files inside a renamed folder). A project can
// have more than one root map -- a translation, a second edition, a bookmap of the same topics -- and a run that
// names only one of them never opens the others: their references keep the old path and break. The plan cannot
// rewrite them (they are outside what the run was asked about), so it says which files they are and how many
// references each holds.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { computeRefEdits, isPathInside, type FileInput } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { decodedWithoutLoss, reportPath } from 'dita-project';
import type { Rename, SourceText } from './edits';
import { MAX_INDEXED_FILES, OUTPUT_FOLDERS, unreadableCodes, walkFiles } from './files';
import { byCode } from './order';
import { REFERENCE_EXTENSIONS } from './project';

/** What `unscannedRenameWarnings` found in the files the run did not read. */
export interface UnscannedReferences {
  /** Files whose text holds references the rename would change, with the number of references. Relative to the root. */
  files: Array<{ file: string; references: number }>;
  /** Files that could not be read as UTF-8, so references in them were not checked. Relative to the root. */
  undecodable: string[];
  /** Folders that could not be listed, so references in them were not checked. Relative paths with the error code. */
  unreadable: Array<{ folder: string; code: string }>;
  /** False when the project holds more files than the walk looked at. */
  complete: boolean;
  /** How many files the walk looked at. */
  walked: number;
}

/**
 * Finds the files under `root` that the run did not read (`scanned`) and that hold references which `renames` would
 * rewrite. Only DITA files (`REFERENCE_EXTENSIONS`) are read; output folders are skipped, as in the link repair.
 * What lies inside a renamed folder is left out: the plan already reads those files or warns about them.
 */
export function findUnscannedReferences(root: string, scanned: ReadonlyMap<string, SourceText>, renames: readonly Rename[]): UnscannedReferences {
  if (renames.length === 0) return { files: [], undecodable: [], unreadable: [], complete: true, walked: 0 };
  const known = new Set([...scanned.keys()].map((p) => resolve(p)));
  const moved = renames.map((r) => resolve(r.oldPath));
  const inMoved = (path: string): boolean => moved.some((folder) => isPathInside(folder, path));
  const listing = walkFiles(root, MAX_INDEXED_FILES, OUTPUT_FOLDERS);
  const inputs: FileInput[] = [];
  const undecodable: string[] = [];
  const byPath = new Map<string, string>();
  for (const path of listing.paths) {
    const abs = resolve(path);
    if (known.has(abs) || inMoved(abs)) continue;
    if (!REFERENCE_EXTENSIONS.has(nodePlatform.path.extname(path).toLowerCase())) continue;
    let text: string;
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      undecodable.push(path);
      continue;
    }
    if (!decodedWithoutLoss(text, path)) {
      undecodable.push(path);
      continue;
    }
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    inputs.push({ path: abs, text });
    byPath.set(abs, path);
  }

  const files = computeRefEdits({ renames: [...renames], files: inputs, pathOps: nodePlatform.path })
    .filter((edit) => edit.edits.length > 0)
    .map((edit) => ({ file: reportPath(root, byPath.get(edit.sourcePath) ?? edit.sourcePath), references: edit.edits.length }))
    .sort((a, b) => byCode(a.file, b.file));

  return {
    files,
    undecodable: undecodable.map((p) => reportPath(root, p)).sort(byCode),
    unreadable: listing.unreadable
      .filter((u) => !inMoved(u.folder))
      .map((u) => ({ folder: reportPath(root, u.folder), code: u.code }))
      .sort((a, b) => byCode(a.folder, b.folder)),
    complete: listing.complete,
    walked: listing.paths.length,
  };
}

/** `names` as a short list: `a, b and c`, or the first few and how many more. */
function nameList(names: readonly string[], shown = 5): string {
  if (names.length <= shown) return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${names.slice(0, shown).join(', ')} and ${names.length - shown} more`;
}

/** The warnings a rename plan prints about references it did not rewrite because their files were not read. */
export function unscannedRenameWarnings(root: string, scanned: ReadonlyMap<string, SourceText>, renames: readonly Rename[]): string[] {
  const found = findUnscannedReferences(root, scanned, renames);
  if (found.files.length === 0 && found.undecodable.length === 0 && found.complete && found.unreadable.length === 0) return [];
  const warnings: string[] = [];
  if (found.files.length > 0) {
    const total = found.files.reduce((n, f) => n + f.references, 0);
    const listed = found.files.map((f) => `${f.file} (${f.references})`);
    const verb = found.files.length === 1 ? 'holds' : 'hold';
    const count = total === 1 ? 'a reference' : `${total} references`;
    warnings.push(
      `${found.files.length} ${found.files.length === 1 ? 'file' : 'files'} not reached by the maps of this run ${verb} ${count} the rename would change, not rewritten: ${nameList(listed)}; ` +
        `name the maps that reach ${found.files.length === 1 ? 'it' : 'them'} to rewrite those references`,
    );
  }
  if (!found.complete) {
    warnings.push(`the project has more files than the ${found.walked} searched for references outside the maps: references to the moved path in the others were not found`);
  }
  if (found.unreadable.length > 0) {
    const codes = unreadableCodes(found.unreadable);
    const names = nameList(found.unreadable.map((u) => u.folder), 3);
    warnings.push(
      `${found.unreadable.length} ${found.unreadable.length === 1 ? 'folder' : 'folders'} could not be read (${codes}): ${names}; references to the moved path in ${found.unreadable.length === 1 ? 'it' : 'them'} were not checked`,
    );
  }
  if (found.undecodable.length > 0) {
    warnings.push(
      `${found.undecodable.length} ${found.undecodable.length === 1 ? 'file' : 'files'} not reached by the maps of this run ${found.undecodable.length === 1 ? 'is' : 'are'} not UTF-8, so references to the moved path in ${found.undecodable.length === 1 ? 'it' : 'them'} were not checked: ${nameList(found.undecodable, 3)}`,
    );
  }
  return warnings;
}
