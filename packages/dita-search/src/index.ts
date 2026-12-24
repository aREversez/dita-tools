// What a program may import from `dita-search`: the index over the blocks of a project, and the query on it. Everything
// else (the tokenizer, the ranking constants, the snippet) is not exported: it may change in any release, and a saved
// index does not depend on it.
//
// `SearchIndex` reads no DITA: it takes blocks, and so does `chunksOf`. `buildSearchIndex` and `buildChunks` are the join
// with `dita-text`: they read a project, as `dita-text` is told to, and index or cut what they find. The command
// (`dita-search`) is built on these.

export { buildChunks, buildSearchIndex } from './build';
export type { Built, BuiltChunks } from './build';
export { chunksOf, serializeChunks, CHUNKS_FORMAT, CHUNKS_VERSION, DEFAULT_MAX_CHARS } from './chunks';
export type { Chunk, ChunkBlock, ChunkKind, ChunkOptions } from './chunks';
export { SearchIndex, INDEX_FORMAT, INDEX_VERSION } from './searchIndex';
export type { Breadcrumb, Hit, IndexBlock, IndexBuild, IndexFile, QueryOptions, QueryResult } from './searchIndex';
export { QueryError } from './query';
export type { Span } from './snippet';
