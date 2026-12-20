# Changelog

All notable changes to `dita-search`.

## Unreleased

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
- Not released: the package is private until its release.
