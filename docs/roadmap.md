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

CI runs `npm run verify` on Linux, macOS and Windows with Node 20 and 22, and a `pack` job packs the workspace
packages together and installs those tarballs in each `check:pack`, so a pin to an unreleased version does not fail
it. Each release workflow still runs `check:pack` from the registry's dependencies. There is no dependency cycle.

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
| N6 | Stale documentation | The root README says "the four tools depend on `dita-project`" and its diagram omits that `dita-refactor` does. The status sections of the two plans and the runbook's note on `laelaps` QA predate the releases. | They describe what is released. |

N4, the search findings of the acceptance runs, is closed. The known phrase that ranks 11th is a term used across
topics: the topic titled with it comes first, and the wanted topic has it only in a long reused note, which element
weighting and length normalisation put below shorter blocks. No tried change to either brought it to the top, and the
one that raised it (no length normalisation) cost recall at 5 (0.92 to 0.83). The words of a bare query matching apart
from each other is documented behaviour (`c931225`; quoting requires them together): no wanted topic of the real-project
phrases leaves the top 5 because of such matches. Chunks that were too long were fixed for tables and lists; what is
still over the limit is long paragraphs, which are not cut by design.

N5, the corpus findings of the first acceptance, is closed: numbers written as words (`16a55a2`); a position run is
listed `run-differs` when the ids do not match one for one, so sides filtered differently cannot pair two different
ids; and a similarity warning belongs in the downstream check (`laelaps` QA or the runbook's `verify_pairs.py`), not
in `dita-corpus`, which takes no model and already documents that pairings by position are checked there.

A change to ranking is judged against the real-project baseline in [search-plan](search-plan.md), step 9:
recall at 5 of 0.92 and mean reciprocal rank of 0.795.

## Next

| # | Item | Why | Done when |
| --- | --- | --- | --- |
| X3 | `dita-mcp` root boundary | With `--root`, or a `root` in `dita-check.json`, no call can leave it. With neither there is no boundary: the folder the server starts in does not limit anything, so a call can name a map anywhere the user can read, and with `--allow-write` it can change that project too. The README mentions the reading only. | The intended boundary is decided and documented. Options: keep it and say so for writes; require a root for `--allow-write` only; enforce a startup folder or require `--root` for everything. The last two can stop absolute paths outside a workspace from working, which is supported today. |
| X4 | Leverage on a real TM | The `laelaps` reader takes the feed; `tmtool leverage` and `quote` have not been run on a real TM with it. | One real run, with its result recorded. |
| X5 | Performance of search and corpus | `npm run perf` covers `dita-check`, `dita-text` and `dita-fix links` only. | It also reports index build, query and pairing times. No tighter time limit in CI. |
| X6 | Troubleshooting | Root detection, DITAVAL, unresolved keys, legacy encodings, incomplete scans and stale indexes are explained in separate READMEs. | A reader with one of these messages finds the next step. Add to the READMEs; no new document unless they cannot hold it. |

X2 is closed: `writePlan` replaces each file through a temporary sibling and a rename, with a test, so a failed or
killed write leaves no file cut; a failure puts the earlier files back. Across files it is not all or nothing, and the
READMEs now state both guarantees apart.

Files that are not UTF-8 are skipped with a warning, never transcoded. Reading them is added only if a real
project needs it.

## Later, each needs a definition or a demand first

- **One-language term check on the feed.** Decide first: source only or target-aware, how preferred and forbidden
  terms are written, case and inflection, repeats, attribution of reused text, warning or error.
- **Review viewer or in-app help.** The largest item. Start from `renderSiteXml` and the `browser-app` example of
  `@dita-viewer/core`, as its own product; no second renderer here.
- **Embeddings and hybrid retrieval.** In `laelaps` or a local model stack, over `dita-search chunks`, and only if
  ranking on the real-project baseline shows that keyword search is not enough.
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
integration tests for repair, rename, DITAVAL, keys under a DITAVAL, non-UTF-8 files, corpus
and search; a version and build record in the saved search index, which does not detect source changes; a
real-project search baseline (`scripts/search-accept.cjs`); the MCP write protocol (opt-in,
digest, lock); one project per server process; a deterministic fixture generator (`scripts/perf/generate.cjs`).
