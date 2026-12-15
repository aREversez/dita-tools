# Changelog

All notable changes to `dita-fix`.

## Unreleased

### Added

- `dita-fix links`: points references to a missing file at the one file of that name that exists, and lists the
  rest (a name that exists in several places or nowhere, and, unless `--accept-case` is given, one that differs in
  case only).
- `dita-fix rename <from> <to>`: renames or moves a file or a folder and rewrites every reference to it, including
  the relative references inside the moved files.
- Nothing is written unless `--write` is given. `--json` prints the result as JSON.
- Reads `root` and `maps` from `dita-check.json`, as `dita-check` and `dita-mcp` do.
- `@dita-viewer/core` 1.5.0.
