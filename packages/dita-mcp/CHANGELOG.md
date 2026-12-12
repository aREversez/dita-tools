# Changelog

All notable changes to `dita-mcp`.

## Unreleased

### Added

- An MCP server over stdio, `dita-mcp`, with five read-only tools:
  - `check`: the completeness checks of `@dita-viewer/core` 1.2.0 on the project's maps, with the `checks` of
    `dita-check.json`, paged.
  - `where_used`: the references that point at a file, from core's reference graph, with file, line, kind and
    how the reference was written, and whether a root map reaches the file.
  - `unreferenced`: files no map and no topic they reach refers to, with core's include and exclude filters.
  - `key_lookup`: the definitions of one key in one map's key space (scope, href, target, file, line) and the
    places it is used, including the uses that match no definition.
  - `rename_preview`: the text edits a rename would make, from core's `computeRefEdits`, with file, line, column
    and the old and new text. Nothing is written.
- The project is whatever `dita-check.json` says (root, maps, per-map DITAVAL, checks), so an agent and a CI job
  see one definition of the project; `--root`, `--map` and `--config` set the defaults for a run.
- Every list is paged (`limit`, `offset`, `total`, `hasMore`, `nextOffset`); a call's failure is a tool error and
  leaves the server usable.
- The analysis reads only inside the root, and files it refused are listed.

### Fixed

- `key_lookup` called a bare key defined when its only definition lives inside a `keyscope`. The definition is
  still listed, with its `scopes`, since that is the near miss worth seeing, but `defined` is now false unless a
  definition is outside every scope; the answer no longer contradicts `undefinedUses`. A qualified name
  (`p.name`) is defined by a definition that carries it, as before.
