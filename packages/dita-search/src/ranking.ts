// How hits are ordered (docs/plans/search-plan.md, 6.2). The constants are here and nowhere else; the tests pin the order they
// give on a small fixture, not the scores.

export const RANKING = {
  /** BM25, over blocks. */
  k1: 1.2,
  b: 0.75,
  /** What a block's score is multiplied by, by what it is. A topic title and a `navtitle` say what the topic is about. */
  boost: { topicTitle: 3, navtitle: 3, shortdesc: 2, sectionTitle: 2, code: 0.7, other: 1 },
  /** Added when the words of the query are in the block next to each other, in the order of the query. */
  phrase: 2,
  /** Scores closer than this are a tie, which `file` and `line` then decide. */
  tie: 1e-9,
} as const;
