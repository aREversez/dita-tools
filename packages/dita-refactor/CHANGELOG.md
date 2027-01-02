# Changelog

All notable changes to `dita-refactor`.

## 0.8.5 - 2027-01-02

### Changed

- `@dita-viewer/core` 1.13.0 and `dita-project` 0.8.0 (its delegation to core; see its changelog). What is repaired
  and what is listed as `kind: 'submodule'` is the same.

## 0.8.4 - 2027-01-01

### Changed

- `@dita-viewer/core` 1.12.0 and `dita-project` 0.7.1. What is repaired and what is listed as `kind: 'submodule'` is
  the same.

## 0.8.3 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.11.0 and `dita-project` 0.7.0. What is repaired and what is listed as `kind: 'submodule'` is
  the same.

## 0.8.2 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.10.0 and `dita-project` 0.6.1. What is repaired and what is listed as `kind: 'submodule'` is
  the same.

## 0.8.1 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.9.0 and `dita-project` 0.6.0. `planLinks` reads `.gitmodules` with core's `parseGitmodules` and
  passes the submodule folders it finds above each missing file as `protectedFolders` to core's `proposeFixes`; the
  local copy of the submodule rule is removed. What is repaired and what is listed as `kind: 'submodule'` is the same.

## 0.8.0 - 2026-12-28

### Fixed

- `planLinks` no longer counts a `conrefend` on an element with `conkeyref` and no `conref` fallback as a reference
  of its own. DITA 1.3 replaces the file and topic of `conrefend` with the topic the key addresses, so a path there
  that does not exist is not a broken reference (three false ones on the pinned `userguide` project).
- `loadProject` now warns when the maps name files outside the root that were not read, for example through a
  symbolic link that leaves the root. `planLinks` and `planRename` therefore no longer pass over references in such
  files in silence. A guessed root keeps its single root warning.

### Changed

- `dita-project` 0.5.0.

## 0.7.0 - 2026-12-27

### Fixed

- `planLinks` no longer repairs a broken reference whose target is inside a git submodule declared in `.gitmodules`
  by pointing it at a same-named file of this repository; it is listed in `left` with `kind: 'submodule'` and its
  candidates. `LinkLeft.kind` now includes `'submodule'`.
- `planLinks` looks for `.gitmodules` in every folder above the missing file, including folders above the run root,
  so a root below the repository top still finds the submodule folders and a submodule whose checkout has a `.git`
  directory is recognized too.

## 0.6.2 - 2026-12-25

### Changed

- `@dita-viewer/core` 1.8.0 and `dita-project` 0.3.0. What a rename or a repair does is the same.

## 0.6.1 - 2026-12-24

### Changed

- `@dita-viewer/core` 1.7.0 and `dita-project` 0.2.1. What a rename or a repair does is the same.

## 0.6.0 - 2026-12-24

### Added

- `configWarnings(root, config, oldPath)`: the warnings a rename plan prints when `dita-check.json` names a path under
  the renamed one.

## 0.5.0 - 2026-12-24

### Added

- `baselineWarnings(root, baseline, renames)`: the warnings a rename plan prints when `dita-check`'s baseline lists
  findings under a renamed path, which would otherwise come back as new in the next `dita-check`.

### Fixed

- A rename plan now says when the baseline in `dita-check.json` lists findings under the renamed path. They would
  otherwise come back as new in the next `dita-check`, with nothing saying why. The baseline is not rewritten.
  When several renames overlap, a finding is counted once, under the most specific old path.

## 0.4.1 - 2026-12-23

### Fixed

- A rename that only changes the case of a long name could fail with `ENAMETOOLONG` where the file system ignores
  case, because its temporary sibling carried the whole name. The name is now shortened, as it is when a file is
  replaced.

## 0.4.0 - 2026-12-22

### Fixed

- `writePlan` overwrote each file in place, so a process killed while it wrote could leave that file cut, and a
  failed write could cut it until the rollback put it back. Each file is now written to a unique temporary sibling in
  the same folder and renamed over its target, and the mode of the file is kept; a failed write removes its
  temporary file and leaves the target whole. Rollback replaces the earlier files the same way. A symbolic link is
  followed and its target replaced while the link stays a link; a file the process cannot write is refused before
  any file is written, as a direct write would be; and the temporary sibling's name is shortened so a long file name
  near the file system's limit can still be written. Across files it is still not all or nothing: a process killed
  between two files can leave part of the plan applied, and the READMEs say so instead of "whole or not at all".

## 0.3.0 - 2026-12-22

### Added

- `landsInside(root, path)`: whether a write to `path` lands strictly below `root` once every symbolic link on the way is
  followed, the question `writePlan` asks before a write, for a caller that wants the answer before it plans one.

### Fixed

