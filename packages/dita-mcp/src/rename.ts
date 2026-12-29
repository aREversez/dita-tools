// What a rename would change: the href, conref, keyref and similar values that point at the renamed files, as
// text edits computed by core's `computeRefEdits`. Nothing is written: the caller applies the edits, after
// looking at them. Offsets are UTF-16 code units, as an editor counts them.
//
// The files are read and the edits planned by dita-refactor, the plan dita-fix writes; this tool brings its own
// crawl and the words of its root warning, and shows the plan as a page of edits.

import { isPathInside, makeCrawlTitleResolver, offsetToLineCol } from '@dita-viewer/core';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { baselineWarnings, configWarnings, isCaseOnlyRename, landsInside, loadProject, planEdits, unscannedRenameWarnings, walkFiles, writePlan, type FilePlan, type RefactorTools } from 'dita-refactor';
import type { Config } from './config';
import { crawlProject } from './crawl';
import { byCode } from './order';
import { pageOf, type Page } from './paging';
import { insideRoot, reportPath } from 'dita-project';
import { isAbsolute, join, relative, sep } from 'node:path';
import { resolveScope, type Scope, type ScopeArgs } from './project';
import { rootNote } from './rootNote';
import { exclusive } from './exclusive';
import { withTitles, type TitleOf } from './titles';

const tools: RefactorTools<Scope> = { crawlProject, rootNote };

/**
 * Whether `path` is below `root` by how the two are written, without asking the file system. Both come from the one
 * root of the call, so they share its spelling; a name below a folder that is not there yet has no real path to
 * compare, and a folder that is there has one, so a root reached through a link (a macOS temporary folder is one)
 * would not be taken for the same place.
 */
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
  /** The title of `file` as it is now, when it has one. */
  topicTitle?: string;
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
  /** SHA-256 of the complete plan and of what moves (a file's text, or every entry of a folder); present only when it can be applied. */
  planDigest?: string;
}

/** More entries than this in a folder and the plan is not confirmed: a digest has to read every one of them. */
const MAX_FOLDER_ENTRIES = 20000;

const isFolder = (path: string): boolean => existsSync(path) && lstatSync(path).isDirectory();

