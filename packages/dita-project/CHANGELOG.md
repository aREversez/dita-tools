# Changelog

All notable changes to `dita-project`.

## 0.8.0 - 2027-01-02

### Changed

- `@dita-viewer/core` 1.13.0. The shared check layer delegates to core instead of keeping its own copies:
  `CHECK_OPTIONS` and `completenessOptions` resolve core's `build` preset through `resolveCheckOptions`,
  `readCrawlFilter` parses with core's `parseCheckDitaval`, `exactCase` is core's, and `assertDitaMaps`,
  `notingReader` and `publicationDuplicateFilter` are re-exported from core. The switches, the findings and the
  error messages are the same; the editor's check run now uses the same functions (core's CHECK-PARITY.md).
  `checkAdditions` keeps only the encoding and conref-cycle category constants and `normPath`.

### Removed

- `checkCrawl` and `CrawlCheckOptions`. `dita-check` and `dita-mcp` run core's `runCheckSet`, so nothing called them;
  a caller of its own uses `runCheckSet` with the `build` preset.

## 0.7.1 - 2027-01-01

### Changed

- `@dita-viewer/core` 1.12.0. What is loaded and checked is the same.

## 0.7.0 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.11.0. `checkCrawl` now takes the `conkeyref` element address, `@longdescref`
  targets, content reference loops and the `non-utf8-file` warning from core's `runChecks`; the local conkeyref and
  longdescref rules are removed. With `checkNonDita` off, a `conkeyref` address is no longer reported, as a direct
  `conref` address is not.
- `notingReader(host, notes)` and `ReadNotes` note only files that could not be read (`unreadable`); `notUtf8` and
  `longdescTexts` are removed, and `CrawlCheckOptions.longdescTexts` with them. `ENCODING_CATEGORY` and
  `ENCODING_MESSAGE` stay and match core's `non-utf8-file` finding.

## 0.6.1 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.10.0. What is loaded and checked is the same.

## 0.6.0 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.9.0. `checkCrawl` hands core `CheckEnv.conrefCycles` (the run's filter, `buildKeyMapFromMap`
  and `resolveTopicXml`), so content reference loops are reported by core's rule under the same `conref-cycle`
  category and per publication. Core runs its loop check only with `checkNonDita`; when that switch is off,
  `checkCrawl` calls core's `conrefCycleIssues` itself, so loops are still reported. The local copy of the loop rule
  and the `ConrefCycleIssue` type are removed; `CONREF_CYCLE_CATEGORY` stays.
- The filter that dropped two false findings of core 1.8.0 (`invalid-conref-form` for a `conkeyref` with a
  `conrefend`, and `link-key-without-target` for a key whose definition has an `href`) is removed: core 1.9.0 no
  longer reports either.

## 0.5.0 - 2026-12-28

### Fixed

- `conrefCycleIssues` now resolves content reference loops per publication: each root map's key map and the files
  that map reaches decide the `@conkeyref` edges and which topics are resolved. Before, all root maps' key maps were
  applied to every file, and the key targets came from the crawl's shared key space, so two maps that defined a key
  differently for a shared topic could hide a loop when the non-looping map was crawled first.

## 0.4.0 - 2026-12-27

### Fixed

- The pinned core 1.8.0 is filtered of two findings the DITA rules do not call for: a `conkeyref` with a `conrefend`
  no longer gives an `invalid-conref-form` error, and a link to a key whose definition has an `href` (a web page or a
  mail address) no longer gives `link-key-without-target`.

### Added

- Content reference loops: `conrefCycleIssues`, `CONREF_CYCLE_CATEGORY` and `ConrefCycleIssue`; `checkCrawl`
  includes a `conref-cycle` error for each reference that closes a loop (the case `dita-text` warns as `(cycle)`),
  leaving out references inside content a DITAVAL excludes.
- The checks of `dita-check` and `dita-mcp`, which each held a copy of them: `checkCrawl`, `notingReader`,
  `assertDitaMaps`, `CHECK_OPTIONS`, `CHECK_FLAGS`, `isCheckFlag`, `completenessOptions`, `ENCODING_CATEGORY`,
  `ENCODING_MESSAGE` and `normPath`.

## 0.3.0 - 2026-12-25

### Added

- `topicTitle(absPath)` and `titleAdder(root)`: the raw title of a topic, map or bookmap, for labelling an answer.

### Changed

- `@dita-viewer/core` 1.8.0.

## 0.2.1 - 2026-12-24

### Changed

- `@dita-viewer/core` 1.7.0.

## 0.2.0 - 2026-12-22

### Added

- `decodedWithoutLoss(text, file)`: whether text read from a file as UTF-8 is what the file holds. A file that is not UTF-8
  (GBK, Latin-1, UTF-16) is read with U+FFFD in its place; `dita-refactor` and `dita-text` use this to leave such a file
  alone instead of writing the replacement characters back or feeding them on as text.

### Changed

- `@dita-viewer/core` 1.6.0.

## 0.1.1 - 2026-12-21

Fixed: `fitRoot` no longer loops forever on Windows when a file the maps name is on another drive or share and exists:
the climb to a folder that holds it now stops at the top of the drive and leaves the root as it was.

Fixed: `enforceRoots` no longer calls a missing file outside the root when the root is reached through a symbolic link
(macOS: `/tmp`, `/var`). A broken reference was refused with "outside the read root" and listed in `refused()`
instead of being a missing file; it is now judged by the folder it would be in, and one that is really outside is
still refused.

Tests: `readCrawlFilter` (none before), links to files and to folders, dangling links, `..` and relative paths, roots
that are links or have no entry, and two boundaries side by side; on Windows the folder link falls back to a junction
instead of skipping the test.

Docs: `insideRoot` resolves and does not clamp; `readCrawlFilter` does not check the root; what the shared read roots
of core do to a second project.

## 0.1.0 - 2026-12-18

First version. It holds what `dita-check`, `dita-fix`, `dita-mcp` and `dita-text` each carried a copy of, now in one
place: `findRoot`, `enforceRoots`, `readCrawlFilter`, `reportPath`, `insideRoot`, `samePath`, `exactCase`,
`asOnDisk`, `exactExists`, `spellingOnDisk`, `rootNote` and `fitRoot`. The code is the code of the copies; where the
copies differed (the closing clause of the root warning, the scope and crawl that `fitRoot` runs) the tool passes
its own in.
