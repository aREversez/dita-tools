# Changelog

All notable changes to `dita-refactor`.

## Unreleased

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
