# Changelog

All notable changes to `dita-fix`.

## 0.9.0 - 2027-01-02

### Changed

- `@dita-viewer/core` 1.13.0, `dita-project` 0.8.0 and `dita-refactor` 0.8.5 (their delegation to core; see
  `dita-project`'s changelog). What `links` repairs and what it lists as inside a git submodule is the same.
- `dita-check.json` accepts the optional `profiling` key (see `dita-check`'s changelog), so one config file works
  across the tools; `dita-fix` reads and shape-checks it, and does not run the profiling checks.

## 0.8.4 - 2027-01-01

### Changed

- `@dita-viewer/core` 1.12.0, `dita-project` 0.7.1 and `dita-refactor` 0.8.4. What `links` repairs and what it lists
  as inside a git submodule is the same.

## 0.8.3 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.11.0, `dita-project` 0.7.0 and `dita-refactor` 0.8.3. What `links` repairs and what it lists as
  inside a git submodule is the same.

## 0.8.2 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.10.0, `dita-project` 0.6.1 and `dita-refactor` 0.8.2. What `links` repairs and what it lists as
  inside a git submodule is the same.

## 0.8.1 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.9.0, `dita-project` 0.6.0 and `dita-refactor` 0.8.1. Link repair uses core's submodule
  protection (`parseGitmodules`, `protectedFolders`); what `links` repairs and what it lists as inside a git submodule
  is the same.

## 0.8.0 - 2026-12-28

### Fixed

- `links` no longer reports a `conrefend` beside a `conkeyref` as a broken reference to the path written there; DITA
  1.3 replaces its file and topic with the key's target. On the pinned `userguide` project the three false broken
  references are gone.
- `rename` and `links` now print a warning naming files outside the root that the maps name and that were not read,
  for example through a symbolic link that leads out of the root, since references in them are not rewritten.

### Changed

- `dita-project` 0.5.0 and `dita-refactor` 0.8.0.

## 0.7.0 - 2026-12-27

### Fixed

- `links` no longer points a reference into a git submodule declared in `.gitmodules` at a same-named file of this
  repository. Such references are listed as not repaired, with the reason `inside a git submodule declared in
  .gitmodules; not repaired by name`, and never written, even with `--accept-case`. `.gitmodules` is looked for in
  every folder above the missing file, including above the root of the run, so `--root` may be a folder below the
  repository top.

## 0.6.3 - 2026-12-25

### Changed

- `@dita-viewer/core` 1.8.0, `dita-project` 0.3.0 and `dita-refactor` 0.6.2. What `dita-fix` does and prints is the same.

## 0.6.2 - 2026-12-24

### Changed

- `@dita-viewer/core` 1.7.0, `dita-project` 0.2.1 and `dita-refactor` 0.6.1. What `dita-fix` does and prints is the same.

## 0.6.1 - 2026-12-24

### Changed

- `dita-refactor` 0.6.0. What `dita-fix` does and prints is the same.

## 0.6.0 - 2026-12-24

### Added

- Accepts `"terms"` in `dita-check.json`, used by `dita-check`'s terminology check, and checks its shape like the
  other readers of that file. Before, a config with it exited 2 as an unknown key.

### Fixed

- `rename` warns when it moves a term file named by `terms` in `dita-check.json`, which `dita-check` would then fail
  to read; the config is not rewritten, as for the other paths it names.
- `rename` warns when the baseline in `dita-check.json` lists findings under the renamed file or folder, which
  `dita-check` would report as new afterwards.

### Changed

- `dita-refactor` 0.5.0: a rename warns when the baseline lists findings under the renamed path.

## 0.5.1 - 2026-12-23

### Changed

- `dita-refactor` 0.4.1: a rename that only changes the case of a long name no longer fails with `ENAMETOOLONG` where
  the file system ignores case.

## 0.5.0 - 2026-12-22

### Changed

- `dita-refactor` 0.4.0: each file is replaced through a temporary sibling and a rename, so a failed or interrupted
  write leaves no file cut. A symbolic link is followed to its target while the link stays a link, a file the process
  cannot write is refused before anything is written, and a long file name near the file system limit can be written.
  Across files it is still not all or nothing: a process killed between two files can leave part of the plan applied.

## 0.4.0 - 2026-12-22

### Fixed

- `dita-fix rename` now warns which files under the root that the maps of the run did not reach (a second root map, a
  translation, a bookmap of the same topics) hold references the rename would change, with the number each holds. Those
  files are not rewritten, and the warning tells the reader to name the maps that reach them. The search covers every
  DITA file under the root and also warns when it was cut short or could not read a file as UTF-8. Needs
  `dita-refactor` with `unscannedRenameWarnings`.
- A `dita-check.json` that starts with a byte order mark (PowerShell 5's `Out-File -Encoding utf8` and older editors
  write one) was refused with "Unexpected token" and a character that cannot be seen. The mark is now ignored, in the
  config of every tool.

### Changed

- `@dita-viewer/core` 1.6.0.
- `dita-fix links` and `dita-fix rename` no longer rewrite a file that is not UTF-8 (a GBK or UTF-16 topic): it keeps its
  bytes and the plan says it was not searched, where the Chinese text of such a file used to be replaced by U+FFFD
  outside the edit. A dry run of `rename` refuses a destination below a symbolic link that leads out of the root, as
  `--write` always did. Both come from `dita-refactor` 0.3.0, on `dita-project`
  0.2.0.

## 0.3.1 - 2026-12-21

### Fixed

- On Windows, a file the maps name on another drive or share no longer sends the search for a wider root into a loop
  that never ends. The root stays as it was, and the file is left out and named in the warning.
- A missing file under a root that is reached through a symbolic link (macOS: `/tmp`, `/var`) is a missing file, and
  no longer one "outside the read root": the warning about a guessed root does not name it.
- A rename of a folder with more files than the limit warns instead of leaving the references of the others unchanged,
  as `dita-refactor` 0.2.1 does.

### Changed

- `dita-project` 0.1.1 and `dita-refactor` 0.2.1, which the changes above come from.

## 0.3.0 - 2026-12-19

### Fixed

- A map named with `--map` that `dita-check.json` lists too keeps the DITAVAL the config gives it, whatever the
  capitalization it is spelled with on a file system that ignores case (Windows, macOS). It was matched by the text
  of its path, so `--map Guide.ditamap` for a config that lists `guide.ditamap` was another map, and the repair was
  made without the DITAVAL: about different content than the check. It is matched with `samePath` of `dita-project`.
- `links` no longer repairs a name found once when a folder of the project could not be read (a permission error, say):
  a file of that name in that folder was never seen, so the name may not be the only one. It lists the name, and
  does not apply a name that differs in case only with `--accept-case` either. A warning names the folders and the
  error codes.
- `rename` of a folder warns when a folder inside it could not be read: the relative references of the files there are
  not rewritten, and move with the folder as they are.

### Changed

- `dita-refactor` 0.2.0, which the two changes above come from.

## 0.2.0 - 2026-12-18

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
- Planning a repair or a rename, and writing the plan, come from the new package `dita-refactor`, which `dita-mcp`
  shares, in place of code that only `dita-fix` held. The command, its output and what it writes are as they were,
  with one addition: a plan is only written inside the root, and a path outside it is refused before any file is
  read or written (see below). The installed package is smaller by the code that moved.
- A failed write no longer overwrites a file that someone else changed after `dita-fix` wrote it: the file is left as
  it is and the error names it among those that could not be put back.

### Added

- A write refuses a path that is outside the root, whether it is written as `../`, as an absolute path or reaches
  out through a symbolic link, before it touches the disk. The plans `dita-fix` makes never hold such a path; this
  is for the day a plan comes from somewhere else.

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
