# DITA tooling architecture review

> Dated snapshot (2026-12-31): design history, not current facts. Verify its claims against the code before acting on
> them.

Dec 31, 2026 — revised after a local Windows run (real VS Code window, both repositories on `dev`).

The two repositories share one engine, `@dita-viewer/core`, but not all the rules built on it. Some check and
repair-safety rules exist only in `dita-tools`, so the VS Code extension and the command line give different answers on
the same project. Closing that gap comes before any new feature.

The cloud draft could not run VS Code. The local run confirmed every rule difference it listed, reproduced the GBK
save risk in a real VS Code window in both the fix and rename flows, and confirmed the conref-loop collision with the
next core release. The GBK risk is no longer an inference: it is a confirmed data-corruption defect and is now the
first priority. After Playwright Chromium was installed, the visual suite also passed (69 tests). The CLI tools were
run on the real projects in `dita-external-suite/projects`, and the translation chain ran end-to-end on the real
German/English `clever-tank` pair (including the laelaps step). No real Chinese/English DITA pair exists on this
machine, so the Chinese side of the translation recipe is still verified on a synthetic pair only.

## What the local run changed from the cloud draft

| Draft claim | Local result (Windows, VS Code 1.151.1) |
| --- | --- |
| GBK save risk "comes from reading the code and is not tested" | **Confirmed in a real VS Code window, both flows.** The fix command rewrote a closed GBK file and replaced every GBK Chinese byte with U+FFFD written as UTF-8; the rename flow's computed edits and save did the same. Bytes checked before/after. |
| Submodule target is pre-ticked in the extension | Confirmed through the extension's own fix scan: proposal `unique`, preselect the same-named file outside the submodule. `dita-fix links` refuses it by name. |
| conkeyref / longdescref / GBK / conref-loop rule differences | All five confirmed on a Windows fixture through the extension's core calls and the built `dita-check` / `dita-fix` CLIs. |
| One loop produces three errors with core dev swapped in | Confirmed: 2 `conref-cycle` + 1 `recursive-reference`. All 8 package test suites (1,380 passing, 37 pending) and all 97 root script tests still pass with the swapped core. |
| Core dev fixes two false positives that `dita-project` filters today | Confirmed: core dev reports neither `invalid-conref-form` (conkeyref + conrefend) nor `link-key-without-target` (key with `href`); `dita-check` on pinned core 1.8.0 reports neither. |
| Rename updates scan only `.dita` / `.ditamap` | Confirmed in a real VS Code window: `.bookmap` and `.xml` references are not updated by rename. The fix scan covers `.xml` but also misses `.bookmap`. |
| Tests passed on Linux; VS Code, e2e, visual not run | Windows: `dita-tools` verify passed (1,477 passing + 37 pending; Linux draft had 1,499 + 15 — same 1,514 total, 22 tests skip on Windows); extension unit 2,274 passing; core 1,526 passing + 17 pending; real VS Code e2e 56 passing in 53 s; visual suite 69 passing in 1 m. |
| Translation QA chain is a written recipe, no real trial | Recipe commands verified end-to-end on a **synthetic** en/zh pair and on the **real** German/English `clever-tank` pair: `dita-corpus` 280 pairs, `laelaps biconvert` exported 329 units to TMX and CSV. Still no real zh/en pair. |
| Tools were only run on synthetic fixtures | `dita-check` ran on the real Oxygen userguide (2,633 files, 0 errors, 97 `duplicate-key` warnings) and on `clever-tank-en` (222 findings: 2 `missing-resource` errors, 220 `duplicate-key` warnings); `dita-fix links` dry run proposed no repair (2 targets with `multiple` candidates). |

## Architecture and responsibilities

