// Rename or move a file or a folder, and rewrite every reference to it so the project stays valid.
//
// The references are found in the files the maps reach, plus every file of a renamed folder (its own relative
// links change when it moves, even when no map reaches it). A file that no map reaches and that is outside the
// renamed folder is not searched: a reference there to the renamed file will break. The plan says so.
//
// A DITAVAL is not applied. It is a view of the content for one build, and a rename changes the source of every
// build: a topic that only excluded content reaches must have its references rewritten too, or the build that
// includes it breaks.

import { existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { isPathInside } from '@dita-viewer/core';
import { describeEdits, planEdits, type EditLine, type FilePlan, type Rename } from './edits';
import { MAX_INDEXED_FILES, isCaseOnlyRename, unreadableCodes, unreadableNames, walkFiles } from './files';
import { reportPath } from 'dita-project';
import { baselineWarnings } from './baseline';
import { loadProject, type RefactorScope, type RefactorTools } from './project';
import { landsInside } from './apply';
import { unscannedRenameWarnings } from './unscanned';

export interface RenamePlan {
  /** Absolute. */
  root: string;
  /** Relative to the root, with "/". */
  from: string;
  to: string;
  isFolder: boolean;
  /** The folders above the new path that do not exist yet and will be created. */
  createsFolders: boolean;
  filesScanned: number;
  files: FilePlan[];
  edits: EditLine[];
  warnings: string[];
  /** Absolute paths, for the apply step. */
  rename: Rename;
}

/** The paths in the config file that the rename moves. The file is JSON that a person keeps; it is not rewritten here. */
export function configWarnings(root: string, config: RefactorScope['config'], oldPath: string): string[] {
  if (config === undefined) return [];
  const rel = (path: string): string => reportPath(root, path);
  const file = rel(config.file);
  return config.paths
    .filter((p) => p.path === oldPath || isPathInside(oldPath, p.path))
    .map((p) => `${file} names ${rel(p.path)} (${p.key}); it is not changed, so edit it to the new path`);
}

export async function planRename<Scope extends RefactorScope>(
  scope: Scope,
  tools: RefactorTools<Scope>,
  fromArg: string,
  toArg: string,
  cwd: string,
  /** How many files of a folder are read; a parameter so that the limit can be tested without making that many files. */
  cap: number = MAX_INDEXED_FILES,
): Promise<RenamePlan> {
  const oldPath = resolve(cwd, fromArg);
  const newPath = resolve(cwd, toArg);
  const rel = (path: string): string => reportPath(scope.root, path);

  for (const [given, path] of [[fromArg, oldPath], [toArg, newPath]] as const) {
    if (!isPathInside(scope.root, path)) throw new Error(`${given} is outside the root ${scope.root}`);
    if (path === scope.root) throw new Error(`${given} is the root itself`);
    // The write refuses a path that leaves the root through a symbolic link, so the dry run must too, or it promises a
    // rename that --write then refuses.
    if (!landsInside(scope.root, path)) throw new Error(`${given} leads out of the root ${scope.root} through a symbolic link`);
  }
  if (oldPath === newPath) throw new Error(`${fromArg} is renamed to itself: nothing to change`);
  if (!existsSync(oldPath)) throw new Error(`${fromArg}: no such file or folder`);
  const isFolder = statSync(oldPath).isDirectory();
  const same = isCaseOnlyRename(oldPath, newPath);
  // On a file system that ignores case, a name that differs in case only names the folder itself, not one inside it.
  if (isFolder && !same && isPathInside(oldPath, newPath)) throw new Error(`${toArg} is inside ${fromArg}: a folder cannot move into itself`);
  if (existsSync(newPath) && !same) throw new Error(`${toArg}: already exists; nothing is overwritten`);
  // The folders above the new path are created for the move, so the nearest one that exists must be a folder to
  // create them in; a file there would block the move after the references were rewritten.
  let anchor = dirname(newPath);
  while (!existsSync(anchor)) anchor = dirname(anchor);
  if (!statSync(anchor).isDirectory()) throw new Error(`${toArg}: the folders above it cannot be created: ${rel(anchor)} is a file`);

  // The files that move with the rename hold references of their own that are relative to where they are.
  const listing = isFolder ? walkFiles(oldPath, cap) : undefined;
  const moving = listing === undefined ? [oldPath] : listing.paths;
  const unreadable = listing?.unreadable ?? [];
  const filtered = scope.entries.some((e) => e.ditaval !== undefined);
  const project = await loadProject({ ...scope, entries: scope.entries.map((e) => ({ map: e.map })) }, tools, moving);
  const rename: Rename = { oldPath, newPath };
  const files = planEdits(project.texts, [rename]);

  return {
    root: scope.root,
    from: rel(oldPath),
    to: rel(newPath),
    isFolder,
    createsFolders: !existsSync(dirname(newPath)),
    filesScanned: project.texts.size,
    files,
    edits: describeEdits(scope.root, files),
    warnings: [
      ...project.warnings,
      ...(unreadable.length > 0
        ? [
            `${unreadable.length} ${unreadable.length === 1 ? 'folder' : 'folders'} in ${rel(oldPath)} could not be read (${unreadableCodes(unreadable)}): ${unreadableNames(unreadable, rel)}; the relative references of the files in ${unreadable.length === 1 ? 'it' : 'them'} are not updated, and move with the folder as they are`,
          ]
        : []),
      ...(listing !== undefined && !listing.complete
        ? [`${rel(oldPath)} holds more than the ${listing.paths.length} files that were read; the relative references of the others are not updated, and move with the folder as they are`]
        : []),
      ...(filtered ? ['the DITAVAL was not applied: a rename changes the source of every build, so references in content it leaves out are rewritten too'] : []),
      ...unscannedRenameWarnings(scope.root, project.texts, [rename]),
      ...configWarnings(scope.root, scope.config, oldPath),
      ...(scope.config?.paths ?? []).filter((p) => p.key === 'baseline').flatMap((p) => baselineWarnings(scope.root, p.path, [rename])),
      ...(project.texts.size === 0 ? ['no file of the project was found to hold references'] : []),
    ],
    rename,
  };
}
