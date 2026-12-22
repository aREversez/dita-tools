# Roadmap

Written 2026-12-22 against `dev` at `c258ced` (`npm run verify` green on Linux). It merges the open items of the
earlier tool roadmap with a review plan, keeping only what the code, the tests or a real run supports.

Update this file in the commit that changes an item's state. The design of a single tool stays in its own plan
([search](search-plan.md), [bilingual corpus](bilingual-corpus-plan.md)).

## Where the project is

| Package | Released | State |
| --- | --- | --- |
| `dita-project` | 0.2.0 | Shared project loading |
| `dita-refactor` | 0.3.0 | Shared repair and rename |
| `dita-text` | 0.4.0 | Text feed and search blocks |
| `dita-check` | 0.8.0 | CI check |
| `dita-fix` | 0.4.0 | Repair and rename command |
| `dita-mcp` | 0.4.0 | Agent interface |
| `dita-search` | 0.1.0 | Keyword search and chunks; tried on a real project, findings open |
| `dita-corpus` | 0.1.0 | Bilingual pairs; on a real project, all 223 pairs made by position were right |

CI runs `npm run verify` on Linux, macOS and Windows with Node 20 and 22. Each release workflow runs `check:pack`,
which installs the packed package from the registry's dependencies. There is no dependency cycle.

## Principles

- One place reads DITA (`dita-text`) and one place changes a project (`dita-refactor`). The command line and MCP
  use the same code.
- Reading is separate from writing. Writing is opt-in and stays inside the root.
- Public exports, command options, output formats and MCP schemas change only with a changelog entry.
- A synthetic result is never reported as a real-project result.
- No item is built before it is reproduced or its need is shown.

## Now: trust what is released

| # | Item | Why | Done when |
| --- | --- | --- | --- |
| N1 | Integration test for keys under a DITAVAL | `scripts/integration.test.cjs` has no key definition or key reference. The excluded-key defect was fixed with a test in `dita-text` only. | One project with included and excluded definitions and two maps gives the same key text in `dita-text`, `dita-search`, `dita-corpus` and the `dita-mcp` `search` tool, and `reuse` names the right definition. |
| N2 | Validity of a saved index | Two separate things. Compatibility: `fromJSON` refuses another `INDEX_VERSION`, but the file records nothing about what built it, and the version did not change when the blocks gained `keys` (before the first release). Freshness: `query --index` does not compare the file with the sources. | The index records its version and build metadata (package and core versions, time), an incompatible index is refused, a change to what is extracted raises the version, and the README says that source changes are not detected. Detecting them is not part of this item. |
| N3 | Finish search acceptance | The rank of the wanted topic for about 20 known phrases, index time and size, and chunk sizes are not recorded ([runbook](acceptance-runbook.md), step 6). | The numbers are written down, with recall at 5 and mean reciprocal rank as the baseline for later ranking changes. |
| N4 | Search findings of the first acceptance | Ranking; matches of segmented AND queries; chunks that are too long. | Each is reproduced on a fixture, then fixed or closed with the reason. |
| N5 | Corpus findings of the first acceptance | Numbers written as words; asymmetry between filtered sides in id pairs; a similarity warning (whether it belongs here or in a downstream check is to be settled first). | Each is reproduced on a fixture, then fixed or closed with the reason. |
| N6 | Stale documentation | The root README says "the four tools depend on `dita-project`" and its diagram omits that `dita-refactor` does. The status sections of the two plans and the runbook's note on `laelaps` QA predate the releases. | They describe what is released. |

N3 comes before N4 where ranking is concerned: a change to ranking needs a baseline to be judged against.

## Next

| # | Item | Why | Done when |
| --- | --- | --- | --- |
| X1 | `check:pack` before a tag | CI does not run it, so a missed export is found at release time (it happened to `dita-refactor`). | CI packs the workspace packages together and installs those tarballs, so unreleased pins do not fail it. |
| X2 | Writes that survive an interruption | A failed write is rolled back, but each file is overwritten in place: a killed process can leave a cut file, or some files changed and others not. The root README says "whole or not at all". | Two guarantees, stated apart. Per file: replaced atomically (temporary file, then rename), with a test, so no file is left cut. Across files: not all-or-nothing; a killed process can leave part of the plan applied unless a recovery mechanism is built, which this item does not include. The README claims no more. |
| X3 | `dita-mcp` root boundary | With `--root`, or a `root` in `dita-check.json`, no call can leave it. With neither there is no boundary: the folder the server starts in does not limit anything, so a call can name a map anywhere the user can read, and with `--allow-write` it can change that project too. The README mentions the reading only. | The intended boundary is decided and documented. Options: keep it and say so for writes; require a root for `--allow-write` only; enforce a startup folder or require `--root` for everything. The last two can stop absolute paths outside a workspace from working, which is supported today. |
| X4 | Leverage on a real TM | The `laelaps` reader takes the feed; `tmtool leverage` and `quote` have not been run on a real TM with it. | One real run, with its result recorded. |
| X5 | Performance of search and corpus | `npm run perf` covers `dita-check`, `dita-text` and `dita-fix links` only. | It also reports index build, query and pairing times. No tighter time limit in CI. |
| X6 | Troubleshooting | Root detection, DITAVAL, unresolved keys, legacy encodings, incomplete scans and stale indexes are explained in separate READMEs. | A reader with one of these messages finds the next step. Add to the READMEs; no new document unless they cannot hold it. |

Files that are not UTF-8 are skipped with a warning, never transcoded. Reading them is added only if a real
project needs it.

## Later, each needs a definition or a demand first

- **One-language term check on the feed.** Decide first: source only or target-aware, how preferred and forbidden
  terms are written, case and inflection, repeats, attribution of reused text, warning or error.
- **Review viewer or in-app help.** The largest item. Start from `renderSiteXml` and the `browser-app` example of
  `@dita-viewer/core`, as its own product; no second renderer here.
- **Embeddings and hybrid retrieval.** In `laelaps` or a local model stack, over `dita-search chunks`, and only if
  N3 shows that keyword search is not enough.
- **A persistent index.** Only if a real project takes over 10 s to build or over 1 GB.
- **A breadcrumb in search hits.**

## Outside this repository

- VS Code DITA Viewer: the preview appears to build keys without the DITAVAL chosen in its Filter panel (read in
  the code, not tested).

## Not planned

New packages or merged packages without a concrete need, a database, a model dependency in these packages, a DITA
CMS, a rendering engine, and timing assertions in ordinary CI.

## Already in place, so not on the list

Package archive checks and the release order (each `RELEASING.md`); tag and changelog checks; command line and MCP
integration tests for repair, rename, DITAVAL, non-UTF-8 files, corpus and search; the MCP write protocol (opt-in,
digest, lock); one project per server process; a deterministic fixture generator (`scripts/perf/generate.cjs`).
