# Changelog

All notable changes to `dita-fix`.

## Unreleased

### Fixed

- `rename --write` into a folder that does not exist yet no longer leaves that folder behind when a later write
  fails. The files were put back, the new folders were not. Now the folders this write made are removed again,
  innermost first and only while they are empty; one that gained a file of someone else's is kept, and the error
  says so. A folder that was already there is never touched.
- `links` and `rename` warn when the root is only the folder of the map (no root named, no repository above the map)
  and the project names files outside it. They were left out without a word: a topic in a sibling folder was
  reported as broken with no candidates, and the repair that `--root` finds was missed.
- Outside a repository the root is grown from the map's folder to hold the files the maps name that exist, as
  `dita-mcp` does, so `maps/` beside `topics/` needs no `--root`.

### Changed

- Project loading (the root, the read boundary, DITAVAL, paths and file-name case) comes from the new package
  `dita-project`, which `dita-fix` shares with the other tools, in place of a copy kept in step by hand. What it does
  and what it reports are as they were.

## 0.1.1 - 2026-12-15

### Fixed

- `rename` no longer applies a DITAVAL. A topic that only excluded content reaches was not read, so its references
  to the renamed file were left broken in the build that includes it, with no word of it. It now rewrites them and
  warns that the DITAVAL was not applied.
- `links` no longer repairs a reference to a file that exists only in build output: `out`, `dist`, `build` and
  `temp` directly under the root are left out of the files a name is looked up in.
- `rename` warns when `dita-check.json` names the renamed file or folder, which it does not rewrite.
- A write that fails half-way, or a move that is refused after the references were written, puts the written files
  back instead of leaving the project half renamed.
- A write that is refused before anything of it changes (a locked or read-only file) is no longer reported as a
  file that could not be put back; when nothing was changed, the error says so.
- The check that a rename does not overwrite a file, made again just before the write, no longer passes a name
  that differs in case only when that name is a different file, as it is on Linux.
- `--help` marks `--ditaval` as a `links` option, as `--accept-case` is; a rename does not apply a DITAVAL.

## 0.1.0 - 2026-12-15

### Added

- `dita-fix links`: points references to a missing file at the one file of that name that exists, and lists the
  rest (a name that exists in several places or nowhere, and, unless `--accept-case` is given, one that differs in
  case only).
- `dita-fix rename <from> <to>`: renames or moves a file or a folder and rewrites every reference to it, including
  the relative references inside the moved files.
- Nothing is written unless `--write` is given. `--json` prints the result as JSON.
- Reads `root` and `maps` from `dita-check.json`, as `dita-check` and `dita-mcp` do, and refuses a file that
  `dita-check` refuses: an unknown key or check name is an error.
- `links` leaves out a reference written in content the run's DITAVAL excludes, as `dita-check` does not report it,
  and says how many were left out.
- `@dita-viewer/core` 1.5.0.
