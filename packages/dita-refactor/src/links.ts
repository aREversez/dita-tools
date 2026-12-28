// Repair of broken links: a reference to a file that is not there is pointed at the file of that name that is.
//
// What core proposes is used as it is. A name that exists once in the project ("unique") is repaired. A name that
// differs in case only is a different file on Linux, so it is repaired only when asked (`acceptCase`). A name
// that exists in several places, or nowhere, is never guessed at: it is listed, with the candidates, for a person
// to decide.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildFileIndex, findBrokenRefs, proposeFixes, type BrokenRef, type FixKind } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { conditionalRefs, withoutConkeyrefEnds } from './conditional';
import { describeEdits, planEdits, type EditLine, type FilePlan, type Rename } from './edits';
import { OUTPUT_FOLDERS, unreadableCodes, unreadableNames, walkFiles, MAX_INDEXED_FILES } from './files';
import { byCode } from './order';
import { reportPath } from 'dita-project';
import { loadProject, type RefactorScope, type RefactorTools } from './project';

export interface LinksOptions {
  /** Repair a reference whose file differs in the case of its name only. */
  acceptCase?: boolean;
}

export interface LinkFix {
  /** The missing file the references spell, relative to the root. */
  target: string;
  /** The file they will point at, relative to the root. */
  to: string;
  kind: FixKind;
  references: number;
}

export interface LinkLeft {
  target: string;
  /** `submodule` for a target inside a git submodule: a same-named file of this repository is a different file. */
  kind: FixKind | 'submodule';
  /** Relative to the root, best first; empty when nothing of that name exists. */
  candidates: string[];
  references: number;
}

