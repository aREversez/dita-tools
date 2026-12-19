// What a program may import from `dita-text`: the feed of a project as records, and the scope that says what is read.
// The command (`dita-text`) is built on exactly these; nothing here starts it, and `cli.ts` is never loaded from here.
//
// Everything else in the package (the crawl, the extractor, the config reader) is not exported: it may change in any
// release. The shape of a record is the feed's, so its frozen fields (see the README) are frozen here too.
//
// `buildFeed` sets the read roots of `@dita-viewer/core`, which are process-wide, for as long as it runs: call it for
// one scope at a time, never for two at once.

export { buildFeed } from './feed';
export type { Feed, FeedOptions, FeedRecord } from './feed';
export { resolveScope } from './scope';
export type { Scope, ScopeArgs } from './scope';
export type { MapEntry } from './config';
