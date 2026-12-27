# dita-project

> Part of [dita-tools](https://github.com/aREversez/dita-tools#which-tool-do-i-need), a set of command-line and agent
> tools for DITA projects.

A library, not a command. It holds what [`dita-check`](https://www.npmjs.com/package/dita-check),
`dita-fix`, `dita-mcp` and `dita-text` share to load a DITA project, and what `dita-check` and `dita-mcp` share to
check one, built on
[`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core). If you want a tool, install one of those.

Each tool keeps what is its own: the configuration it reads, the crawl it runs, the scope it builds from them, the
words of its messages. What is here is the same rule in all of them.

| Export | What it is |
| --- | --- |
| `findRoot(map)` | The nearest folder above the map that holds a `.git` (folder or file), or the map's own folder. The default read root. |
| `enforceRoots(host, roots)` | `host` with a read boundary: a file outside the roots cannot be read or found, a symbolic link out of them is refused, and what was refused is recorded (`refused()`). With no roots it refuses everything, where core's `setReadRoots([])` lifts the limit. |
| `readCrawlFilter(path)` | Reads a DITAVAL into the filter a crawl applies. It reads the file it is given and does not check it against a root: the tool checks that the DITAVAL is inside the root first. |
| `reportPath(root, path)`, `insideRoot(root, path)`, `samePath(a, b, caseSensitive)` | Paths in an answer: relative to the root and written with `/`; a path from the caller made absolute against the root (it is not clamped: a `..` or an absolute path still leaves the root, so a tool that writes checks the result); paths compared as core compares them. |
| `decodedWithoutLoss(text, file)` | Whether text read from `file` as UTF-8 is what the file holds: a GBK or UTF-16 file is read with U+FFFD in place of its bytes, and what is written back or indexed from that text is not the file's. |
| `exactCase(host, root)`, `asOnDisk(root, given, path)`, `exactExists(root)`, `spellingOnDisk(path)` | File names read the way Linux reads them on every system, so a name written in another case is missing here as it is in a Linux build. |
| `rootNote(scope, refused, consequence)` | The warning that a guessed root kept the analysis from files the project names. The tool passes the last clause. |
| `fitRoot(args, config, cwd, tools)` | Grows a root nothing named to hold the files the maps name. The tool passes its `resolveScope` and `crawlProject`. |
| `checkCrawl(crawl, options)` | The findings of one crawl: core's completeness checks, the element a `conkeyref` names, `@longdescref` targets, content reference loops (`conref-cycle`), and only the duplicate ids and keys that meet in one publication. |
| `CHECK_OPTIONS`, `CHECK_FLAGS`, `isCheckFlag`, `completenessOptions(checks, ditavalFiles)` | The default checks and the switches a caller has. |
| `notingReader(host, notes)`, `ENCODING_CATEGORY`, `ENCODING_MESSAGE` | A host that notes the files it could not read or that are not UTF-8, and how the latter are reported. |
| `CONREF_CYCLE_CATEGORY`, `conrefCycleIssues(crawl, host, filter)` | Content reference loops reported as `conref-cycle` errors where core's resolver finds a cycle (the case `dita-text` warns as `(cycle)`); references inside content a DITAVAL excludes are left out. |
| `assertDitaMaps(crawl, maps)` | Refuses a topic given as a map. |
| `normPath(path, caseSensitive)` | The key a path is compared by. |

It needs Node 20 or later. Its only dependency is `@dita-viewer/core`, at an exact version. Nothing inside the
package can be imported except what the package exports.

The version of `dita-project` that a tool asks for is exact, so a change to the rule is a release of the tool that
takes it, and its changelog says so.

## Limits

One project at a time per process. The read roots of `@dita-viewer/core` (`setReadRoots`) are process-wide state, not
an argument of a call, and the tools set them for the length of a run and clear them after. `enforceRoots` bounds one
host and is not affected, but two analyses of two projects that run at once in one process, with different roots,
would read each other's, and the first to finish clears the roots of the other, which then reads without a limit what core reads on its own (the keys, the `conref`s and the topics a map lists). The files the crawl reads go through `enforceRoots` and stay bounded either way. `dita-mcp` queues its calls; a program that calls `dita-text` or `dita-refactor` itself must do the same. Run projects one after the other, or in separate processes. Core has no per-call roots yet; the
request is in [core issue #29](https://github.com/aREversez/VS-Code-DITA-Viewer/issues/29), "Per-call read roots instead of process-wide `setReadRoots`".
