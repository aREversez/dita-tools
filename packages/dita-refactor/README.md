# dita-refactor

A library, not a command. It holds what [`dita-fix`](https://www.npmjs.com/package/dita-fix) and `dita-mcp` share to
change a DITA project: the plan of a link repair or a rename, which references change and to what, and the write of
that plan, whole or not at all, inside the project root. It is built on
[`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core) and
[`dita-project`](https://www.npmjs.com/package/dita-project). If you want a tool, install one of those.

Each tool keeps what is its own: the configuration it reads, the scope it builds, the crawl it runs and the words of
its root warning. The tool hands the crawl and the warning in as `RefactorTools`; what is here is the same rule in
all of them.

| Export | What it is |
| --- | --- |
| `planLinks(scope, tools, options?)` | The repair of references to a file that is not there: each is pointed at the file of that name that exists, when there is exactly one. The rest is listed with its candidates, never guessed. |
| `planRename(scope, tools, from, to, cwd)` | The rename or move of a file or a folder, and every reference to it, including the references of the files that move with it. |
| `loadProject(scope, tools, extra?)` | The files that can hold a reference, read once: those the crawl opened, plus any the caller adds. |
| `planEdits(texts, renames)`, `applyEdits(text, edits)`, `describeEdits(root, plans)` | The edits core proposes for a set of renames, per file and with the text they were computed from; an edit applied to a text; the edits as lines a person reads. |
| `findUnscannedReferences(root, scanned, renames)`, `unscannedRenameWarnings(root, scanned, renames)` | What references a rename would change in files the run did not read (`scanned` is what it read), and the warnings a rename plan prints about them when those files are outside the run. |
| `writePlan(root, files, move?)` | Writes the plan, and makes the move last. Nothing is written when a path is outside `root`, a file changed since it was read, or an edit does not fit. A failure half-way puts the written files back and removes the folders this write made. |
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
- All or nothing as far as the file system allows: the new folders of a move are made first, the files are written
  one by one, and the move is made last. If a step fails, files still containing this write's planned output are
  put back from the text they had. A file someone else changed after it was written is left alone and named in the
  error, not overwritten; the file whose own write failed is always put back, since the write may have cut it short.
  The folders this write made are removed, innermost first and only while they are empty. A folder that gained a file
  of someone else's is kept, and the error says so.

## Limits

One project at a time per process. The read roots of `@dita-viewer/core` (`setReadRoots`) are process-wide state, and
the crawl a tool hands in sets them for its length. Two plans for two projects made at once in one process would
read each other's roots; make them one after the other, or in separate processes. The request for per-call roots is
in [core issue #29](https://github.com/aREversez/VS-Code-DITA-Viewer/issues/29).

It needs Node 20 or later. Its dependencies are `@dita-viewer/core` and `dita-project`, at exact versions. Nothing
inside the package can be imported except what the package exports.
