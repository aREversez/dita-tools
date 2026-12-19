// What a program may import from `dita-search`: the index over the blocks of a project, and the query on it. Everything
// else (the tokenizer, the ranking constants, the snippet) is not exported: it may change in any release, and a saved
// index does not depend on it.
//
// `SearchIndex` reads no DITA: it takes blocks. `buildSearchIndex` is the join with `dita-text`: it reads a project, as
// `dita-text` is told to, and indexes what it finds. The command (`dita-search`) is built on these two.

export { buildSearchIndex } from './build';
export type { Built } from './build';
export { SearchIndex, INDEX_FORMAT, INDEX_VERSION } from './searchIndex';
export type { Hit, IndexBlock, IndexFile, QueryOptions, QueryResult } from './searchIndex';
export { QueryError } from './query';
export type { Span } from './snippet';
