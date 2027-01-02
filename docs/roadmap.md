# Roadmap

Written 2026-12-22 against `dev` at `c258ced` (`npm run verify` green on Linux). Last checked 2027-01-02 against
`dev` at `2d38e36`. It merges the open items of the earlier tool roadmap with a review plan, keeping only what the
code, the tests or a real run supports.

Update this file in the commit that changes an item's state. **Now**, **Next** and **Later** hold open work only; what is
finished moves to [History](#history-closed-items). The design of a single tool stays in its own plan
([search](plans/search-plan.md), [bilingual corpus](plans/bilingual-corpus-plan.md), [terminology check](plans/terminology-plan.md)).
The cross-repository review of 2026-12-31 is a dated snapshot in
[plans/architecture-review-2026-12-31.md](plans/architecture-review-2026-12-31.md); it records the safety items of that
review (extension encoding guard, submodule protection, the core 1.9 loop rule) and is not a statement of current behaviour.
Release and evidence status of tracked features is recorded in `docs/status.json`; `npm run docs:check` holds the
version table, the prose here and that data to the packages and their CHANGELOGs.

## Where the project is

| Package | Released | State |
| --- | --- | --- |
| `dita-project` | 0.8.0 | Shared project loading |
| `dita-refactor` | 0.8.5 | Shared repair and rename |
| `dita-text` | 0.11.0 | Text feed and search blocks |
| `dita-check` | 0.21.0 | CI check; publication titles and a `summary` in the `--json` report; `dita-check/terminology` library entry; profiling preferences check and config key |
| `dita-fix` | 0.9.0 | Repair and rename command |
| `dita-mcp` | 0.19.0 | Agent interface; per-call `dita-check.json` discovery and `config`/`filters` in `search`; `project_diagnostics` and publication titles checked on real projects (limits in [results](testing/external-test-results.md)) |
| `dita-search` | 0.7.0 | Keyword search and chunks; tried on a real project, findings closed, baseline recorded |
| `dita-corpus` | 0.5.1 | Bilingual pairs; run on `demo-project` and `userguide` (2026-12-28), two findings fixed; the full translation QA chain ran on a real zh/en pair (2027-01-01). See [results](testing/external-test-results.md) |

The shared check rules of `dita-check` and `dita-mcp` live in `@dita-viewer/core` 1.13.0, wired through
`dita-project` 0.8.0, released on 2027-01-02 with the other packages; every package that depends on `dita-project`
pins 0.8.0 and every package that uses core pins 1.13.0.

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
- A change to search ranking is judged against the real-project baseline in [search-plan](plans/search-plan.md), step 9:
  recall at 5 of 0.92 and mean reciprocal rank of 0.795.

## Now

No feature is being built, and nothing is waiting for a release: what the 2027-01-02 release of `@dita-viewer/core`
1.13.0 and the packages contains is recorded under [History](#history-closed-items). The `dita-project` packaging
note (one root entry, no subpaths) is left as it is. The maintainer read the
[maintainer handbook](maintainer/README.md) on 2026-12-28 and found that it works.

## Next

Nothing is scheduled.

## Later, each needs a definition or a demand first

- **Leaving UI elements out of the term check** (`uicontrol`, `wintitle`). Waits for a project with a word that is wrong
  in prose and required in labels.
- **Rewriting the baseline on a rename.** An option of `dita-fix rename`, off by default. It needs a real project
  where editing the entries by hand is a burden, and a check of finding messages that hold paths.
- **Review viewer or in-app help.** The largest item. Start from `renderSiteXml` and the `browser-app` example of
  `@dita-viewer/core`, as its own product; no second renderer here.
- **Embeddings and hybrid retrieval.** In `laelaps` or a local model stack, over `dita-search chunks`, and only if
  ranking on the real-project baseline shows that keyword search is not enough. Collect real failure cases first
  (synonyms, word forms, long blocks, Chinese single-character noise, telling publications apart) before changing BM25.
- **A persistent index.** Only if a real project takes over 10 s to build or over 1 GB. The userguide took 20 to
  25 s to build (48.7 MB index, about 7 s per command-line query) on a Linux cloud machine on 2026-12-26, and 22 s
  (48.8 MB, 56,931 blocks) on the maintainer's Windows machine on 2027-01-01. The over-10 s condition is met on both,
  so what remains is a definition (a store behind the `SearchIndex` interface), not a measurement.
- **Reading files that are not UTF-8.** Today they are skipped with a warning, never transcoded. Added only if a real
  project needs it.

## Not planned

New packages or merged packages without a concrete need, a database, a model dependency in these packages, a DITA
CMS, a rendering engine, and timing assertions in ordinary CI.

## Already in place, so not on the list

Package archive checks and the release order (each `RELEASING.md`); tag and changelog checks; command line and MCP
integration tests for repair, rename, DITAVAL, keys under a DITAVAL, non-UTF-8 files, corpus
and search; a version and build record in the saved search index, which does not detect source changes; a
real-project search baseline (`scripts/search-accept.cjs`); the MCP write protocol (opt-in,
digest, lock); one project per server process; a deterministic fixture generator (`scripts/perf/generate.cjs`).

## History: closed items

The labels (N4 to N6, X2 to X6) are the ones commit messages and earlier notes use. Nothing here is open.

The 2027-01-02 release pins `@dita-viewer/core` 1.13.0 in all seven packages that use it, wired through
`dita-project` 0.8.0: `dita-check` and `dita-mcp` run core's `runCheckSet`, `dita-project` delegates the build preset,
DITAVAL parsing and exact-case reading to core and drops `checkCrawl`/`CrawlCheckOptions`, and all five config
readers accept the optional `profiling` key (`dita-check` 0.21.0 checks profiling preferences against it). The
`rule-parity` fixture ships with core as the single source both repositories test against; a cross-repository parity
job (`.github/workflows/parity.yml`, dev pushes, PRs to dev and weekly) diffs the editor's production runner and
`dita-check` over that fixture with one core build (9/9 cases identical locally on 2027-01-02). `dita-project` 0.8.0,
`dita-refactor` 0.8.5, `dita-text` 0.11.0, `dita-check` 0.21.0, `dita-fix` 0.9.0, `dita-search` 0.7.0,
`dita-corpus` 0.5.1 and `dita-mcp` 0.19.0 are released together.

The 2027-01-01 release of `@dita-viewer/core` 1.12.0 closes the four glossary and range items that were in Later:
an empty `<term keyref>` or `<abbreviated-form keyref>` takes its text from the glossary entry its key names
(following a `conref`/`conkeyref` chain in the entry), `keyref="key/elementid"` resolves through its key (and a
keyref element absent from the key's topic is `invalid-id-reference`, also without a topic id in the key's `href`),
a glossary entry is titled by its `glossterm` (`topicTitle`, crawl titles and the outline), and a `conkeyref` range
is pulled whole with a loop through any member of a range reported as `conref-cycle`. Wired through `dita-project`
0.7.1; `dita-text` 0.10.0, `dita-check` 0.20.0, `dita-search` 0.6.0, `dita-mcp` 0.18.0 and `dita-corpus` 0.5.0 carry
the new output, the other packages the new pins. Smoke-run on the real projects before tagging (2027-01-01): the
userguide's 138 glossary `noText` refs (98 with `editor-sa.ditaval`) and the built docs' 8 `key/elementid` refs read
their text with unchanged block counts, glossentry findings carry their `glossterm` as `topicTitle`, and the check
counts of all three batch-1 projects match the 2026-12-26 baseline
([results](testing/external-test-results.md#core-1120-pre-release-smoke-run-2027-01-01)). The range loop has no
real-project case; core's synthetic fixtures cover it.

The translation QA chain ran on a real zh/en pair on 2027-01-01, closing the exit test of phase 3 in the
[architecture review](plans/architecture-review-2026-12-31.md): the Installing chapter of the DITA-OT docs translated
into Chinese (11 topics, 282 blocks per side), terms checked per language against a structural baseline (46 en
warnings from the source's own `plug-in`/`plugin` inconsistency, 1 planted zh error), `dita-corpus
--report --fail-on-unmatched` (282 pairs, 0 unmatched, 0 flags; an extra-paragraph probe exits 3 with `run-differs`),
and `laelaps biconvert --qa` (339 units; the 4 MEDIUM units reviewed as correct translations). No tool defect. The zh
side is a fresh translation, not an independently maintained version; the limits are recorded in
[results](testing/external-test-results.md#translation-qa-chain-on-a-real-zhen-pair-2027-01-01).

Editor integration (phase 4 of the [architecture review](plans/architecture-review-2026-12-31.md)) is on the VS Code
extension's `dev` branch, unreleased, and its exit test passed in a real VS Code 1.151.1 window on 2027-01-02:
**Run dita-check** ran `dita-check` 0.20.0 on the real `project-en` copy (config `guide.ditamap` + `terms.en.json`)
and its 81 findings (21 errors, 60 warnings) in 7 files landed in the Problems panel at the same lines as
`dita-check --json`, labelled `dita-check 0.20.0, 11:21 AM`; VS Code listed the extension's `dita-mcp` 0.18.0 server,
started it read-only (`Discovered 11 tools`, no `--allow-write`), and exposed its 11 `mcp_dita-mcp_*` tools. Check
for Completeness applies the DITAVAL `dita-check.json` gives a map. The editor reads only `maps` and `root` from the
config file, so its own Check for Completeness still takes its check switches from the VS Code settings. Limits are
recorded in
[results](testing/external-test-results.md#editor-integration-phase-4-exit-test-in-a-real-vs-code-window-2027-01-02).

The 2026-12-31 release of `@dita-viewer/core` 1.11.0 moves the `conkeyref` element address, `@longdescref` target,
non-UTF-8 file warning and content reference loop rules into core, wired in `dita-project` 0.7.0, so the editor's
Validate and `dita-check` 0.19.0 report the same findings for the same checks and DITAVAL; a shared `rule-parity`
fixture is tested in both repositories. `dita-mcp` 0.17.0 takes the same rules, and the other packages carry the new
pins.

The 2026-12-31 release pins `@dita-viewer/core` 1.9.0 in all seven packages: content reference loops are now core's
rule, wired in `dita-project` 0.6.0 through `CheckEnv.conrefCycles` with its local copy and the two false-positive
filters removed, and `dita-refactor` 0.8.1 passes core the submodule folders it finds instead of keeping its own
submodule rule; a link to a topic a DITAVAL removed from the maps now says so in its `unreferenced-link` message, and
`dita-check` 0.17.0 keeps baselines that recorded the earlier wording. The same release carries what was fixed on
`dev` before it: `dita-mcp` 0.15.0 reads the config of the project a call names when it was started without one, finds
the config of a single subproject when a call names an aggregation root without a map, and lists files named only from
CSS, `.opt` or HTML apart in `unreferenced`'s `referencedOutsideDita`; `dita-check` has a `terminology` library entry
and a `summary` in its `--json` report.

Later the same day `@dita-viewer/core` 1.10.0 moves the packages to `dita-project` 0.6.1, `dita-check` 0.18.0,
`dita-mcp` 0.16.0 and the other new pins: a link to a topic that only a DITAVAL-excluded `reltable` row names is an
`unreferenced-link` whose message says no map references it, and `dita-check` 0.18.0 keeps baselines that recorded
either wording.

`conref` loops are reported in `dita-project` 0.5.0, `dita-check` 0.16.0 and `dita-mcp` 0.14.0: `dita-check` and
`dita-mcp` give a `conref-cycle` error at each reference that closes a loop (the case `dita-text` warns as `(cycle)`),
leaving out references inside content a DITAVAL excludes, and judge the loop per publication. Tested on synthetic
fixtures and on copies of the three batch-1 projects with one planted loop each on 2026-12-27 (2 of 2 findings at the
planted lines, exit 1; [results](testing/external-test-results.md), `CHECK-CONREF-LOOP-1`).

Real-project acceptance of what `dita-mcp` 0.11.0 added is closed (read-only round 1, 2026-12-27):
`project_diagnostics` and `topicTitle` were run on userguide (`fbb948f`), DITA-OT docs (`d3d6f54`, also on a built
work copy) and techcomm with its submodule (`e4dca2a`); records and limits are in
[external-test-results.md](testing/external-test-results.md). The evidence checks done then — recomputing table
figures from raw records, an independent re-check on another platform, and an independent file walk reproducing the
`project_diagnostics` inventory counts — were one-time work under the earlier process; the simplified process no
longer requires them ([plan](plans/external-acceptance-plan.md) sections 2 and 6). Seeded defects: 24 of 33 caught;
the 9 misses were `conref` loops, now reported as `conref-cycle` (previous paragraph). Write tasks (`dita-fix`
`links` and `rename`, and the MCP preview and apply tools) were run on clones of the same three projects on
2026-12-27 with the released packages; no write changed a file or line outside the expected ones, and the refusal
cases held ([results](testing/external-test-results.md#round-2--write-tasks-batch-1-2026-12-27)). A baseline exists for the other tools, from a smoke run on 2026-12-26 (`5a44da7`, core 1.8.0;
the fixes it led to were rechecked at `e5e7976`) over userguide (`fbb948f`), DITA-OT docs (`d3d6f54`),
dita-test-cases (`b4ec0f4`) and techcomm with its submodule (`e4dca2a`). It is a smoke-run baseline with sampled
findings, not recorded in the results document. Not covered by the baseline: `links_apply`, comparison with Oxygen or
published output, non-UTF-8 files, Windows.

`dita-corpus` pairs were run on `demo-project` and `userguide` on 2026-12-28 and the two findings were fixed; the
fixes and the `copy` field of `dita-text` are in the packages of the 2026-12-28 release (table above). See the corpus
section of [results](testing/external-test-results.md).

The 2026-12-26 real-project capacity test findings are closed: `dita-text` now emits glossary terms and definitions
(`glossterm`, `glossdef`), parameter-list terms and descriptions (`pt`, `pd`) and the parts of hazard statements
(`typeofhazard`, `consequence`, `howtoavoid`) as blocks; a glossary entry's term is its title in search; `dita-fix
links` lists a reference into a git submodule declared in `.gitmodules` (looked for in every folder above the
missing file, including above the run root) instead of repairing it by name. Covered by
unit and CLI tests and checked on the userguide, DITA-OT docs and techcomm projects; the changes are released in the
packages of the 2026-12-27 release (table above).

N6, stale documentation, is closed: the root README, the status sections of the plans and the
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

- **One-language term check**, in `dita-check`: released in 0.10.0 and tried on a real project (see the status in
  [terminology-plan](plans/terminology-plan.md)). Step 0 ran a draft 27-rule list over the DITA-OT documentation; it found
  no default list should ship, and that code-like inline elements and URLs must be skipped. With `option` omitted
  too, the built check on that project reported 104 findings, all prose in a spot check. A 32-rule Chinese draft on
  the zh-CN manual in `vs-code-dita-viewer` gave 45
  findings (48 matches): 7 worth reviewing for consistency and 41 house-style or word-sense mismatches, with no
  matcher change needed; `allow` shielded the wake word `你好小星`. `dita-fix rename` warns when it moves a `terms`
  path in `dita-check.json`.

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