```
 VS-Code-DITA-Viewer                                   dita-tools
┌──────────────────────────────┐                    ┌──────────────────────────────┐
│ VS Code extension            │      no link       │ Commands                     │
│ Preview, Map Explorer, diff, │┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄│ dita-check, dita-fix,        │
│ export, Validate, fix links, │                    │ dita-text, dita-search,      │
│ rename updates (editor edits)│                    │ dita-corpus                  │
└──────────────┬───────────────┘                    └──────────────┬───────────────┘
               │ workspace copy (dev)                              │
               │                                    ┌──────────────┴───────────────┐
               │                                    │ dita-mcp (11 read, 2 writes) │
               │                                    └──────────────┬───────────────┘
               │                                    ┌──────────────┴───────────────┐
               │                                    │ Shared libraries             │
               │                                    │ dita-project (checks)        │
               │                                    │ dita-refactor (repair/rename)│
               │                                    │ dita-text, dita-search       │
               │                                    └──────────────┬───────────────┘
               │                                                   │ pinned 1.8.0 from npm
               └───────────────────────┬───────────────────────────┘
                                       ▼
             @dita-viewer/core (lives in VS-Code-DITA-Viewer; also used by obsidian-dita)
```

The extension and `dita-tools` never call each other or read each other's output. They meet only in core.

| Part | Should own | Today |
| --- | --- | --- |
| Core | DITA meaning: what is broken, what a key means, which reference edits are right | Mostly does. Some rules sit above it in `dita-tools`; core dev also adds rules that `dita-tools` already has |
| CLI | Unattended runs: config, baseline, reports, exit codes, writing files | Clear. Five commands, one job each |
| MCP | Bounded, paged answers for agents, and guarded writes | Clear. 13 tools (11 read, 2 opt-in writes). Does not report terminology findings (documented) |
| Extension | Interaction: preview, navigation, Problems panel, undoable edits | Clear for viewing. Runs its own check and repair flows |

Two boundaries are healthy and should stay. `dita-refactor` writes to disk, while the extension applies editor edits
so that undo works. Its three text walkers (feed extraction, book search, diff) serve different needs.

The extension imports from `@dita-viewer/core/internal`, which has no version guarantee. That is safe only while both
live in one workspace.

Version pins verified locally:

- All seven `dita-tools` packages that depend on core pin it **exactly `1.8.0`** (`dita-project`, `dita-refactor`,
  `dita-check`, `dita-fix`, `dita-text`, `dita-search`, `dita-mcp`). `dita-corpus` does not depend on core.
- `obsidian-dita` pins core **`0.5.0`**, far behind the extension's workspace copy. "Shared by obsidian-dita" is true,
  but that host is not on the same core as either repository here.

## Capabilities, overlaps and gaps

| Capability | Extension | dita-tools | State |
| --- | --- | --- | --- |
| Completeness check | Validate command | dita-check, MCP check | Implemented, rules differ (below) |
| Baseline, CI reports, orphans | None | dita-check | Implemented in CLI only |
| Terminology, one language | None | dita-check, plus a dita-check/terminology library | Implemented in CLI only |
| Repair broken links | Fix command and quick fix | dita-fix links, MCP | Implemented twice, safeguards differ |
| Rename or move files | On Explorer rename | dita-fix rename, MCP | Implemented twice, shared edit computation |
| Rename a key or element ID | None | None | Missing |
| Where used, unreferenced files | References, picker | MCP tools, dita-check orphans | Implemented |
| Search | Current page and whole book | dita-search, MCP search | Implemented, different purposes |
| Translation text and pairs | None | dita-text, dita-corpus | Implemented in CLI only |
| Rendering, diff, HTML export, DITA-OT | Yes | None | Extension only, by design |
| Running project tools from the editor | None | n/a | Missing |

## Rules that differ, measured

Fixture run on Windows through the core calls the extension makes (Validate with the extension's default
`enabledChecks`, and the fix scan `findBrokenRefs` + `proposeFixes`) and through the built `dita-tools` commands
(`dita-check` on pinned core 1.8.0, `dita-fix links`).

