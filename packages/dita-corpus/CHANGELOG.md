# Changelog

All notable changes to `dita-corpus`.

## Unreleased

### Added

- The pairing of the blocks of two language versions of a project (`pairCorpus`, `pairBlocks`, `pairFiles`): files by
  path; inside a file, blocks by `@id`, then runs between anchors by position when both sides have the same elements in
  the same order; everything else is listed with its reason.
- The command `dita-corpus`: reads the two sides with `dita-text` (one after the other), pairs them, and writes the
  pairs feed (`dita-pairs`, version 1) to `--out` or standard output and, with `--report`, a CSV of what was not
  paired. Roots, languages and maps are needed for each side; there is no config file. Exit codes 0, 1 (a topic could
  not be read), 2, and 3 with `--fail-on-unmatched`.
- A library entry that exports `pairBlocks`, `pairCorpus` and `pairFiles` and nothing else (a deep import fails), a
  release workflow, `RELEASING.md` and a pack check that installs the tarball into an empty project and pairs two
  small language versions there.
- Two more flags on a pair, `numbers-differ` and `keys-differ`, for a pair whose texts do not have the same numbers or
  name the same keys: the signs of two blocks paired by position that the translation had put in another order. A
  swap of blocks with no number or key in them is still not seen (see the README).
- Not released: the package is private until its release, and it depends on the library entry of
  `dita-text`, which is unreleased as well.

### Fixed

- Under a DITAVAL, a key no longer takes its text from a definition the DITAVAL excludes (from `dita-text`).