/** What moves with a folder, so that the digest notices a file added, removed or changed in it. Never follows a link. */
function folderEntries(folder: string): Array<{ path: string; sha256?: string }> {
  const entries: Array<{ path: string; sha256?: string }> = [];
  const visit = (dir: string): void => {
    let listed;
    try {
      listed = readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      const at = relative(folder, dir).split(sep).join('/');
      const code = (err as NodeJS.ErrnoException).code ?? 'unknown error';
      throw new Error(`${at === '' ? 'the folder' : `${at} in the folder`} cannot be read (${code}), so a digest of what moves cannot be made`);
    }
    for (const entry of listed.sort((a, b) => byCode(a.name, b.name))) {
      const path = join(dir, entry.name);
      const name = relative(folder, path).split(sep).join('/');
      if (entries.length >= MAX_FOLDER_ENTRIES) throw new Error(`the folder holds more than ${MAX_FOLDER_ENTRIES} entries`);
      if (entry.isSymbolicLink()) throw new Error(`${name} in the folder is a symbolic link`);
      if (entry.isDirectory()) {
        entries.push({ path: name });
        visit(path);
      } else if (entry.isFile()) {
        entries.push({ path: name, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') });
      } else {
        throw new Error(`${name} in the folder is neither a file nor a folder`);
      }
    }
  };
  visit(folder);
  return entries;
}

type Snapshot = { oldPath: string; newPath: string; source: string } | { oldPath: string; newPath: string; entries: Array<{ path: string; sha256?: string }> };

function digestPlan(root: string, renames: Array<{ oldPath: string; newPath: string }>, files: ReturnType<typeof planEdits>): { digest: string; snapshots: Snapshot[] } {
  const realRoot = realpathSync(root);
  const snapshots = renames.map((rename): Snapshot => {
    const realSource = realpathSync(rename.oldPath);
    if (realSource === realRoot || !isPathInside(realRoot, realSource)) {
      throw new Error(`${rename.oldPath} resolves outside the project root`);
    }
    // A name below a link that leads out of the root is inside by how it is written; the write follows the link and refuses.
    if (!landsInside(root, rename.newPath)) throw new Error(`${reportPath(root, rename.newPath)} leads out of the root through a symbolic link`);
    if (isFolder(rename.oldPath)) return { ...rename, entries: folderEntries(realSource) };
    return { ...rename, source: readFileSync(realSource, 'utf8') };
  });
  const payload = {
    root,
    snapshots,
    files: files.map((file) => ({ path: file.path, after: file.after, source: file.source, edits: file.edits })),
  };
  return { digest: createHash('sha256').update(JSON.stringify(payload)).digest('hex'), snapshots };
}

/** The files a folder carries along: they hold references of their own, relative to where they are. */
function carried(oldPath: string): string[] {
  return isFolder(oldPath) ? walkFiles(oldPath).paths : [];
}

/** What dita-check.json still says about the old paths: the keys that name them, and the baseline's entries under them. */
function namedByConfig(root: string, config: Config | undefined, renames: ReadonlyArray<{ oldPath: string; newPath: string }>): string[] {
  if (config === undefined) return [];
  const paths = [
    ...(config.maps ?? []).flatMap((m, i) => [
      { key: `maps[${i}]`, path: m.map },
      ...(m.ditaval === undefined ? [] : [{ key: `maps[${i}].ditaval`, path: m.ditaval }]),
    ]),
    ...(config.baseline === undefined ? [] : [{ key: 'baseline', path: config.baseline }]),
    ...(config.orphansIgnore ?? []).map((path, i) => ({ key: `orphans.ignore[${i}]`, path })),
    ...(config.terms ?? []).map((path, i) => ({ key: `terms[${i}]`, path })),
  ];
  // A baseline outside the root is not read: the config must not widen what the server reads.
  return [
    ...renames.flatMap((r) => configWarnings(root, { file: config.file, paths }, r.oldPath)),
    ...(config.baseline !== undefined && isPathInside(root, config.baseline) ? baselineWarnings(root, config.baseline, renames) : []),
  ];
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
    else {
      if (isFolder(oldPath) && !isCaseOnlyRename(oldPath, newPath) && lexicallyInside(oldPath, newPath)) {
        warnings.push(`${reportPath(scope.root, newPath)} is inside ${reportPath(scope.root, oldPath)}: a folder cannot move into itself`);
      }
      if (existsSync(newPath) && !isCaseOnlyRename(oldPath, newPath)) {
        warnings.push(`${reportPath(scope.root, newPath)} already exists: rename_apply would refuse, nothing is overwritten`);
      }
    }
    return { oldPath, newPath };
  });

  // The files of the project: every file the crawl opened (maps, topics and the resources they name) that can
  // hold a reference. A file nothing in the project reads is not part of what a rename here has to keep valid.
  let titleOf: TitleOf | undefined;
  const titledTools: RefactorTools<Scope> = {
    ...tools,
    crawlProject: async (s) => {
      const found = await crawlProject(s);
      titleOf = makeCrawlTitleResolver(found.crawl);
      return found;
    },
  };
  const project = await loadProject(scope, titledTools, renames.flatMap((r) => carried(r.oldPath)));
  warnings.push(...project.warnings);
  warnings.push(...unscannedRenameWarnings(scope.root, project.texts, renames));
  warnings.push(...namedByConfig(scope.root, config, renames));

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

  // A preview only reads, so what cannot be confirmed later is a warning with no digest, not a failure.
  let planDigest: string | undefined;
  if (renames.length === 1 && existsSync(renames[0].oldPath)) {
    const [rename] = renames;
    const into = isFolder(rename.oldPath) && !isCaseOnlyRename(rename.oldPath, rename.newPath) && lexicallyInside(rename.oldPath, rename.newPath);
    if (into || (existsSync(rename.newPath) && !isCaseOnlyRename(rename.oldPath, rename.newPath))) {
      // said above; nothing to confirm
    } else if (!lstatSync(rename.oldPath).isFile() && !isFolder(rename.oldPath)) {
      warnings.push(`no planDigest, so rename_apply cannot confirm this rename: ${reportPath(scope.root, rename.oldPath)} is neither a file nor a folder`);
    } else {
      try {
        planDigest = digestPlan(scope.root, renames, files).digest;
      } catch (err) {
        warnings.push(`no planDigest, so rename_apply cannot confirm this rename: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  const page = pageOf(edits, args.offset, args.limit);
  const items = await withTitles(scope.root, page.items, (e) => e.file, () => titleOf);

  return {
    root: scope.root,
    renames: args.renames.map((rename, i) => ({ from: reportPath(scope.root, renames[i].oldPath), to: reportPath(scope.root, renames[i].newPath) })),
    filesScanned: project.texts.size,
    filesAffected: files.length,
    edits: { ...page, items },
    warnings,
    ...(planDigest === undefined ? {} : { planDigest }),
  };
}

export interface RenameApplyArgs extends ScopeArgs {
  from: string;
  to: string;
  planDigest: string;
}

/** Re-plan a rename of one file or folder on the server, compare its complete snapshot, then apply it. */
export async function renameApply(args: RenameApplyArgs, config: Config | undefined, cwd: string) {
  const scope = resolveScope(args, config, cwd);
  const oldPath = insideRoot(scope.root, args.from);
  const newPath = insideRoot(scope.root, args.to);
  if (!lexicallyInside(scope.root, oldPath) || !lexicallyInside(scope.root, newPath)) {
    throw new Error('the rename is outside the project root; nothing was written');
  }
  if (oldPath === newPath) throw new Error('the source and destination are the same path; nothing was written');
  if (!existsSync(oldPath) || !(lstatSync(oldPath).isFile() || isFolder(oldPath))) {
    throw new Error(`${args.from}: rename_apply accepts an existing file or folder`);
  }
  if (isFolder(oldPath) && !isCaseOnlyRename(oldPath, newPath) && lexicallyInside(oldPath, newPath)) {
    throw new Error(`${args.to} is inside ${args.from}: a folder cannot move into itself`);
  }
  if (existsSync(newPath) && !isCaseOnlyRename(oldPath, newPath)) throw new Error(`${args.to} already exists; nothing is overwritten and nothing was written`);
  const renames = [{ oldPath, newPath }];
  // The lock is held from the plan to the write, so no other call of this server changes the project in between.
  return exclusive(async () => {
    const project = await loadProject(scope, tools, carried(oldPath));
    const files = planEdits(project.texts, renames);
    const snapshot = digestPlan(scope.root, renames, files);
    if (snapshot.digest !== args.planDigest) {
      throw new Error('the project or rename plan changed since the preview; run rename_preview again and confirm the new plan');
    }
    const [taken] = snapshot.snapshots;
    // A file that is renamed is checked against the text the digest was made from, even when no edit touches it.
    // A folder is checked by the digest of everything in it, and its files that change are checked by the plan.
    let guardedFiles: FilePlan[] = files;
    if ('source' in taken && !files.some((file) => file.path === oldPath)) {
      const bom = taken.source.startsWith('\uFEFF');
      guardedFiles = [...files, { path: oldPath, source: { text: bom ? taken.source.slice(1) : taken.source, bom }, edits: [], validateOnly: true }];
    }
    // Read before the write: a path inside a renamed folder is gone from its old place afterwards.
    const warnings = namedByConfig(scope.root, config, renames);
    const written = writePlan(scope.root, guardedFiles, renames[0]);
    return { root: scope.root, from: args.from, to: args.to, ...written, planDigest: snapshot.digest, warnings };
  });
}