| Case in the fixture | Extension's calls | dita-tools |
| --- | --- | --- |
| Missing file inside a git submodule, same name elsewhere | Validate: `missing-reference` + `unreferenced-link`. Fix scan: `unique`, **preselects** `specification/terminology.dita` | `dita-check`: same two findings. `dita-fix links`: exit 1, "inside a git submodule declared in .gitmodules; not repaired by name", nothing written |
| `conkeyref` to an element that does not exist | Validate: no finding | `invalid-id-reference` error: `Referenced ID path "lib/gone" not found` |
| Missing `longdescref` file | Validate: no finding. Fix scan: lists `missing.txt` as `none` (not repairable) | `missing-resource` error: `Referenced resource not found: missing.txt` |
| Topic encoded as GBK | Validate: no encoding finding (pure GBK topic: 0 findings) | `non-utf8-file` warning, exit 0. `dita-fix links`: warns that it "is neither searched for references nor rewritten", bytes unchanged (`D6 D0 CE C4` kept) |
| `conref` loop | Validate (core dev): 1 `recursive-reference` error, `a/pa → b/pb → a/pa` | `dita-check`: 2 `conref-cycle` errors (one per reference closing the loop) |

The first row is the serious one. Accepting the default rewrites a reference to a file with different content.

### GBK save risk: confirmed in a real VS Code window

The draft flagged this as inferred from code. It was reproduced inside a real extension host (VS Code 1.151.1,
Windows, workspace `test-dita-file`, default settings: `files.encoding = "utf8"`, `files.autoGuessEncoding = false`).

Fixture: a topic whose XML declaration says `encoding="GBK"`, whose text contains `中文` (GBK bytes
`D6 D0 CE C4`), and which references a missing file that has one same-named candidate elsewhere.

- **Fix command** (real scan + `applyEdit` + save, through `fixBrokenRefsForTesting` on a **closed** file):
  proposal `unique`, preselected; result `{ updated: 1, files: 1 }`. After the command the file contains
  `ef bf bd` ×4 in place of each `D6 D0 CE C4`: every Chinese character became four U+FFFD replacement characters
  written as UTF-8, while the declaration still says `encoding="GBK"`. The reference was rewritten to the candidate.
  The user never opened the file; the command opened and saved it to apply the edit.
- **Rename flow** (`computeRenameEdits` on the same kind of GBK file): the returned `newText` already contains U+FFFD
  in place of the Chinese text and the rewritten `href`. Applying that edit to the opened document and saving (what
  VS Code does with the participant's `WorkspaceEdit`) wrote `ef bf bd` bytes: original GBK bytes gone.

Cause: both flows read files as UTF-8 with `readFile(..., 'utf8')` and compute offsets on the resulting text, with no
equivalent of `dita-tools`' `decodedWithoutLoss` guard (`packages/dita-project/src/encoding.ts`, used by
`dita-refactor` before any rewrite). The fix scan also includes the GBK file in its candidates and offers it for
repair. Validate does not report the encoding at all.

Per the draft's own rule — "if it reproduces, it moves ahead of everything else" — this is now the first priority.

### Rename and fix scan extensions, confirmed in VS Code

- **Rename** (`computeRenameEdits`): a `.dita` control file was updated; a `.bookmap` and an `.xml` file with the same
  reference were not. The participant scans `**/*.{dita,ditamap}` only.
- **Fix** (`fixBrokenRefs`): the `.dita` control and the `.xml` file were updated; the `.bookmap` was not. The fix
  scan is `**/*.{dita,ditamap,xml}`, so it covers `.xml` but still misses `.bookmap`.
- `dita-refactor` uses `REFERENCE_EXTENSIONS = {'.dita', '.ditamap', '.bookmap', '.xml'}`, so the CLI does not have
  this gap.

## Collision waiting in the next core release

Core dev now reports conref loops itself (`recursive-reference`, one per loop, first member by file and line). The
local run copied core dev's `package.json` and `dist` into a shadow `packages/node_modules/@dita-viewer/core` (no
rebuild of `dita-tools`) and ran the loop fixture:

