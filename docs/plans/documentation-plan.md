# Documentation improvement plan

Status: draft, assessed 2026-12-25 against `dev` @ `5f9d051`. This plan covers documentation and collaboration only;
it does not develop features.

## 1. Assessment

### 1.1 What already exists

| Kind | Location | Size | Verdict |
| --- | --- | --- | --- |
| User entry | `README.md`, `README.zh-CN.md` | 365 / 322 lines (README.md: 363 at 5f9d051), 13 matching `###` sections | In sync and high quality |
| User manual | `docs/manual/` (8 chapters plus index) + `zh-CN/` translation | about 1590 lines English, 1270 lines Chinese | Task-oriented; covers the 6 command tools and `project_diagnostics` |
| Package reference | `packages/*/README.md` | 8 files, about 1570 lines; the 6 tools have Troubleshooting, and boundary sections vary (`What it does not do` in dita-mcp, `Not in this version` in dita-check, `Limits` in dita-search and dita-text, none in dita-fix and dita-corpus) | Complete reference; the two libraries (`dita-project` 36 lines, `dita-refactor` 61 lines) are thin but accurate |
| Releases | per-package `RELEASING.md` + `CHANGELOG.md` | 8 + 8 files | Clear per-package release steps |
| Plans and acceptance | `docs/roadmap.md`, `docs/plans/*-plan.md` (5 files), `docs/acceptance-runbook.md` | 7 files | Dated proposals and acceptance records, not a description of the current system |
| Documentation tests | `scripts/discovery.test.cjs`, `scripts/troubleshooting.test.cjs` | 2 tests | Only check the package README opening link and tool table, and that quoted troubleshooting messages still exist in code |

Conclusion: user-facing documentation is already a coherent system. The two real gaps are maintainer-level knowledge
of how the system works today, and automation that keeps the docs from rotting.

### 1.2 Verified problems

1. **No maintainer layer.** No document explains, from the whole to the parts, how the 8 packages are layered, where
   responsibilities end, how one crawl flows, how DITA concepts are handled, what the safety model is and what
   evidence exists. Design rationale is scattered across 4 design plans, package CHANGELOGs and README paragraphs,
   and the plan documents are dated snapshots.
2. **Documentation drift has already happened.** `docs/roadmap.md` opened with "Written 2026-12-22 against `dev` at
   `c258ced`" and its "Now" section still said `project_diagnostics` was "implemented on `dev` for `dita-mcp` but not
   yet released", while release commit `5f9d051` (2026-12-25) had published `dita-mcp` 0.11.0 with
   `project_diagnostics` in its CHANGELOG and the same file's version table already said 0.11.0. The release commit
   updated only the table, not the prose, and no test could notice the contradiction.
3. **Documentation automation had two checks only.** No relative link check, no roadmap-versus-`package.json` check,
   no runnable example check, no Chinese translation completeness check. CI only ran `npm run verify`.
4. **Evidence is scattered.** The packages hold 133 test files (about 12700 test lines against about 10900 source
   lines), plus `scripts/integration.test.cjs`, `perf`, `search-accept` and `check-pack`. Coverage is broad, but
   "which feature is backed by which level of evidence" lives only in roadmap and plan prose. For example,
   `project_diagnostics` has synthetic fixture evidence only; `dita-search` has a real-project baseline (recall@5
   0.92, MRR 0.795); `dita-corpus` paired 223 blocks by position on a real project, all correct.
5. **The bilingual cost is visible.** Root README and the manual each exist in English and Chinese, and a release
   commit edits version pins in both. A bilingual maintainer handbook would multiply the load. The
   `<!-- source: ... @ <hash> -->` comment at the top of each Chinese chapter is only a translation base marker; no
   check detects a stale translation.

### 1.3 Corrections to the reference advice

- **Do not copy the proposed architecture diagram.** Its arrows did not match the actual dependencies. Verified from
  `packages/*/package.json`: `dita-project` is depended on by `dita-refactor`, `dita-text`, `dita-check`, `dita-fix`
  and `dita-mcp`; `dita-refactor` by `dita-fix` and `dita-mcp`; `dita-text` by `dita-check`, `dita-search` and
  `dita-corpus`; `dita-search` by `dita-mcp`; every package except `dita-corpus` pins `@dita-viewer/core` 1.8.0
  directly; there is no single CLI package — the 6 tools each have a `bin`. The existing README section "How the
  packages fit together" matches the workspace dependencies (checked). Maintainer architecture docs must be checked
  against `package.json` and tsconfig `references`, not hand-drawn.
