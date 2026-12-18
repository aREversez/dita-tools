// Repair of broken links: a reference to a file that is not there is pointed at the file of that name that is.
//
// What core proposes is used as it is. A name that exists once in the project ("unique") is repaired. A name that
// differs in case only is a different file on Linux, so it is repaired only when asked (`acceptCase`). A name
// that exists in several places, or nowhere, is never guessed at: it is listed, with the candidates, for a person
// to decide.

import { buildFileIndex, findBrokenRefs, proposeFixes, type BrokenRef, type FixKind } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { conditionalRefs } from './conditional';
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
  kind: FixKind;
  /** Relative to the root, best first; empty when nothing of that name exists. */
  candidates: string[];
  references: number;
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
  let excludedRefs = 0;
  for (const [path, source] of project.texts) {
    const found = findBrokenRefs({ file: { path, text: source.text }, exists: project.exists, pathOps });
    const kept = conditional === undefined ? found : conditional.keep(source.text, found);
    excludedRefs += found.length - kept.length;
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

  const renames: Rename[] = [];
  const fixes: LinkFix[] = [];
  const left: LinkLeft[] = [];
  for (const proposal of plan.proposals) {
    const target = proposal.target;
    const references = target.refs.length;
    const chosen =
      proposal.preselect ?? (options.acceptCase === true && indexComplete && proposal.kind === 'case' ? proposal.candidates[0]?.path : undefined);
    if (chosen === undefined) {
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