- `dita-check` on one two-topic loop: **3 errors** — `conref-cycle` at `a.dita:3`, `recursive-reference` at
  `a.dita:3`, `conref-cycle` at `b.dita:3`. With pinned core 1.8.0 the same fixture gives 2 (`conref-cycle` ×2).
- All 8 package test suites still pass with the swapped core (1,380 passing, 37 pending, exit 0), and all 11 root
  script test files pass (97 tests, 0 fail). Nothing in the suite catches the duplicate findings.
- The two rules are not equal. Core does not follow `conkeyref`; the `dita-project` rule does, and judges each
  publication separately with its own key map. Core's rule reports the loop once; `dita-project` reports each
  reference that closes it.
- The same core dev build fixes the two false positives `dita-project` filters today: `invalid-conref-form` for
  `conkeyref` + `conrefend`, and `link-key-without-target` for a key whose definition has an `href`. `dita-check` on
  pinned core 1.8.0 reports neither (the filter removes both). Confirmed on a fixture with all checks enabled.

Before tagging core 1.9, decide which loop rule survives. Recommendation: move the fuller `dita-project` rule into
core under one category. Existing `conref-cycle` baseline entries need a migration note either way.

## Other overlaps and gaps

- **Two check configurations.** CI reads `dita-check.json`; the extension reads VS Code settings. Their default checks
  differ: the extension defaults to `batchValidate`, `checkNonDita`, `reportUnreferencedLinks`, `reportTableProblems`;
  `dita-check` adds `checkDuplicateTopicIds` and `reportDuplicateKeys`.
- **Copies inside `dita-tools`.** Five config readers (`dita-check`, `dita-mcp`, `dita-search`, `dita-fix`,
  `dita-text`) and several small crawl and scope files repeat. The contract test
  `scripts/config-contract.test.cjs` holds the config readers together, so leave them.
- **Smaller gap, sharpened.** Rename updates scan only `.dita` and `.ditamap`, so references in `.bookmap` and `.xml`
  files are missed (confirmed in VS Code). The fix scan covers `.xml` but not `.bookmap`; `dita-refactor` covers all
  four.
- **Already closed.** Preview keys now respect the selected DITAVAL, although the older project notes list this as
  open.

## End-to-end workflows

All four workflows can be assembled from existing tools. What is mostly missing is a documented path and the hand-off
back to the editor.

| Workflow | Chain that works today | Missing |
| --- | --- | --- |
| Project quality assurance | Fix in the editor, then dita-check with config and baseline in CI | Same answers in both places; CI findings in the Problems panel |
| Translation QA | dita-check with terms per language, then dita-corpus --report --fail-on-unmatched, then laelaps QA on the pairs | A real Chinese/English pair trial with these versions (the chain ran on a real German/English pair) |
| Batch refactoring | dita-check, then dita-fix dry run, review, --write, then dita-check again | Key and ID renames. No demand is recorded yet |
| Agent-assisted maintenance | dita-mcp: check, preview, apply with a digest, check again | Terminology in the agent's check; easy setup from VS Code |

One caution applies to agent writes. `dita-mcp` reads and writes files on disk, so it does not see unsaved editor
changes. Save before running an agent on an open project.

Translation QA trial 1 (synthetic en/zh pair, this machine, released packages):

- `dita-check` with `terms` per language: one terminology warning per side (`Use "click" instead of "click on"` in
  English, `Use "应用" instead of "应用程序"` in Chinese), exit 0.
- `dita-corpus`: 3 pairs (2 by id, 1 by position), 0 unmatched blocks, 1 pair flagged `numbers-differ` (4 GB vs
  8 GB). The pairs feed carries `"src":"en-US","tgt":"zh-CN"` in its format record.
