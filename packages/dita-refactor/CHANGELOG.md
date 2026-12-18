# Changelog

All notable changes to `dita-refactor`.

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