- **Separate documentation repository: not now.** Beyond version coupling, there is a concrete reason: release commit
  `5f9d051` updated README, manual, roadmap and distribution-plan pins atomically in one commit; splitting the repo
  would turn that into two commits in two repositories. Revisit when a multi-product documentation centre or an
  independent release cadence appears.
- **One language per audience.** Maintainer docs (`docs/maintainer/`) are Chinese, for the maintainer; agent docs
  (`AGENTS.md`, `docs/AGENT_PROTOCOL.md`) and other repository docs are English; user docs stay English source plus
  the Chinese translation.

## 2. Principles

1. Each document answers a question the maintainer actually asks; do not generate the whole set at once.
2. Every claim traces to source, tests or a real-project record; note the checked commit hash and the evidence level.
3. Documentation updates are part of "done": a behaviour change updates README / CHANGELOG / roadmap / manual in the
   same commit, or says why no update is needed.
4. Check automatically what can be checked: links, versions, chapter sets, quoted error messages and examples move
   into tests over time.
5. Never present synthetic fixture verification as real-project verification.

## 3. Phased plan

### Phase 0: fix the drift and add documentation guardrails (done, 2026-12-25)

1. Fixed `docs/roadmap.md`: `project_diagnostics` is now recorded as released in 0.11.0 with synthetic fixture
   evidence only and real-project acceptance still open; the header baseline is now `5f9d051`.
2. Added `scripts/docs-check.cjs` (standalone entry `npm run docs:check`) and `scripts/docs.test.cjs`. The test file
   is in the root `package.json` `test` script, so it runs in `verify` and CI, and not in each package's tests.
   Current checks:
   - Markdown relative links and heading anchors;
   - roadmap version table against `package.json`, and `docs/status.json` release and evidence status against the
     roadmap prose and package CHANGELOGs;
   - manual chapter index, English/Chinese chapter sets and Chinese `source` comments;
   - root README tool and library tables against workspace packages;
   - `dita-mcp` README tool list against `server.ts` registrations, and that the manual mentions every tool;
   - version pins (`dita-*@x.y.z`) and `npx dita-*` examples in current usage docs (root README, manual, package
     READMEs); historical plans and CHANGELOGs are not checked.
3. Added `docs/status.json` for the release and evidence status of tracked features, and updated `docs/roadmap.md`
   and the Releasing sections of README and `README.zh-CN.md` to point at the status data and documentation policy;
   the release checklist lives in `docs/maintainer/documentation-policy.md`.
4. Acceptance: `scripts/docs.test.cjs` includes a temporary-project negative fixture for every check (broken link,
   wrong anchor, roadmap version, roadmap release and evidence claims, manual chapter, README table, MCP tool list,
   version pin and npx example); `npm run docs:check` and `node --test scripts/docs.test.cjs` pass.

### Phase 1: maintainer handbook core (`docs/maintainer/`, Chinese) (written 2026-12-26)

| File | Question it answers | Content |
| --- | --- | --- |
| `README.md` | Where to start reading | Reading order, evidence legend, how docs map to code |
| `01-project-overview.md` | What the project is, who it is for, what it does not do | Roles of the 6 tools and 2 libraries; relationship to `@dita-viewer/core`, Oxygen, DITA-OT and laelaps; capability boundaries |
| `02-system-architecture.md` | How the 8 packages work together | Dependency graph checked against `package.json` and tsconfig `references`; why reading lives in `dita-project`/`dita-text` and changing in `dita-refactor`; CLI and MCP share one path; layers a crawl passes through; one project per process |
| `03-package-guide.md` | What each package owns, guarantees and cannot do | Uniform template per package: Purpose / Responsibilities / Inputs-Outputs / Dependencies / Workflow / Guarantees / Limits / Verification (tests and scripts) / Public contract |
| `04-dita-domain-model.md` | How DITA concepts are handled | map/bookmap/topic; `href`/`keyref`/`conref`/`conkeyref`; keyscope, DITAVAL; publication, crawl, reachability; reuse, breadcrumbs; root and read boundary; preview and plan digest |

