# dita-project

A library, not a command. It holds what [`dita-check`](https://www.npmjs.com/package/dita-check),
`dita-fix`, `dita-mcp` and `dita-text` share to load a DITA project, built on
[`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core). If you want a tool, install one of those.

Each tool keeps what is its own: the configuration it reads, the crawl it runs, the scope it builds from them, the
words of its messages. What is here is the same rule in all of them.

| Export | What it is |
| --- | --- |
| `findRoot(map)` | The nearest folder above the map that holds a `.git` (folder or file), or the map's own folder. The default read root. |
| `enforceRoots(host, roots)` | `host` with a read boundary: a file outside the roots cannot be read or found, a symbolic link out of them is refused, and what was refused is recorded (`refused()`). |
| `readCrawlFilter(path)` | Reads a DITAVAL into the filter a crawl applies. |
| `reportPath(root, path)`, `insideRoot(root, path)`, `samePath(a, b, caseSensitive)` | Paths in an answer: relative to the root and written with `/`; a path from the caller made absolute and kept inside the root; paths compared as core compares them. |
| `exactCase(host, root)`, `asOnDisk(root, given, path)`, `exactExists(root)`, `spellingOnDisk(path)` | File names read the way Linux reads them on every system, so a name written in another case is missing here as it is in a Linux build. |
| `rootNote(scope, refused, consequence)` | The warning that a guessed root kept the analysis from files the project names. The tool passes the last clause. |
| `fitRoot(args, config, cwd, tools)` | Grows a root nothing named to hold the files the maps name. The tool passes its `resolveScope` and `crawlProject`. |

It needs Node 20 or later. Its only dependency is `@dita-viewer/core`, at an exact version. Nothing inside the
package can be imported except what the package exports.

The version of `dita-project` that a tool asks for is exact, so a change to the rule is a release of the tool that
takes it, and its changelog says so.