- `laelaps biconvert pairs.jsonl -o corpus`: 3 units exported, wrote `corpus.tmx` and `corpus.csv`. The step ran with
  a temporary embedded Python 3.11.9 using the repository's `.venv` `site-packages`. The earlier note that the `.venv`
  points at a missing Python was wrong and is withdrawn (2027-01-01): the repository's `.venv` is a working Python
  3.12.10 environment.

Translation QA trial 2 (real `clever-tank` de-DE / `clever-tank-en` en-US pair in `dita-external-suite/projects`):

- `dita-corpus`: 280 pairs, all paired by position, 0 flagged, 380 unmatched blocks — 190 on each side in two files
  (`r_membr-mx-010-bx.xml`, `r_membr-ux-05.xml`) whose block structure differs between the two languages.
- `laelaps biconvert pairs.jsonl -o real-corpus --to tmx --to csv`: 329 units exported (sentences split from the
  paired blocks), wrote `real-corpus.tmx` and `real-corpus.csv`, exit 0.
- No real Chinese/English DITA pair was found on this machine (`obsidian-dita/test-dita-file` is Chinese-only).

Real-project runs (`dita-tools` CLI, released packages):

- Oxygen userguide (`userguide/DITA/UserManual.ditamap`): `dita-check` crawled 2,633 files in about 7 minutes,
  0 errors, 97 `duplicate-key` warnings, exit 0. No config or baseline was used.
- `clever-tank-en` (`clevertank.ditamap`): `dita-check` in 4.1 s, 222 findings — 2 `missing-resource` errors (two
  missing graphics) and 220 `duplicate-key` warnings, exit 1. `dita-fix links` dry run in 3.1 s: 2 broken targets,
  both `multiple` candidates (including copies under `out/`), 0 fixes proposed, exit 1.

## Ranked development directions

Cost is relative: S is a few patches in one repository, M spans both and needs releases, L is a new feature. These are
judgments, not measured estimates.

| Rank | Direction | Value | Cost | Main risks |
| --- | --- | --- | --- | --- |
| 1 | Encoding guard in the extension's fix and rename flows | Stops confirmed data loss on GBK / Latin-1 / UTF-16 files; matches `dita-tools` | S | Open documents with a configured non-UTF-8 encoding need their own path; decide skip-and-warn vs decode |
| 2 | Protect submodule references in link repair (core + both hosts) | Closes a wrong rewrite; editor agrees with CLI | S–M | Core API change (`protected` flag); needs a core release and extension update |
| 3 | Move shared check and repair-safety rules down into core, settle the loop rule (core 1.9) | Editor, CLI and agents agree; one error per loop | M | Findings change, so baselines shift; core must stay free of Node APIs |
| 4 | Translation QA recipe over existing commands | Direct use for zh-en localization work, with almost no code | S | Recipe and commands verified on a synthetic zh/en pair and a real de/en pair; a real zh/en pair may still expose pairing or term-rule limits |
| 5 | Run dita-check from VS Code and show its findings | Baseline, terms and orphans reach writers | S–M | Version differences, needs Node, stale results |
| 6 | Agent setup and check parity | Agent sees what CI sees; setup is easier | S–M | Larger agent surface; needs a newer VS Code for in-extension registration |
| 7 | Key and element ID rename | Fills the one refactoring gap | M–L | Key scopes make wrong edits likely; no demand yet |

## How to reuse code without new coupling

Do not make the extension depend on `dita-project` or `dita-refactor` today. All seven packages pin core to exactly
`1.8.0`, while the extension uses the workspace copy. After the next core version bump, npm would install a second
core beside it.

Put pure rules in core instead: submodule protection, the `conkeyref` address check, `longdescref` targets, encoding
detection and the fuller loop rule. Both sides already depend on core. Keep file writing where it is.

## Bringing command results into the editor (direction 5)

- Add one command that runs an installed `dita-check` with `--json` and fills the Problems panel.
- Run it only in a trusted workspace, and never download it silently.
- Label results with the tool version and run time, and clear them when files change.
- Expect English messages. The JSON has no message code, column or related location, so localization would need a
  format change.