/** The folders declared as git submodules in the `.gitmodules` of one folder, relative to that folder. */
function submoduleFolders(folder: string): string[] {
  let text: string;
  try {
    text = readFileSync(join(folder, '.gitmodules'), 'utf8').replace(/^\uFEFF/, '');
  } catch {
    return [];
  }
  const folders: string[] = [];
  let inSubmodule = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#') || line.startsWith(';')) continue;
    if (line.startsWith('[')) {
      inSubmodule = /^\[submodule\s+"/.test(line);
      continue;
    }
    if (!inSubmodule) continue;
    const match = /^path\s*=\s*(.*)$/.exec(line);
    if (match === null) continue;
    let value = match[1].trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    else value = value.replace(/\s+[#;].*$/, '');
    if (value !== '') folders.push(value);
  }
  return folders;
}

/**
 * Whether a path is inside a git submodule. A file there belongs to another repository, so a broken reference
 * into it is listed rather than repaired to a same-named file of this one.
 *
 * Every folder above the path is asked for a `.gitmodules`: the root of a run is often a folder below the top
 * (`--root specification`, or one guessed from the maps), and a submodule whose checkout has a `.git` directory
 * must not end the search before the `.gitmodules` of the repository that declares it is reached.
 */
function submoduleTest(): (path: string) => boolean {
  const { path: pathOps } = nodePlatform;
  const declared = new Map<string, string[]>();
  return (path) => {
    for (let folder = pathOps.dirname(path); ; folder = pathOps.dirname(folder)) {
      let folders = declared.get(folder);
      if (folders === undefined) {
        folders = submoduleFolders(folder).map((name) => pathOps.resolve(folder, name));
        declared.set(folder, folders);
      }
      const inside = folders.some((submodule) => {
        const rel = pathOps.relative(submodule, path);
        return rel === '' || (rel !== '..' && !rel.startsWith('..' + pathOps.sep) && !pathOps.isAbsolute(rel));
      });
      if (inside) return true;
      if (pathOps.dirname(folder) === folder) return false;
    }
  };
}

export interface LinksPlan {
  /** Absolute. */
  root: string;
  filesScanned: number;
  /** References to a missing file, and the distinct missing files they name. */
  brokenReferences: number;
  brokenTargets: number;
  fixes: LinkFix[];
  /** Broken references that need a decision, or cannot be repaired. */
  left: LinkLeft[];
  /** What would be written: for the apply step. */
  files: FilePlan[];
  /** The same edits as lines for a report. */
  edits: EditLine[];
  /** What the plan could not take into account. */
  warnings: string[];
}

export async function planLinks<Scope extends RefactorScope>(scope: Scope, tools: RefactorTools<Scope>, options: LinksOptions = {}): Promise<LinksPlan> {
  const project = await loadProject(scope, tools);
  const pathOps = nodePlatform.path;
  const rel = (path: string): string => reportPath(scope.root, path);

  const broken: BrokenRef[] = [];
  const conditional = project.filter === undefined ? undefined : conditionalRefs(project.filter);
  const conkeyrefEnds = withoutConkeyrefEnds();
  let excludedRefs = 0;
  for (const [path, source] of project.texts) {
    const found = findBrokenRefs({ file: { path, text: source.text }, exists: project.exists, pathOps });
    const own = conkeyrefEnds.keep(source.text, found);
    const kept = conditional === undefined ? own : conditional.keep(source.text, own);
    excludedRefs += own.length - kept.length;
    broken.push(...kept);
  }

  const listing = walkFiles(scope.root, MAX_INDEXED_FILES, OUTPUT_FOLDERS);
  const warnings = [...project.warnings];
  if (excludedRefs > 0) {
    warnings.push(
      `${excludedRefs} ${excludedRefs === 1 ? 'reference is' : 'references are'} in content the DITAVAL leaves out, and ${excludedRefs === 1 ? 'is' : 'are'} not looked at`,
    );
  }
  if (!listing.complete) warnings.push(`the project has more files than the ${listing.paths.length} that were indexed: a name found once is not repaired, only listed`);
  // A file of the name in a folder that was not listed would not be seen, so a name found once may not be the only one.
  const indexComplete = listing.complete && listing.unreadable.length === 0;
  if (listing.unreadable.length > 0) {
    const n = listing.unreadable.length;
    warnings.push(
      `${n} ${n === 1 ? 'folder' : 'folders'} could not be read (${unreadableCodes(listing.unreadable)}): ${unreadableNames(listing.unreadable, rel)}; the files in ${n === 1 ? 'it' : 'them'} are not in the index, so a name found once is not repaired, only listed`,
    );
  }
  const plan = proposeFixes({
    broken,
    index: buildFileIndex(listing.paths, pathOps),
    pathOps,
    roots: [scope.root],
    indexComplete,
  });

  const inSubmodule = submoduleTest();
  const renames: Rename[] = [];
  const fixes: LinkFix[] = [];
  const left: LinkLeft[] = [];
  for (const proposal of plan.proposals) {
    const target = proposal.target;
    const references = target.refs.length;
    const chosen =
      proposal.preselect ?? (options.acceptCase === true && indexComplete && proposal.kind === 'case' ? proposal.candidates[0]?.path : undefined);
    if (inSubmodule(target.targetPath)) {
      left.push({ target: rel(target.targetPath), kind: 'submodule', candidates: proposal.candidates.map((c) => rel(c.path)), references });
    } else if (chosen === undefined) {
      left.push({ target: rel(target.targetPath), kind: proposal.kind, candidates: proposal.candidates.map((c) => rel(c.path)), references });
    } else {
      renames.push({ oldPath: target.targetPath, newPath: chosen });
      fixes.push({ target: rel(target.targetPath), to: rel(chosen), kind: proposal.kind, references });
    }
  }
  fixes.sort((a, b) => byCode(a.target, b.target));
  left.sort((a, b) => byCode(a.target, b.target));

  const files = planEdits(project.texts, renames);
  const edits = describeEdits(scope.root, files);
  const expected = fixes.reduce((sum, fix) => sum + fix.references, 0);
  if (edits.length < expected) {
    warnings.push(`${expected - edits.length} of ${expected} references to repair were not rewritten: look at them in the check`);
  }

  return {
    root: scope.root,
    filesScanned: project.texts.size,
    brokenReferences: broken.length,
    brokenTargets: plan.proposals.length,
    fixes,
    left,
    files,
    edits,
    warnings,
  };
}