- `planRename` now looks for references to the renamed path in the files under the root that the run did not read (a
  second root map, a translation, a bookmap of the same topics), and warns about each with the number of references
  when the rename would change them. Those files are still not rewritten (the run was not asked about them), but the
  warning names them, so a project with more than one root map is not left with silently broken references. The plan
  also warns when the search was cut short by more files than the limit (100,000) or by a folder it could not read, or
  when an unread file is not UTF-8. `findUnscannedReferences` and `unscannedRenameWarnings` are exported for a caller
  that wants what was found.
- `planRename` told a dry run that a rename to a place below a symbolic link that leads out of the root would be made,
  and `--write` then refused it. The plan now refuses it, with the reason ("leads out of the root through a symbolic
  link"), so the dry run and the write agree.
- A file that is not UTF-8 (a GBK or UTF-16 topic) was read with U+FFFD in place of its bytes, and a rename or a link
  repair that had to edit it wrote that text back: the Chinese text of the file was replaced by replacement characters,
  outside the edit. `loadProject` now leaves such a file out and says so in a warning (it is neither searched nor
  rewritten, so the references in it are not updated), and `writePlan` refuses to rewrite one, before anything is
  written. A file that is only moved keeps its bytes. Needs `dita-project` with `decodedWithoutLoss`.

### Changed

- `@dita-viewer/core` 1.6.0.

## 0.2.1 - 2026-12-21

### Fixed

- `planRename` of a folder with more files than the limit (100,000) read only the first ones and said nothing, so
  the relative references of the others were not updated. It now warns, as it does for a folder it could not read.
  `planRename` takes the limit as an optional sixth argument, so that the warning can be tested.
- On Windows, a file the maps name on another drive or share no longer sends the search for a wider root into a loop
  that never ends. The root stays as it was, and the file is left out and named in the warning.
- A missing file under a root that is reached through a symbolic link (macOS: `/tmp`, `/var`) is a missing file, and
  no longer one "outside the read root": the warning about a guessed root does not name it.

### Changed

- `dita-project` 0.1.1, which the last two fixes above come from.

## 0.2.0 - 2026-12-19

### Fixed

- A folder that could not be read (a permission error, say) was passed over by `walkFiles` without a word, and both
  plans that use it answered as if the folder were empty. `planLinks` indexes the names of the project's files with
  it, so a name found once was repaired although a file of that name in the folder that could not be read was never
  seen; so was a name that differs in case only, with `acceptCase`. `planRename` of a folder reads the files that move
  with it, and the files in a subfolder that could not be read kept relative references that are wrong once the
  folder has moved, with no warning.

### Changed

- `walkFiles` returns `unreadable` as well: the folders it could not list, each with its error code. `complete` is
  still only about the file cap, so a caller that needs the whole list checks both. It takes the function that
  lists a folder as an optional fourth argument.
- `planLinks`, when a folder could not be read, lists a name found once instead of repairing it, and does not apply a
  name that differs in case only, even with `acceptCase`. A warning names the folders (three at most) and the error
  codes.
- `planRename` of a folder warns that the relative references of the files in a folder inside it that could not be
  read are not updated, and move with the folder as they are.

### Added

- `unreadableNames` and `unreadableCodes`, which write the folders and the codes of such a warning, and the types
  `UnreadableFolder` and `ListFolder`.

## 0.1.0 - 2026-12-18

First version. It holds the plan and the write that `dita-fix` carried, so that `dita-mcp` can use them instead of a
second copy: `planLinks` and `planRename` (which references change, and to what), `planEdits`, `applyEdits` and
`describeEdits` (the edits per file, and as lines a person reads), `loadProject` (the files of a project, read once),
`writePlan` (the write, whole or not at all), and the helpers they use (`walkFiles`, `sameEntry`, `conditionalRefs`).
The code is the code of `dita-fix`; the crawl and the words of the root warning, which differ by tool, are handed in
as `RefactorTools`.

### Added

- `writePlan(root, files, move?)` takes the root a plan may be written in, and refuses the whole plan, before it reads
  or writes anything, when a path of it (a file, where it will be, the move) is not absolute, is the root itself, lies
  outside the root, or leaves it through a symbolic link, including the folders a new file would be made in.
- A failed write puts back a file only while it still holds the text this write gave it. A file someone else changed
  since is left as it is and named in the error, not overwritten. The file whose own write failed is always put back
  from its original text, since a failed write may have cut it short.
- Taking away the folders a failed write made goes on past a folder that has already gone, so its empty parents are
  removed too.
- A path that cannot be resolved for a reason other than being missing (a permission error, a link loop) refuses the
  plan instead of being taken as a path that does not exist yet.
- A case-only rename on a case-insensitive file system moves through a unique temporary sibling, so the requested
  spelling is actually recorded on disk.
- A second name for the same file (a hard link) is a name that is taken, not a case-only rename: the move is refused
  before anything is written, instead of leaving a hidden temporary sibling behind.
- A `FilePlan` can be marked `validateOnly`: `writePlan` checks that the file is unchanged since it was read, as it does
  for every file of the plan, but does not rewrite it. A caller uses it to guard the source of a move that holds no
  reference to change.
