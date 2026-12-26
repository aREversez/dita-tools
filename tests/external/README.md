# External acceptance manifest

This folder holds the machine-readable list of third-party DITA projects used to verify that the tools work on real
projects. It is not part of `npm test`, `npm run verify` or CI: nothing here clones, downloads or runs external
projects. The process and record formats are defined in
[docs/plans/external-acceptance-plan.md](../../docs/plans/external-acceptance-plan.md); the human-readable inventory,
coverage matrix and first-batch proposal are in
[docs/testing/external-projects.md](../../docs/testing/external-projects.md).

## Files

- `projects.json` — one entry per candidate project (schema version 1).
- `../docs/testing/external-projects.md` — why each project is listed, what it covers and how the first batch was
  chosen.
- `../docs/testing/external-test-results.md` — created in phase 2; dated record of runs and findings.
- `../../scripts/accept-external.cjs` — phase 3 only; does not exist yet.

## `projects.json` fields

| Field | Meaning |
| --- | --- |
| `id` | Unique; matches the checkout directory name under the suite directory. |
| `repo` | `https` URL of the upstream repository. |
| `commit` | 40-character hex SHA that fixes the checkout. The runner refuses a project with any other value. |
| `ref` | Branch the commit was taken from; informational only. |
| `submodules` | Whether the repository declares submodules. A `true` entry needs its submodule commits recorded in the project notes. |
| `license` | License found in the checkout, or `"none found"`. |
| `size` | Source counts: `maps` (`.ditamap` and `.bookmap` files plus DITA-root `.xml` maps), `topics` (`.dita` and DITA-root `.xml` topics), and `rootMaps` (entry maps, relative to the project root). Generated directories (`out`, `temp`, `target`, `dist`, `node_modules`, `build`) are excluded. |
| `features` | Observed facts. `true` / `false`; `null` means not checked yet and blocks tasks that depend on it. |
| `batch` | `1` for the first batch, `2` for later, `null` for not yet scheduled. Batch 1 is `dita-techcomm`, `docs` and `userguide`, confirmed by the maintainer on 2026-12-26. |
| `targets` | One entry per package: `package`, `status` (`applicable` / `not-applicable` / `unknown`), `reason`, and `tasks`. |
| `notes` | Project-specific facts: root, entry maps, generated artifacts, submodules, bilingual pair, license caveats. |

`features` keys: `keys` (any `keydef`/`keyref`), `conref` (`conref` or `conkeyref`), `ditaval` (a `.ditaval` file),
`bookmap` (a map whose root element is `<bookmap>`), `terminologyConfig` (a terminology rule file or a `dita-check.json`
that names one), `bilingualPairs` (two language versions of the same content), `catalog` (a catalog XML file),
`ditaOtPlugins` (`true` when build files show a DITA-OT build, `null` when not checked).

## Task names

| Package | Tasks |
| --- | --- |
| `dita-project` | `project` — library only (no `bin`); covered through the tools below |
| `dita-check` | `check` |
| `dita-text` | `text` |
| `dita-search` | `query`, `chunks` |
| `dita-mcp` | `project_diagnostics`, `map_outline`, `key_lookup` (and `references` where used) |
| `dita-fix` | `links`, `rename` — writes only on a copy under `work/` |
| `dita-refactor` | `plan` — library only (no `bin`); covered through `dita-fix` previews and `dita-mcp` |
| `dita-corpus` | `pairs` — only where a bilingual pair exists |

A `not-applicable` target has `tasks: []` and names the missing feature in `reason`. No project ships a terminology
rule file or a `dita-check.json`, so the terminology sub-check is not applicable as a project feature; a reviewer may
still supply a rule file under the suite directory to exercise it.

## How the phase 1 values were measured

On 2026-12-26, against the local clones in `<suite>/projects/` (the current local suite keeps checkouts in `projects/`
rather than `repositories/`):

- `git rev-parse HEAD`, `git rev-parse --abbrev-ref HEAD`, `git status --porcelain`, `git submodule status`.
- Recursive file walk excluding `.git`; DITA source files counted as `.dita`, `.ditamap`, `.bookmap`, and `.xml` whose
  first element is a DITA topic or map type. Files under generated directories are counted separately.
- Feature counts are regular-expression occurrences in DITA source files (`<keydef`, `keyref=`, `conref=`,
  `conkeyref=`, `<ditavalref` or `.ditaval` in maps). They show presence and rough size, not correctness.
- UTF-8 validity was checked by decoding DITA source files strictly; path lengths, symlinks and non-ASCII names were
  checked over all files.

Each project's full inventory is written to the suite directory as
`results/<id>/2026-12-26/inventory.json` (raw facts stay outside this repository).

## Updating

1. Change the checkout to a new commit, rerun the inventory, update `commit`, `size`, `features` and `notes` in
   `projects.json`, and refresh `docs/testing/external-projects.md`.
2. Update `batch` when the maintainer changes the selection.
3. Keep `projects.json` free of local absolute paths, secrets and third-party file contents.
