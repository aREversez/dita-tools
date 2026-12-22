// What a program may import from `dita-text`: the feed of a project as records, and the scope that says what is read.
// `buildBlocks` is the second export: the same text as the feed does not report it, for search (see search.ts). The
// command (`dita-text`) is built on the feed and the scope; nothing here starts it, and `cli.ts` is never loaded from here.
//
// Everything else in the package (the crawl, the extractor, the config reader) is not exported: it may change in any
// release. The shape of a record is the feed's, so its frozen fields (see the README) are frozen here too.
//
// `buildFeed` and `buildBlocks` set the read roots of `@dita-viewer/core`, which are process-wide, for as long as they run:
// call them for one scope at a time, never for two at once.

export { buildFeed } from './feed';
export type { Feed, FeedOptions, FeedRecord } from './feed';
export { buildBlocks } from './search';
export type { Blocks, BlocksOptions, GroupKind, SearchBlock } from './search';
export { resolveScope } from './scope';
export type { Scope, ScopeArgs } from './scope';
export type { MapEntry } from './config';
