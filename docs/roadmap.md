# Roadmap

Written 2026-12-22 against `dev` at `c258ced` (`npm run verify` green on Linux). It merges the open items of the
earlier tool roadmap with a review plan, keeping only what the code, the tests or a real run supports.

Update this file in the commit that changes an item's state. The design of a single tool stays in its own plan
([search](search-plan.md), [bilingual corpus](bilingual-corpus-plan.md), [terminology check](terminology-plan.md)).

## Where the project is

| Package | Released | State |
| --- | --- | --- |
| `dita-project` | 0.2.0 | Shared project loading |
| `dita-refactor` | 0.5.0 | Shared repair and rename |
| `dita-text` | 0.6.0 | Text feed and search blocks |
| `dita-check` | 0.10.0 | CI check |
| `dita-fix` | 0.6.0 | Repair and rename command |
| `dita-mcp` | 0.8.0 | Agent interface |
| `dita-search` | 0.3.0 | Keyword search and chunks; tried on a real project, findings closed, baseline recorded |
| `dita-corpus` | 0.2.1 | Bilingual pairs; on a real project, all 223 pairs made by position were right |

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

**Open:**

- **`dita-mcp` does not warn when a rename moves a path that `dita-check.json` names.** Reproduced at `b78d04b`:
  `rename_preview` of a map listed in `maps` returns no warning, where `dita-fix rename` names the key to edit. Both
  should say the same, from one function in `dita-refactor`.
- **The baseline warning is not released.** `rename` and the `dita-mcp` rename tools now say when baseline entries are
  left behind (`6e208f9`, `b78d04b`). Release `dita-refactor` first, then move its pin in `dita-fix` and `dita-mcp`:
  0.4.1 has no `baselineWarnings`.

N6, stale documentation, is closed: the root README, the status of the two plans and the
runbook's note on `laelaps` describe what is released.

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

- **One-language term check**, in `dita-check`: built on `dev`, not released (see the status in
  [terminology-plan](terminology-plan.md)). Step 0 ran a draft 27-rule list over the DITA-OT documentation; it found
  no default list should ship, and that code-like inline elements and URLs must be skipped. With `option` omitted
  too, the built check on that project reported 104 findings, all prose in a spot check. A 32-rule Chinese draft on
  the zh-CN manual in `vs-code-dita-viewer` gave 45
  findings (48 matches): 7 worth reviewing for consistency and 41 house-style or word-sense mismatches, with no
  matcher change needed; `allow` shielded the wake word `你好小星`. `dita-fix rename` warns when it moves a `terms`
  path in `dita-check.json`. Release `dita-text` first, then `dita-check`, `dita-search`, `dita-fix` and `dita-mcp`
  with the `terms` key accepted in their readers.

X4 is closed: `tmtool leverage` and `quote` ran through the `laelaps` reader on a TM with real project source text and an
AI-translated target subset (a constructed TM, not a human production one); the acceptance side holds the result.

X5 is closed: `npm run perf` also times `dita-search` (index, query) and `dita-corpus`, outside ordinary CI.

X6 is closed: the READMEs of the six tools have a Troubleshooting table, and `scripts/troubleshooting.test.cjs` fails when
a quoted message is no longer in the code.

X3 is closed, released in `dita-mcp` 0.7.0: `dita-mcp --allow-write` needs `--root` or a `root` in `dita-check.json`, so no call
can write outside it. Read-only use still needs neither.

X2 is closed: `writePlan` replaces each file through a temporary sibling and a rename, with a test, so a failed or
killed write leaves no file cut; a failure puts the earlier files back. Across files it is not all or nothing, and the
READMEs now state both guarantees apart.

Files that are not UTF-8 are skipped with a warning, never transcoded. Reading them is added only if a real
project needs it.

## Later, each needs a definition or a demand first

- **Rewriting the baseline on a rename.** An option of `dita-fix rename`, off by default. It needs a real project
  where editing the entries by hand is a burden, and a check of finding messages that hold paths.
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
