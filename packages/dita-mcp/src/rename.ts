// What a rename would change: the href, conref, keyref and similar values that point at the renamed files, as
// text edits computed by core's `computeRefEdits`. Nothing is written: the caller applies the edits, after
// looking at them. Offsets are UTF-16 code units, as an editor counts them.
//
// The files are read and the edits planned by dita-refactor, the plan dita-fix writes; this tool brings its own
// crawl and the words of its root warning, and shows the plan as a page of edits.

import { isPathInside, offsetToLineCol } from '@dita-viewer/core';
import { existsSync } from 'node:fs';
import { loadProject, planEdits, type RefactorTools } from 'dita-refactor';
import type { Config } from './config';
import { crawlProject } from './crawl';
import { byCode } from './order';
import { pageOf, type Page } from './paging';
import { insideRoot, reportPath } from 'dita-project';
import { resolveScope, type Scope, type ScopeArgs } from './project';
import { rootNote } from './rootNote';

const tools: RefactorTools<Scope> = { crawlProject, rootNote };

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

  // The files of the project: every file the crawl opened (maps, topics and the resources they name) that can
  // hold a reference. A file nothing in the project reads is not part of what a rename here has to keep valid.
  const project = await loadProject(scope, tools);
  warnings.push(...project.warnings);

  const edits: RenameEdit[] = [];
  const files = planEdits(project.texts, renames);
  for (const file of files) {
    for (const e of file.edits) {
      const at = offsetToLineCol(file.source.text, e.start);
      const out: RenameEdit = {
        file: reportPath(scope.root, file.path),
        line: at.line + 1,
        column: at.col + 1,
        start: e.start,
        end: e.end,
        oldText: file.source.text.slice(e.start, e.end),
        newText: e.newText,
      };
      if (file.after !== undefined) out.after = reportPath(scope.root, file.after);
      edits.push(out);
    }
  }
  edits.sort((a, b) => byCode(a.file, b.file) || a.start - b.start || byCode(a.newText, b.newText));

  return {
    root: scope.root,
    renames: args.renames.map((rename, i) => ({ from: reportPath(scope.root, renames[i].oldPath), to: reportPath(scope.root, renames[i].newPath) })),
    filesScanned: project.texts.size,
    filesAffected: files.length,
    edits: pageOf(edits, args.offset, args.limit),
    warnings,
  };
}
