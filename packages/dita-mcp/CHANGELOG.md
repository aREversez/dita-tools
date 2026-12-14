# Changelog

All notable changes to `dita-mcp`.

## Unreleased

### Added

- An MCP server over stdio, `dita-mcp`, with eight read-only tools:
  - `check`: the completeness checks of `@dita-viewer/core` 1.4.0 on the project's maps, with the `checks` of
    `dita-check.json`, filtered by severity floor, category or file prefix, and paged.
  - `where_used`: the references that point at a file, from core's reference graph, with file, line, kind and
    how the reference was written, and whether a root map reaches the file.
  - `refs_of`: the other direction -- the references one file makes, with the line of each, where it lands and
    how it was written.
  - `unreferenced`: files no map and no topic they reach refers to, with core's include and exclude filters.
  - `map_outline`: the navigation elements of the maps and the maps they reference, in crawl order, with file,
    line, target or key and whether each carries its own navigation title.
  - `key_lookup`: the definitions of one key in one map's key space (scope, href, target, file, line) and the
    places it is used, including the uses that match no definition.
  - `list_keys`: every definition of one map's key space, sorted by key and scope, with an optional prefix.
  - `rename_preview`: the text edits a rename would make, from core's `computeRefEdits`, with file, line, column
    and the old and new text. Nothing is written.
- The project is whatever `dita-check.json` says (root, maps, per-map DITAVAL, checks), so an agent and a CI job
  see one definition of the project; `--root`, `--map` and `--config` set the defaults for a run.
- Every list is paged (`limit`, `offset`, `total`, `hasMore`, `nextOffset`); a call's failure is a tool error and
  leaves the server usable.
- The analysis reads only inside the root, and files it refused are listed.
- `--root`, or a `root` in `dita-check.json`, limits what any call may read: a call can narrow it, never widen
  it. Without either there is no limit on the path a call names. Outside a repository the root grows to hold the
  files the maps name, so that `maps/` beside `topics/` works.

### Fixed

- `where_used`, `refs_of`, `check`, `map_outline` and `key_lookup` gave the line of the closing `>` of a start tag that
  spans lines, while `rename_preview` gave the line of the attribute it rewrites, so the same reference had two
  lines. With `@dita-viewer/core` 1.4.0 the first five name the line the tag begins on, which is the line of the
  `href` in the usual case of a tag that begins with it; `rename_preview` still reports the line and column of the
  value to replace, which is a later line when the attribute is written after the tag begins.
- A relative `map` (`key_lookup`, `list_keys`) or `maps` entry, with no root to be relative to, was read from the folder
  the server was started in, which is rarely the project, and failed with the path it had wrongly worked out and
  nothing else, while a map named by its absolute path worked. It is now looked for in the workspace folders the
  client lists (the MCP `roots` capability), then in the folder the server runs in; a relative `root` is looked for
  the same way. When it is in none of them the error names every folder it looked in and says to pass an absolute path
  or set `root`; it also says why the workspace was not among them: the client does not declare the roots capability
  (start the server with `--root`), or it does and listing its roots failed (with the client's own message).

- On Windows and macOS, a reference whose capitalization differs from the file on disk opened the file, so the
  answers differed from Linux. File names below the root are now compared exactly on every system, as in
  `dita-check`.

- A `dita-check.json` that sets `"orphans"` was refused as having an unknown key, so a project that used the file for
  both `dita-check` and the agent could not start the server. `orphans` is accepted, with the shape `dita-check`
  requires, and ignored.
- A map that a call named and `dita-check.json` also listed lost the DITAVAL the file gave it, so an agent asking about
  that map saw content the CI job does not check. `key_lookup` and `list_keys` documented the opposite ("the config's,
  for the map it names") but applied it only when no map was named. The DITAVAL now comes with the map, in every tool;
  a `ditaval` in the call still replaces it.
- `key_lookup` called a bare key defined when its only definition lives inside a `keyscope`. The definition is
  still listed, with its `scopes`, since that is the near miss worth seeing, but `defined` is now false unless a
  definition is outside every scope; the answer no longer contradicts `undefinedUses`. A qualified name
  (`p.name`) is defined by a definition that carries it, as before.
