# Changelog

All notable changes to `dita-search`.

## 0.7.0 - 2027-01-02

### Changed

- `@dita-viewer/core` 1.13.0, `dita-project` 0.8.0 (its delegation to core; see its changelog) and `dita-text`
  0.11.0. What is searched and found is the same.
- `dita-check.json` accepts the optional `profiling` key (see `dita-check`'s changelog), so one config file works
  across the tools; `dita-search` reads and shape-checks it, and does not run the profiling checks.

## 0.6.0 - 2027-01-01

### Output

- `dita-text` 0.10.0 and `@dita-viewer/core` 1.12.0: glossary keyrefs and `key/elementid` keyrefs read their text, so
  the blocks and chunks carry it and a query can find it. An index built before this release holds the old blocks;
  build it again to search the filled-in text.

## 0.5.4 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.11.0 and `dita-text` 0.9.3. What is searched and found is the same.

## 0.5.3 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.10.0 and `dita-text` 0.9.2. What is searched and found is the same.

## 0.5.2 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.9.0 and `dita-text` 0.9.1. What is searched and found is the same.

## 0.5.1 - 2026-12-28

### Changed

- `dita-text` 0.9.0. What is searched and found is the same.

## 0.5.0 - 2026-12-27

### Fixed

- Glossary terms and definitions, parameter-list terms and descriptions, and the parts of hazard statements are
  now indexed from the blocks of `dita-text`, and a glossary entry's `topic` is its term instead of an empty title.
  An index built before this change holds the old blocks; build it again.

## 0.4.1 - 2026-12-25

### Changed

- `@dita-viewer/core` 1.8.0 and `dita-text` 0.7.1. What is searched and found is the same.

## 0.4.0 - 2026-12-24

### Added

- Hits have `breadcrumbs`: every publication path that reaches the topic, as `{ map, path }`, from the map's title down
  to the topic. A topic published by two maps or referenced in two places has one entry for each; the section stays in
  `section` and the topic title in `topic`. The command prints one indented path line under each hit.
- Hits have `outerTopics`, the number of leading `section` entries that are topics around `topic`.
- `SearchIndex.build` accepts `breadcrumbs` and `outerTopics` on a block; the saved index stores them per document.

### Changed

- **A saved index of an earlier version is refused; build it again.** The index version is now 3 for the breadcrumbs.
- `dita-text` 0.7.0, for the `breadcrumbs` of its search blocks. A U+FEFF inside a word no longer splits it.
- `@dita-viewer/core` 1.7.0. A topic that only a map referenced as `resource-only` reaches is no longer found.

## 0.3.0 - 2026-12-24

### Added

- Accepts `"terms"` in `dita-check.json`, used by `dita-check`'s terminology check, and checks its shape like the
  other readers of that file. Before, a config with it exited 2 as an unknown key.

### Changed

- `dita-text` 0.6.0.

## 0.2.0 - 2026-12-23

### Fixed

- `chunks`: a table or list longer than the limit was one chunk, however long, and a model with an input limit would
  drop its end. It is now split between rows or items. The ids of those chunks, and the `prev` and `next` of their
  neighbours, change. Needs the `item` of a group from `dita-text`; without it a group is left whole.
- Ranking: a Chinese word of a query was matched as adjacent characters but scored as loose ones, so a block that had its
  characters scattered through other words could come first. It is now counted only where the word is. The same holds
  for a hyphenated word such as `DITA-OT`. A saved index does not need to be built again.

### Changed

- **A saved index of 0.1.0 is refused; build it again.** The index version is now 2: the blocks gained `keys` without
  the version saying so.

### Added

- A saved index records what built it (`built`: the versions of `dita-search`, `dita-text` and `@dita-viewer/core`, and
  the time). `SearchIndex.built` has it after loading.
- The README says that a saved index does not notice changes to the sources.

## 0.1.0 - 2026-12-22

### Fixed

- A hit in a block with several keys pointed `reuse` at the first key's definition, whichever word matched. It now
  points at the definition of the key that supplied a matched word, and a new field, `keys`, lists every key of the
  block with its definition. Rebuild a saved index to get both: an older one opens and answers as before.
- Under a DITAVAL, a key no longer takes its text from a definition the DITAVAL excludes (from `dita-text`).
- A `dita-check.json` that starts with a byte order mark (PowerShell 5's `Out-File -Encoding utf8` and older editors
  write one) was refused with "Unexpected token" and a character that cannot be seen. The mark is now ignored, in the
  config of every tool.
- Chinese: the query `工作区权限` did not find `工作区访问权限`, because ICU cuts `工作区` as one word in one sentence and as `工作`, `区` in another. Han characters are now tokens of their own, and a bare word of Chinese in a query is each of the words ICU cuts it into, all of which must be in the block, in any order. Quoted, the characters must be next to each other. The saved index holds blocks and not terms, so an index saved before opens as it was. Found with the acceptance fixture.
- `chunks`: two sibling sections with the same title were one chunk, because a block says the titles it sits under and not which section that is. The title block of a section that comes again in the run of that section now begins a new chunk. Found with the acceptance fixture (`Advanced diagnostics`, twice).

### Added

- The index over the blocks of text of a project (`SearchIndex`): one document per block, BM25 ranking with boosts for
  titles and short descriptions, AND of words, `"phrases"` and `prefix*`, filters by path, element, kind, language and
  map, snippets with the offsets of the words that matched, and a saved form (`toJSON`, `fromJSON`) that holds the
  blocks and not the terms. English and Chinese words are cut as one function does for the index and the query.
- `buildSearchIndex(scope, options)`, which reads a project with `dita-text` and indexes it.
- The command `dita-search`: `query` prints the hits as `file:line: snippet` or as JSON, `index --out` saves the index
  and `query --index` answers from it. Maps, root and DITAVAL as for `dita-text`, and `dita-check.json`. Exit codes 0,
  1 (a topic could not be read, so the index is incomplete, and the run says so) and 2.
- A release workflow, `RELEASING.md` and a pack check that installs the tarball into an empty project and searches a
  small one there.
- The chunk feed (`dita-chunks`, version 1): `dita-search chunks [--out <file>] [--max-chars <n>]` writes the text of a
  project as chunks for a retrieval system, as JSON Lines. A topic's title and short description, then each section, cut
  at block boundaries when longer than 1,200 characters, and never inside a block, a table or a code block; stable ids,
  a hash of the text alone, and `prev`/`next` per topic. Library: `chunksOf`, `buildChunks`, `serializeChunks`.

### Changed

- `@dita-viewer/core` 1.6.0.