- Do not call `dita-mcp` from the extension's own features. It is an interface for agents; register it for them.

## What not to do

No new package, no merged repositories, no database and no second renderer. None of the gaps above needs them.

## Roadmap

Phases are ordered by dependency, not by date. Each ends when its exit test passes.

| Term | Phase | Work | Exit test |
| --- | --- | --- | --- |
| Now | 1. Safety in the extension and core 1.9 | Encoding guard in the extension's fix and rename flows; submodule protection in core; settle the loop rule (move the fuller rule into core under one category); release core; bump `dita-tools` and drop redundant filters | A GBK topic's bytes are unchanged after fix and rename; no pre-ticked submodule repair; one error per loop reference |
| Mid | 2. Rule parity | Move remaining pure rules to core; add one shared fixture tested by both repositories | Same findings from Validate and dita-check for the same checks and DITAVAL |
| Mid | 3. Translation QA | Recipe is in the manual; chain ran on a synthetic zh/en pair and a real de/en pair; run it on a real zh/en pair | Unmatched and term findings reviewed on a real zh/en pair, limits recorded |
| Long | 4. Editor integration | Read maps and filters from `dita-check.json`; run the CLI; register MCP | CI findings open at the right line in VS Code |
| Long | 5. On demand only | Key or ID rename, review viewer, embeddings, persistent index | A real project shows the need |

## Next tasks

### Task 1 (do first): stop the extension from corrupting non-UTF-8 files

Reproduced already; it is small and prevents data loss.

1. **Add a failing e2e test** in the extension: a closed GBK topic with a unique broken target; assert the fix
   command leaves its bytes unchanged and reports it as skipped, and that `computeRenameEdits` produces no edit for
   it (or marks it skipped). The local probe is the template: bytes `D6 D0 CE C4` before, no `EF BF BD` after.
