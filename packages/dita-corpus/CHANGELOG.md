# Changelog

All notable changes to `dita-corpus`.

## 0.5.1 - 2027-01-02

### Changed

- `dita-text` 0.11.0. The pairs are the same.

## 0.5.0 - 2027-01-01

### Output

- `dita-text` 0.10.0: a pair's text carries the glossary and `key/elementid` text the feed now fills in; a glossary
  keyref that read empty before reads its term now.

## 0.4.3 - 2026-12-31

### Changed

- `dita-text` 0.9.3. The pairs are the same.

## 0.4.2 - 2026-12-31

### Changed

- `dita-text` 0.9.2. The pairs are the same.

## 0.4.1 - 2026-12-31

### Changed

- `dita-text` 0.9.1. The pairs are the same.

## 0.4.0 - 2026-12-28

### Fixed

- A file was refused as `ambiguous-file` when two different blocks merely shared a line and one of them used a key
  (two paragraphs written on one line in `demo-project`), although blocks that share a line are paired in order. Only a
  block that `dita-text` marks `copy` — kept from a second or later reading of the same topic — is taken for a copy
  now; the three affected files of `demo-project` pair by position (39 pairs per side more), and two paragraphs written
  on one line at the end of a file are no longer refused.
- `numbers-differ` was raised on a French translation that writes thousands with a space (`1 000`, `10 000`), a
  decimal with a comma (`1,5`, `0,125`), or a number with a `k` suffix (`10k` against `10 000`). Each side is now read
  as its language writes numbers, so German `10.000` is ten thousand and matches English `10,000`, and not `10`. A
  version keeps its zeros (`1.10` is not `1.1`), and `7 2019` or `300 K` are not taken for one number in thousands when
  the other side reads them otherwise.

### Changed

- `dita-text` 0.9.0, for the `copy` field of the feed.

## 0.3.0 - 2026-12-27

### Fixed

- The feed now includes glossary terms and definitions, parameter-list terms and descriptions, and the parts of
  hazard statements, so they take part in pairing instead of being missing or merged into an enclosing block (from
  `dita-text`).

## 0.2.3 - 2026-12-25

### Changed

- `dita-text` 0.7.1. The pairs are the same.

## 0.2.2 - 2026-12-24

### Changed

- `dita-text` 0.7.0. A U+FEFF inside a word no longer splits it in the text of a pair, and a topic that only a map
  referenced as `resource-only` reaches is not published in its feed.

## 0.2.1 - 2026-12-24

### Changed

- `dita-text` 0.6.0. The pairs do not change: `dita-corpus` reads the feed with code-like inline elements kept.

## 0.2.0 - 2026-12-23

### Fixed

- `numbers-differ` was raised when one side wrote a number in digits and the other in words (`3 nodes`, `三个节点`). A
  number from 2 to 12 written out in English or Chinese now answers the digits. 1 is left out, as `one` and `一` are
  ordinary words.
- A run was paired by position when the two sides had the same elements, even if the blocks' ids differed or only one
  side had an id. Sides filtered differently could therefore pair a block with one id (or none) with a block with
  another id. A run is now listed `run-differs` when the ids do not match one for one, and the reason names the ids.

## 0.1.0 - 2026-12-22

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

### Fixed

- Under a DITAVAL, a key no longer takes its text from a definition the DITAVAL excludes (from `dita-text`).
