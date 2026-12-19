// The corpus of two sides: each side's feed read with `dita-text`, then paired.

import { buildFeed, type Feed, type FeedOptions, type FeedRecord, type Scope } from 'dita-text';
import { pairCorpus, pairFiles, type Pair, type Unmatched } from './pair';

export interface SideInput {
  scope: Scope;
  /** The language of the side: it is what text that says no language is taken to be in, and what a block that says another one is measured against. */
  lang: string;
}

/** What reading a side left behind besides its records. */
export interface SideReport {
  records: number;
  topics: number;
  /** Topics that were not read, and why. The corpus is incomplete when this is not empty. */
  skipped: string[];
  /** References that filled in nothing. */
  unresolved: string[];
  notes: string[];
}

export interface Corpus {
  pairs: Pair<FeedRecord>[];
  unmatched: Unmatched<FeedRecord>[];
  /** The files of the two feeds, by whether both have them. */
  files: { both: string[]; srcOnly: string[]; tgtOnly: string[] };
  sides: { src: SideReport; tgt: SideReport };
}

const reportOf = (feed: Feed): SideReport => ({ records: feed.records.length, topics: feed.topics, skipped: feed.skipped, unresolved: feed.unresolved, notes: feed.notes });

/**
 * Reads the source side and then the target side, never both at once: `buildFeed` sets the read roots of core, which
 * are process-wide, for as long as it runs, so two feeds read at the same time would read each other's roots.
 * `build` is `buildFeed`; a test passes another to watch how it is called.
 */
export async function buildCorpus(src: SideInput, tgt: SideInput, build: (scope: Scope, options?: FeedOptions) => Promise<Feed> = buildFeed): Promise<Corpus> {
  const srcFeed = await build(src.scope, { lang: src.lang });
  const tgtFeed = await build(tgt.scope, { lang: tgt.lang });
  const { pairs, unmatched } = pairCorpus(srcFeed.records, tgtFeed.records, { srcLang: src.lang, tgtLang: tgt.lang });
  return {
    pairs,
    unmatched,
    files: pairFiles(
      srcFeed.records.map((r) => r.file),
      tgtFeed.records.map((r) => r.file),
    ),
    sides: { src: reportOf(srcFeed), tgt: reportOf(tgtFeed) },
  };
}
