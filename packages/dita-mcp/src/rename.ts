// What a rename would change: the href, conref, keyref and similar values that point at the renamed files, as
// text edits computed by core's `computeRefEdits`. Nothing is written: the caller applies the edits, after
// looking at them. Offsets are UTF-16 code units, as an editor counts them.
//
// The files are read and the edits planned by dita-refactor, the plan dita-fix writes; this tool brings its own
// crawl and the words of its root warning, and shows the plan as a page of edits.

import { isPathInside, offsetToLineCol } from '@dita-viewer/core';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { loadProject, planEdits, writePlan, type FilePlan, type RefactorTools } from 'dita-refactor';
import type { Config } from './config';
import { crawlProject } from './crawl';
import { byCode } from './order';
import { pageOf, type Page } from './paging';
import { insideRoot, reportPath } from 'dita-project';
import { isAbsolute, relative, sep } from 'node:path';
import { resolveScope, type Scope, type ScopeArgs } from './project';
import { rootNote } from './rootNote';
import { exclusive } from './exclusive';

const tools: RefactorTools<Scope> = { crawlProject, rootNote };

function lexicallyInside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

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
  /** SHA-256 of the complete single-file plan and its source snapshots; present only when it can be applied. */
  planDigest?: string;
}

function digestPlan(root: string, renames: Array<{ oldPath: string; newPath: string }>, files: ReturnType<typeof planEdits>): { digest: string; sources: Array<{ oldPath: string; newPath: string; source: string }> } {
  const realRoot = realpathSync(root);
  const snapshots = renames.map((rename) => {
    const realSource = realpathSync(rename.oldPath);
    if (realSource === realRoot || !isPathInside(realRoot, realSource)) {
      throw new Error(`${rename.oldPath} resolves outside the project root`);
    }
    return { ...rename, source: readFileSync(realSource, 'utf8') };
  });
  const payload = {
    root,
    snapshots,
    files: files.map((file) => ({ path: file.path, after: file.after, source: file.source, edits: file.edits })),
  };
  return { digest: createHash('sha256').update(JSON.stringify(payload)).digest('hex'), sources: snapshots };
}

export async function renamePreview(args: RenameArgs, config: Config | undefined, cwd: string): Promise<RenamePreview> {
  const scope = resolveScope(args, config, cwd);
  const warnings: string[] = [];

  const renames = args.renames.map((rename) => {
    const oldPath = insideRoot(scope.root, rename.from);
    const newPath = insideRoot(scope.root, rename.to);
    for (const path of [oldPath, newPath]) {
      if (!lexicallyInside(scope.root, path)) throw new Error(`${reportPath(scope.root, path)} is outside the root ${scope.root}`);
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

  // A preview only reads, so a file that cannot be confirmed later is a warning with no digest, not a failure.
  let planDigest: string | undefined;
  if (renames.length === 1 && existsSync(renames[0].oldPath) && lstatSync(renames[0].oldPath).isFile()) {
    try {
      planDigest = digestPlan(scope.root, renames, files).digest;
    } catch (err) {
      warnings.push(`no planDigest, so rename_apply cannot confirm this rename: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return {
    root: scope.root,
    renames: args.renames.map((rename, i) => ({ from: reportPath(scope.root, renames[i].oldPath), to: reportPath(scope.root, renames[i].newPath) })),
    filesScanned: project.texts.size,
    filesAffected: files.length,
    edits: pageOf(edits, args.offset, args.limit),
    warnings,
    ...(planDigest === undefined ? {} : { planDigest }),
  };
}

export interface RenameApplyArgs extends ScopeArgs {
  from: string;
  to: string;
  planDigest: string;
}

/** Re-plan a single-file rename on the server, compare its complete snapshot, then apply it. */
export async function renameApply(args: RenameApplyArgs, config: Config | undefined, cwd: string) {
  const scope = resolveScope(args, config, cwd);
  const oldPath = insideRoot(scope.root, args.from);
  const newPath = insideRoot(scope.root, args.to);
  if (!lexicallyInside(scope.root, oldPath) || !lexicallyInside(scope.root, newPath)) {
    throw new Error('the rename is outside the project root; nothing was written');
  }
  if (oldPath === newPath) throw new Error('the source and destination are the same path; nothing was written');
  if (!existsSync(oldPath) || !lstatSync(oldPath).isFile()) {
    throw new Error(`${args.from}: rename_apply currently accepts an existing file, not a folder`);
  }
  const renames = [{ oldPath, newPath }];
  // The lock is held from the plan to the write, so no other call of this server changes the project in between.
  return exclusive(async () => {
    const project = await loadProject(scope, tools);
    const files = planEdits(project.texts, renames);
    const snapshot = digestPlan(scope.root, renames, files);
    if (snapshot.digest !== args.planDigest) {
      throw new Error('the project or rename plan changed since the preview; run rename_preview again and confirm the new plan');
    }
    const source = snapshot.sources[0].source;
    const bom = source.startsWith('\uFEFF');
    const guardedFiles: FilePlan[] = files.some((file) => file.path === oldPath)
      ? files
      : [...files, { path: oldPath, source: { text: bom ? source.slice(1) : source, bom }, edits: [], validateOnly: true }];
    const written = writePlan(scope.root, guardedFiles, renames[0]);
    return { root: scope.root, from: args.from, to: args.to, ...written, planDigest: snapshot.digest };
  });
}
