# Changelog

All notable changes to `dita-mcp`.

## Unreleased

### Added

- An MCP server over stdio, `dita-mcp`, with eight read-only tools:
  - `check`: the completeness checks of `@dita-viewer/core` 1.3.0 on the project's maps, with the `checks` of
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
- The root a tool call names can narrow what is read but not widen it: it must be inside the folder the server was
  started to read (`--root`, else the root of `dita-check.json`, else the repository of the first map, else of the
  working folder). Otherwise the call is refused with an error that names that folder, so an agent cannot lift the
  boundary by itself.

### Fixed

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
