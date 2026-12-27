// What dita-check, dita-fix, dita-mcp and dita-text share to load a DITA project, and what dita-check and dita-mcp
// share to check one. Each tool keeps what is its own (the configuration it reads, the crawl it runs, the scope it
// builds from them, the shape of its report); everything below is the same rule in all of them.

export { findRoot } from './root';
export { enforceRoots, type Boundary } from './readBoundary';
export { readCrawlFilter } from './ditaval';
export { insideRoot, reportPath, samePath } from './paths';
export { decodedWithoutLoss } from './encoding';
export { titleAdder, topicTitle, type TitleCache } from './topicTitle';
export { asOnDisk, exactCase, exactExists, spellingOnDisk } from './exactCase';
export { rootNote, type GuessableScope } from './rootNote';
export { fitRoot, type FitRootTools, type FittableScope, type ScopeArgs } from './fitRoot';
export {
  assertDitaMaps,
  CHECK_FLAGS,
  CHECK_OPTIONS,
  checkCrawl,
  completenessOptions,
  isCheckFlag,
  notingReader,
  type CheckFlag,
  type ChecksOverride,
  type CrawlCheckOptions,
  type ReadNotes,
} from './checks';
export { CONREF_CYCLE_CATEGORY, ENCODING_CATEGORY, ENCODING_MESSAGE, normPath, type ConrefCycleIssue } from './checkAdditions';