2. **Guard the fix scan.** When reading a file for repair, check whether the disk bytes are valid UTF-8 (for example
   `isUtf8(readFile(path))` from `node:buffer`, the same test `dita-project`'s `decodedWithoutLoss` makes). A file
   that is not valid UTF-8 is listed, never rewritten and never offered as a rewrite target source; say why.
3. **Guard the rename participant.** Skip files whose disk bytes are not valid UTF-8 and warn once with their names.
   For an open document, prefer the editor's text only when the document's encoding is UTF-8 (or verify the bytes);
   never compute offsets from text that lost bytes.
4. **Decide the open-document case.** If a user has opened a GBK file with `files.encoding` set to a matching
   encoding, VS Code's document text is correct and saving uses that encoding; the guard should not block that path,
   only the disk read as UTF-8.
5. **Verify.** Run the extension `npm run verify` and `npm run test:e2e`; confirm the new test fails without the
   guard. Update the extension CHANGELOG and l10n strings.

### Task 2: protect submodule references in link repair

The draft's task, unchanged. It is small, it prevents a wrong rewrite, and `dita-tools` already has the tested rule.

1. **Reproduce in the extension.** Add a fixture with `.gitmodules`, a missing file inside the submodule and a
   same-named file elsewhere. Assert through `fixBrokenRefsForTesting` that today it is pre-selected.
2. **Add the rule to core.** `proposeFixes` takes an optional list of protected folders. A target inside one gets no
   pre-selection and a new `protected` flag. Keep the existing `FixKind` values so current callers still compile.
3. **Keep core host-neutral.** Core parses the `.gitmodules` text; the host finds and reads the files. Search every
   folder above the target, as `dita-refactor/src/links.ts` does.
4. **Update both extension entry points.** The fix picker lists protected targets without a choice and says why. The
   quick fix offers no rewrite for them.
5. **Verify.** Run `npm run verify`, update the core API reports, changelog and translations, and check that removing
   the guard fails the new test.
6. **Follow-up after the core release.** `dita-refactor` uses the core rule and deletes its copy.

## How this was checked

- **Read** `dev` of both repositories: VS-Code-DITA-Viewer at `a9b44c66`, `dita-tools` at `dbc24fd`.
- **Local environment:** Windows Server 2019 Standard (10.0.17763, 64-bit), Node v26.13.1, npm 12.2.3, VS Code
  1.151.1 win32-x64 (cached in `.vscode-test`).
- **`dita-tools` `npm run verify`:** passed (exit 0). Eight package mocha suites: 1,380 passing, 37 pending; root
  `node --test` scripts: 97 passing, 0 failing. Total 1,477 passing + 37 pending = 1,514 tests. The cloud draft's
  Linux run had 1,499 passing + 15 pending (same 1,514 total): 22 tests are pending on Windows (unreadable folders,
  symlinks, case-only renames, long paths, release-publish cases).
- **VS-Code-DITA-Viewer `npm run verify`:** passed (exit 0). Unit tests 2,274 passing; core 1,526 passing + 17 pending
  (1,543 total, matching the draft's 1,543). Typecheck, lint, build and all `check:*` scripts passed.
- **VS-Code-DITA-Viewer `npm run test:e2e`:** 56 passing in 53 s in a real VS Code 1.151.1 window on Windows (exit 0).
  The cloud draft did not run VS Code.
- **Visual suite (`npm run test:visual`):** 69 passing in 1 m (exit 0) after `npx playwright install chromium`
  downloaded Chromium headless shell 1243. The first attempt failed with `ECONNRESET`; the retry succeeded.
- **Rules fixture:** five cases run on Windows through core dev's `crawlMaps` + `runChecks` (extension defaults),
  `findBrokenRefs` + `proposeFixes` (fix scan), and the built `dita-check` / `dita-fix` CLIs.
- **GBK probe:** a temporary mocha test run inside the real VS Code extension host (no repository files changed):
  fix flow through `_test.fixBrokenRefs`, rename flow through `_test.computeRenameEdits` plus an `applyEdit` + `save`
  of the opened document; byte-level assertions before and after. Also probed the rename and fix scan extensions.
- **Core swap:** copied core dev's `package.json` and `dist` into a shadow `packages/node_modules/@dita-viewer/core`
  (no rebuild of `dita-tools`), ran the loop fixture, all 8 package test suites (1,380 passing, 37 pending, exit 0) and
  all 11 root script test files (97 passing, 0 failing), then removed the shadow and confirmed the original core
  resolves again.
- **Translation trial 1 (synthetic en/zh):** `dita-check --json` with a `terms` file per language; `dita-corpus`
  with `--out pairs.jsonl --report unmatched.csv`; `laelaps biconvert pairs.jsonl -o corpus --to tmx --to csv`
  (3 units). laelaps ran with a temporary embedded Python 3.11.9 (the `.venv` is a working Python 3.12.10 environment
  as checked on 2027-01-01; the earlier missing-Python note was wrong); no repository files were changed.
- **Translation trial 2 (real de/en `clever-tank`):** `dita-corpus` with the two `clevertank.ditamap` files as
  source and target maps (280 pairs, 380 unmatched blocks in 2 files); `laelaps biconvert` exported 329 units to TMX
  and CSV.
- **Real-project runs:** `dita-check --json` on `userguide/DITA/UserManual.ditamap` (2,633 files, 0 errors, 97
  warnings, ~7 min) and on `clever-tank-en/clevertank.ditamap` (222 findings, 4.1 s); `dita-fix links --json` dry run
  on `clever-tank-en` (2 broken targets, 0 fixes, 3.1 s). Read-only: no real project file was modified.
- **Not run:** macOS, a real Chinese/English DITA pair, the extension's Validate/fix flows on a real project (the
  extension was exercised on synthetic fixtures in a real VS Code window), and `dita-mcp` on a real project.
- **Repository state:** both working trees were clean before and after; temporary fixtures, the shadow core and
  logs were removed. The report itself is the only new file, in `docs/plans/`.
