// What a program may import from `dita-search`: the index over the blocks of a project, and the query on it. Everything
// else (the tokenizer, the ranking constants, the snippet) is not exported: it may change in any release, and a saved
// index does not depend on it.
//
// Nothing here reads DITA. The blocks come from `dita-text`'s `buildBlocks`; the command and the library entry that join
// the two come in a later step of docs/search-plan.md.

export { SearchIndex, INDEX_FORMAT, INDEX_VERSION } from './searchIndex';
export type { Hit, IndexBlock, IndexFile, QueryOptions, QueryResult } from './searchIndex';
export { QueryError } from './query';
export type { Span } from './snippet';
