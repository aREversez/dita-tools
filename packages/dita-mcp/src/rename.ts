// What a rename would change: the href, conref, keyref and similar values that point at the renamed files, as
// text edits computed by core's `computeRefEdits`. Nothing is written: the caller applies the edits, after
// looking at them. Offsets are UTF-16 code units, as an editor counts them.

import { computeRefEdits, isPathInside, offsetToLineCol, type FileInput } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { existsSync } from 'node:fs';
import type { Config } from './config';
import { crawlProject } from './crawl';
import { byCode } from './order';
import { pageOf, type Page } from './paging';
import { insideRoot, reportPath } from 'dita-project';
import { resolveScope, type ScopeArgs } from './project';
import { rootNote } from './rootNote';

/** The files a reference can be written in; a PNG has nothing to rewrite. */
const REFERENCE_EXTENSIONS = new Set(['.dita', '.ditamap', '.bookmap', '.xml']);

export interface RenameArgs extends ScopeArgs {
  /** The files and where they go; both relative to the root. A folder may be renamed by naming it in both paths. */
  renames: Array<{ from: string; to: string }>;
  offset?: number;
  limit?: number;
}

export interface RenameEdit {
  /** The file that holds the edit, relative to the root. */
  file: string;
  /** 1-based. */
  line: number;
  /** 1-based, in UTF-16 code units. */
  column: number;
  /** Where the replaced text starts and ends in the file, as an editor counts. */
  start: number;
  end: number;
  /** The text as it is now. */
  oldText: string;
  /** The text it would become. */
  newText: string;
  /** Where the file itself will be after the rename, when it is one of the renamed files. */
  after?: string;
}

export interface RenamePreview {
  /** Absolute. */
  root: string;
  /** As asked, relative to the root. */
  renames: Array<{ from: string; to: string }>;
  /** Files whose text was searched for references to the renamed files. */
  filesScanned: number;
  /** Files that would be edited. */
  filesAffected: number;
  edits: Page<RenameEdit>;
  /** What the preview could not take into account. */
  warnings: string[];
}

export async function renamePreview(args: RenameArgs, config: Config | undefined, cwd: string): Promise<RenamePreview> {
  const scope = resolveScope(args, config, cwd);
  const warnings: string[] = [];

  const renames = args.renames.map((rename) => {
    const oldPath = insideRoot(scope.root, rename.from);
    const newPath = insideRoot(scope.root, rename.to);
    for (const path of [oldPath, newPath]) {
      if (!isPathInside(scope.root, path)) throw new Error(`${reportPath(scope.root, path)} is outside the root ${scope.root}`);
    }
    if (oldPath === newPath) warnings.push(`${reportPath(scope.root, oldPath)} is renamed to itself: nothing to change`);
    else if (!existsSync(oldPath)) warnings.push(`${reportPath(scope.root, oldPath)} does not exist; the preview assumes it will`);
    return { oldPath, newPath };
  });

  const { crawl, host, refused } = await crawlProject(scope);
  warnings.push(...rootNote(scope, refused));

  // The files of the project: every file the crawl opened (maps, topics and the resources they name) that can
  // hold a reference. A file nothing in the project reads is not part of what a rename here has to keep valid.
  const candidates = new Set<string>([...crawl.rootMaps, ...crawl.visited.values()]);
  const files: FileInput[] = [];
  const texts = new Map<string, string>();
  for (const path of candidates) {
    if (!REFERENCE_EXTENSIONS.has(nodePlatform.path.extname(path).toLowerCase())) continue;
    if (!isPathInside(scope.root, path)) continue;
    // The crawl records a reference to a file that is not there; a broken reference is a finding of the check,
    // not a file this preview has to read.
    if (!existsSync(path)) continue;
    try {
      const text = await host.readFile(path);
      // computeRefEdits strips a BOM before it counts offsets, so the text its offsets point into must be the
      // same text without one.
      const stripped = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
      files.push({ path, text: stripped });
      texts.set(path, stripped);
    } catch (err) {
      warnings.push(`${reportPath(scope.root, path)}: cannot be read (${err instanceof Error ? err.message : String(err)})`);
    }
  }

  const edits: RenameEdit[] = [];
  const affected = new Set<string>();
  for (const edit of computeRefEdits({ renames, files, pathOps: nodePlatform.path })) {
    const text = texts.get(edit.sourcePath);
    if (text === undefined) continue; // a file core was not handed; cannot happen, but an undefined text would throw
    affected.add(edit.sourcePath);
    for (const e of edit.edits) {
      const at = offsetToLineCol(text, e.start);
      const out: RenameEdit = {
        file: reportPath(scope.root, edit.sourcePath),
        line: at.line + 1,
        column: at.col + 1,
        start: e.start,
        end: e.end,
        oldText: text.slice(e.start, e.end),
        newText: e.newText,
      };
      if (edit.path !== edit.sourcePath) out.after = reportPath(scope.root, edit.path);
      edits.push(out);
    }
  }
  edits.sort((a, b) => byCode(a.file, b.file) || a.start - b.start || byCode(a.newText, b.newText));

  return {
    root: scope.root,
    renames: args.renames.map((rename, i) => ({ from: reportPath(scope.root, renames[i].oldPath), to: reportPath(scope.root, renames[i].newPath) })),
    filesScanned: files.length,
    filesAffected: affected.size,
    edits: pageOf(edits, args.offset, args.limit),
    warnings,
  };
}