Acceptance: the maintainer can answer without reading code "which package owns a feature", "who is affected when a
package is upgraded" and "which test proves a guarantee"; each document notes the commit it was checked against.

### Phase 2: end-to-end workflows (written 2026-12-26)

Add `05-workflows.md` with two full paths; each gives commands or MCP requests, key output, why the next call
follows, and failure branches:

- CLI quality loop: `dita-check` finds issues → `dita-fix links` preview → `--write` → `dita-check` again; plus
  creating a baseline for the first time.
- Agent loop: `project_diagnostics` → `check` → `where_used` / `key_lookup` → `rename_preview` → `rename_apply`
  (with digest) → `check` again.

Run the examples on a synthetic project in a temporary folder; commands that can run automatically can later move
into a script test so the examples do not go stale.

### Phase 3: evidence, safety and decision records (06 to 08 written 2026-12-26; decision records 2026-12-28)

- `06-testing-and-evidence.md`: evidence levels (source only / unit / integration / synthetic fixture / real project /
  user feedback); a table from feature to test files, scripts and real-project records; state which features have
  synthetic evidence only (such as `project_diagnostics`).
- `07-safety-model.md`: read root and boundary, `setReadRoots` process-wide state; the MCP write path (explicit opt-in,
  mandatory root, preview → digest → apply, one file or folder per call); `writePlan` guarantees (per-file atomic
  replacement, not all-or-nothing across files, symlinks, stale-file check, rollback, not overwriting a file someone
  else changed); state that it is not a security sandbox and has a TOCTOU window.
- `08-release-and-versioning.md`: exact pins, release order, `bump-core`, `check:pack`, OIDC trusted publishing, tag
  naming, documentation sync checklist for release commits.
- `09-decisions.md`: one file in place of the `decisions/` folder and ADR template first proposed. It records only the
  decisions that look like defects and might be "fixed" by mistake: rename ignores DITAVAL, per-file atomic writes,
  rename does not rewrite the baseline, no default term list, only root-level output folders excluded. Exact pins are
  enforced by scripts, and the MCP digest protocol and one project per process are explained in chapters 02 and 07.

### Phase 4: user documentation polish and process (written 2026-12-28)

Done: the capability table (root READMEs and manual index), limits sections for `dita-fix` and `dita-corpus`, and two
worked examples, a check before a release (chapter 03) and a bilingual corpus (chapter 06), with output from real runs
on synthetic projects. The website and a PR template are not being done. The items as first proposed:

- Add a capability boundary table to the root README and manual: problem → tool → what it can do → what it cannot
  replace (boundary sections exist in dita-mcp, dita-check, dita-search and dita-text under different headings, and
  are missing from dita-fix and dita-corpus; summarize without duplicating).
- Add complete scenario examples to manual chapters; every command example is copyable and runnable.
- Land the agent workflow: the Maintainer Change Brief template (user problem, design decision, behaviour change,
  affected packages, public contract, safety impact, verification evidence, limits, documentation updates, decisions
  for the maintainer) in `AGENTS.md`/`AGENT_PROTOCOL.md` (done) or a PR template, and require behaviour changes to
  state their documentation impact.
- Consider a documentation website only after the structure stabilises, generated from this repository with sources
  staying beside the code.

## 4. Not doing and deferred

- No separate documentation repository; no documentation website yet.
- Maintainer handbook is not bilingual.
- Do not generate all chapters at once; do not add feature packages.
- Do not describe synthetic-fixture-only capabilities as verified.

## 5. Confirmed decisions

1. Languages: maintainer docs (`docs/maintainer/`) are Chinese; agent docs and other repository docs are English;
   user docs stay English source plus the Chinese manual translation.
2. Documentation checks: a standalone `docs:check` script; fast checks run in root `npm test` / `verify` / CI and not
   in each package's `npm test`.
3. Agent rules: root `AGENTS.md` holds the basic rules and `docs/AGENT_PROTOCOL.md` the detailed workflow; local
   `AGENTS.md` files may add scope-specific rules.
4. Documentation ownership and sync rules live in `docs/maintainer/documentation-policy.md`, managed separately from
   the agent rules and the check implementation.
5. Order: agent rules → documentation policy → documentation checks → maintainer handbook (chapters 01 to 08 reviewed by the
   maintainer on 2026-12-28; 09 added).
