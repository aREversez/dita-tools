# dita-refactor

> Part of [dita-tools](https://github.com/aREversez/dita-tools#which-tool-do-i-need), a set of command-line and agent
> tools for DITA projects.

A library, not a command. It holds what [`dita-fix`](https://www.npmjs.com/package/dita-fix) and `dita-mcp` share to
change a DITA project: the plan of a link repair or a rename, which references change and to what, and the write of
that plan inside the project root, replacing each file atomically. A failure puts back the files already written; a
process killed between files can leave part of the plan applied. It is built on
[`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core) and
[`dita-project`](https://www.npmjs.com/package/dita-project). If you want a tool, install one of those.

Each tool keeps what is its own: the configuration it reads, the scope it builds, the crawl it runs and the words of
its root warning. The tool hands the crawl and the warning in as `RefactorTools`; what is here is the same rule in
all of them.

| Export | What it is |
| --- | --- |
| `planLinks(scope, tools, options?)` | The repair of references to a file that is not there: each is pointed at the file of that name that exists, when there is exactly one. The rest is listed with its candidates, never guessed. A reference into a folder declared in `.gitmodules` (read in every folder above the missing file, including above the run root, and passed to core's `proposeFixes` as protected folders) is listed with `kind: 'submodule'`, because a same-named file outside the submodule is a different file. A `conrefend` beside a `conkeyref` (with no `conref` fallback) is not a reference of its own: DITA 1.3 replaces its file and topic with the topic the key addresses. |
| `planRename(scope, tools, from, to, cwd)` | The rename or move of a file or a folder, and every reference to it, including the references of the files that move with it. |
| `loadProject(scope, tools, extra?)` | The files that can hold a reference, read once: those the crawl opened, plus any the caller adds. A file the maps name outside the root that was not read is named in `warnings` unless the root warning already names it. |
| `planEdits(texts, renames)`, `applyEdits(text, edits)`, `describeEdits(root, plans)` | The edits core proposes for a set of renames, per file and with the text they were computed from; an edit applied to a text; the edits as lines a person reads. |
| `findUnscannedReferences(root, scanned, renames)`, `unscannedRenameWarnings(root, scanned, renames)` | What references a rename would change in files the run did not read (`scanned` is what it read), and the warnings a rename plan prints about them when those files are outside the run. |
| `baselineWarnings(root, baseline, renames)` | The warnings a rename plan prints when `dita-check`'s baseline lists findings under a renamed path, which would come back as new; the baseline is not rewritten. |
| `writePlan(root, files, move?)` | Writes the plan, each file through a temporary sibling and a rename, and makes the move last. Nothing is written when a path is outside `root`, a file changed since it was read, or an edit does not fit. A failure removes the temporary file and puts the written files back; the folders this write made are removed. |
| `walkFiles`, `sameEntry`, `unreadableNames`, `unreadableCodes`, `OUTPUT_FOLDERS`, `MAX_INDEXED_FILES`, `conditionalRefs`, `REFERENCE_EXTENSIONS` | The helpers the plans use. |

The plans are data, and `writePlan` only writes a plan: it never makes one. A caller that shows a plan to a person
or to an agent and then applies it applies the plan it made, not one it was handed.

## What `writePlan` writes

- Only the edits of the plan, as small text edits. The rest of a file is kept byte for byte, including a byte order
  mark.
- Only below `root`. Every path of the plan (a file, where it will be, the move) is checked before the first file is
  read: a path that is not absolute, is the root itself, lies outside it, or leaves it through a symbolic link
  (also through a folder that does not exist yet, which the write would make) refuses the whole plan. This check
  is made before writing; it is not an operating-system sandbox and does not prevent another process from replacing
  a checked directory with a symbolic link between the check and the write. Do not use it as a boundary against a
  hostile process that can concurrently modify the project tree.
- Each file is replaced atomically. The new folders of a move are made first, then each file is written to a unique
  temporary sibling in the same folder and renamed over its target, and the move is made last. A write that fails,
  or a process killed while it writes, leaves the target whole with the text it had, never cut; a failed write
  removes its temporary file. A symbolic link is followed to its target and stays a link. A file to be rewritten that
  the process cannot write is refused before any file is written. The mode of the file is kept.
- Across files it is not all or nothing. If a step fails, files still containing this write's planned output are put
  back through another replacement. A file someone else changed after it was written is left alone and named in the
  error, not overwritten. A process killed between two files can leave part of the plan applied, with the rest as it
  was, and can leave a temporary sibling beside a file it was replacing; there is no recovery mechanism for that, so
  run it in version control and review the result. The folders this write made are removed, innermost first and only
  while they are empty. A folder that gained a file of someone else's is kept, and the error says so.

## Limits

One project at a time per process. The read roots of `@dita-viewer/core` (`setReadRoots`) are process-wide state, and
the crawl a tool hands in sets them for its length. Two plans for two projects made at once in one process would
read each other's roots; make them one after the other, or in separate processes. The request for per-call roots is
in [core issue #29](https://github.com/aREversez/VS-Code-DITA-Viewer/issues/29).

It needs Node 20 or later. Its dependencies are `@dita-viewer/core` and `dita-project`, at exact versions. Nothing
inside the package can be imported except what the package exports.
