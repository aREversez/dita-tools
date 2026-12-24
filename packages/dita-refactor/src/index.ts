// What dita-fix and dita-mcp share to change a DITA project: the plan of a repair or a rename (which references
// change, and to what), and the write of that plan inside the root, replacing each file atomically. A failure puts
// back the files already written; a process killed between files can leave part of the plan applied. Each tool keeps
// what is its own: the scope it builds, the crawl it runs, the words of its messages; the tool hands the crawl and
// the root warning in.

export { planLinks, type LinkFix, type LinkLeft, type LinksOptions, type LinksPlan } from './links';
export { configWarnings, planRename, type RenamePlan } from './rename';
export { loadProject, REFERENCE_EXTENSIONS, type LoadedProject, type ProjectCrawl, type RefactorScope, type RefactorTools } from './project';
export { applyEdits, describeEdits, planEdits, type EditLine, type FilePlan, type Rename, type SourceText, type TextEdit } from './edits';
export { landsInside, writePlan, type Written } from './apply';
export { MAX_INDEXED_FILES, OUTPUT_FOLDERS, isCaseOnlyRename, sameEntry, unreadableCodes, unreadableNames, walkFiles, type FileList, type ListFolder, type UnreadableFolder } from './files';
export { conditionalRefs, type ConditionalRefs } from './conditional';
export { baselineWarnings } from './baseline';
export { findUnscannedReferences, unscannedRenameWarnings, type UnscannedReferences } from './unscanned';
