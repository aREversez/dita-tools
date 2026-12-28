# External real-project acceptance — spec

Status: draft, written 2026-12-26 against `dev` at `5a44da7`; revised 2026-12-27 to a simplified development
workflow (sections 1, 2, 6 and 8). Phase 1 (precheck) ran on 2026-12-26 against the checkouts listed in
`tests/external/projects.json`; the results are in
[external-projects.md](../testing/external-projects.md). Facts about this repository were read from the code and
READMEs at that commit.

## 1. What it is for

`npm test` checks that the code does what its tests say. It cannot say whether the tools work on real DITA projects
with real maps, keys, `conref`, DITAVAL, bookmaps and thousands of files. Running the tools on real projects is a
development tool: it finds defects the synthetic tests miss and shows whether a fix holds.

A short record keeps two questions answerable without memory:

- Which real projects and features were run for a given `dita-tools` version, and what was found or fixed?
- After a change, did a fix hold and did anything that worked before break?

The first batch covered `project_diagnostics` and `topicTitle` (`dita-mcp` 0.11.0); results are in
[external-test-results.md](../testing/external-test-results.md).

Not in scope: a replacement for unit or integration tests, an approval gate, a benchmark or timing gate, a bug
tracker, a DITA-OT build runner, or anything that runs in CI or `npm run verify`.

## 2. Principles

1. **Separate from `npm test`.** The run is invoked on purpose, may need network and time, and never joins
   `npm run verify` or CI.
2. **Pinned on both sides.** Every record names the project repository and commit SHA, the `dita-tools` version or
   commit, how the tools were loaded (`workspace` build or installed release tarballs), and the **installed
   `@dita-viewer/core` version**. Most check results come from core, so two runs of one tool version can differ.
3. **A development tool, not a gate.** The agent runs the tools, saves the key results and reads them. There is no
   sign-off, second-agent re-check, cross-platform repeat, required sampling rule, planted-defect round or full table
   recomputation. Exit `0` or `1` alone proves nothing: a finding is a tool defect only when it is reproduced or
   contradicts documented behaviour; a synthetic fixture result is never recorded as real-project evidence.
4. **Read-only originals, writes only on copies.** Third-party checkouts under the suite directory are never modified.
   Every output file (`--out`, `--report`, `--output`, `--baseline`) is an absolute path under `results/`, because
   relative paths are resolved from the current folder, which is often the checkout.
5. **Raw output stays outside the repository.** Checkouts, raw JSON, logs and diffs live in the suite directory. The
   repository keeps short summaries: project, commit, tools, commands, findings and fixes.
6. **Findings become synthetic tests before they are fixed**, following the roadmap rule "No item is built before it is
   reproduced". After a fix, run the package tests and re-run the same real-project case. A defect in core is
   reproduced and fixed in the core repository.

## 3. Layout

In this repository (committed):

```text
docs/
  plans/external-acceptance-plan.md   # this spec
  testing/external-projects.md        # candidates, why chosen, coverage, selection
  testing/external-test-results.md    # dated record of runs
tests/external/projects.json          # machine-readable manifest (section 4)
tests/external/README.md              # how to read and extend the manifest
scripts/accept-external.cjs           # optional automation, not written yet
```

Outside the repository. The root comes from `--suite-dir` or else `DITA_EXTERNAL_SUITE`; with neither, the runner stops
with an error. No machine-specific path is committed.

```text
<suite>/
  projects/<id>/                      # read-only checkout at the pinned commit
  work/<id>/<run-id>/                 # writable clones for write and seeded-defect tasks
  results/<id>/<run-id>/
    inventory.json                    # precheck facts (section 5)
    <task>-<case>.json                # result record (section 6); <case> names the map and DITAVAL
    <task>-<case>.stdout.json         # raw command output
    notes.md                          # human observations
```

## 4. Manifest: `tests/external/projects.json`

One object per candidate project. Values that need a checkout are `null` until phase 1 fills them; the runner refuses
a project whose `commit` is not a 40-character hex SHA.

```json
{
  "schemaVersion": 1,
  "projects": [
    {
      "id": "dita-techcomm",
      "repo": "https://github.com/oasis-tcs/dita-techcomm",
      "commit": null,
      "ref": "DITA-2.0",
      "submodules": true,
      "license": null,
      "size": { "maps": null, "topics": null, "rootMaps": [] },
      "features": {
        "keys": null,
        "conref": null,
        "ditaval": null,
        "bookmap": null,
        "terminologyConfig": null,
        "bilingualPairs": null,
        "catalog": null,
        "ditaOtPlugins": null
      },
      "batch": null,
      "targets": [
        { "package": "dita-check", "status": "applicable", "reason": "maps and topics to check", "tasks": ["check"] },
        { "package": "dita-corpus", "status": "not-applicable", "reason": "single language", "tasks": [] }
      ],
      "notes": "example only; a real entry lists every package of section 7 in targets"
    }
  ]
}
```

Rules:

- `id` is unique and matches the checkout directory name; `repo` is an `https` URL; only `commit` fixes the checkout,
  `ref` is informational.
- `features` records observed facts; `null` means "not checked yet" and blocks tasks that depend on it.
- `targets` lists every package in section 7. `not-applicable` carries the missing feature as its reason.
- `batch` is `1` for the first three projects, `2` for the rest, `null` for not yet scheduled.
- A later offline check may validate this file (fields, SHA format, unique ids, no local absolute paths) from
  `npm test`; it must not clone or access the network.

## 5. Phase 1 deliverables: precheck

**Candidates.** The eight repositories proposed by the maintainer, with the reason each is on the list:

| Id | Repository | Why it is a candidate |
| --- | --- | --- |
| `dita-techcomm` | <https://github.com/oasis-tcs/dita-techcomm> | Technical documentation project; default branch is `DITA-2.0` |
| `dita-test-cases` | <https://github.com/dita-community/dita-test-cases> | Stress test: some errors are deliberate, so findings must be checked against the project's intent before being called defects |
| `docs` | <https://github.com/dita-ot/docs> | DITA-OT documentation; used before for the term check |
| `userguide` | <https://github.com/oxygenxml/userguide> | Large software user documentation |
| `BTS-Manual` | <https://github.com/thesaurus-linguae-aegyptiae/BTS-Manual> | Manual project of a different size and structure |
| `DITA-Mini-Manual` | <https://github.com/flicstar/DITA-Mini-Manual> | Small manual project |
| `dita-projects` | <https://github.com/axxepta/dita-projects> | Contains several DITA features |
| `demo-project` | <https://github.com/dita-users/demo-project> | Demo project |

The ids match the checkout directory names and the `id` in `projects.json`. Candidate size, features and intent are
recorded in phase 1, not assumed here. The first batch is chosen in phase 1; the review suggested
`oxygenxml/userguide`, `dita-ot/docs` and `dita-techcomm`, while the original proposal named `dita-techcomm`,
`userguide` and `axxepta/dita-projects` (section 11, item 2).

**Checkout.** Fetch the pinned commit itself (a `--depth 1` clone only gets the tip of one branch), with settings that
keep Windows from changing the files:

```bash
git init <dir> && cd <dir>
git config core.autocrlf false
git config core.longpaths true
git remote add origin <url>
git fetch --depth 1 origin <sha>
git checkout --detach FETCH_HEAD
```

If the server refuses to fetch a commit by SHA, fall back to fetching the ref with history, then check out the pinned
commit and confirm `git rev-parse HEAD` equals `<sha>`:

```bash
git fetch origin <ref>
git checkout --detach <sha>
git rev-parse HEAD
```

Record which route was used. If the project declares submodules (`submodules: true`), do not modify the read-only
checkout: clone it into `work/<id>/<run-id>/` with the line-ending options of section 10, run
`git submodule update --init --recursive` there, and verify the submodule commits match the checkout's pins. Record the
submodule commits in the project notes; read-only tasks for that project run from the prepared work copy.

If the checkout has a `.gitmodules`, fetch the submodules at their pinned commits
(`git submodule update --init --recursive`) and record them. `dita-techcomm` needs its `baseSpec` submodule: without
it, references into it show as missing and the findings describe an incomplete project.

Record whether symlinks were created (`core.symlinks`). For each candidate, `inventory.json` holds:

| Field | What is recorded |
| --- | --- |
| Root | The DITA root; one root map or several |
| Maps and topics | Counts of `.ditamap`, `.bookmap`, `.dita`, `.xml` topics, and likely entry maps |
| Keys, reuse | Presence and rough count of `keydef`, `keyref`, `conref`, `conkeyref` |
| Profiling | DITAVAL files and whether maps reference them |
| Structure | Bookmaps, `dita-check.json`, catalog files, terminology rule files |
| Languages | Paired language folders (needed by `dita-corpus`) |
| Dependencies | DITA-OT version or plugins needed; files a build generates; other repositories the content reaches into |
| Intent | Whether the project contains errors on purpose (test suites do) |
| Size and license | Size, file count, license (or "none found"), commit SHA, branch |
| Path hazards | Symlinks, non-UTF-8 files, very long paths, large binaries |

The matrix in `external-projects.md` has one row per project and one column per package: `applicable`,
`not-applicable` (with the missing feature) or `unknown`. It names the first batch and why: at least one project with a
bookmap, keys and a DITAVAL for `topicTitle`; one the maintainer knows well enough to check `project_diagnostics` by
hand; and a spread of sizes.

No package code changes in phase 1. No third-party content is committed.

## 6. Running a check and recording the result

Follow these steps; nothing else is required.

1. **Run and save key results.** Run the applicable tasks of section 7 on the pinned project. Save the command and
   its raw output under `<suite>/results/<id>/<run-id>/`; note the counts or observations that matter (findings by
   category, feed or chunk totals, key lookups). Read-only runs use the read-only checkout or a work copy; writes
   only on a clone under `work/`.
2. **Reproduce findings.** When the output looks wrong, write a minimal synthetic test in the owning package before
   changing the tool. If the tool is right and the expectation was wrong, correct the expectation. A finding that
   is outside the tool's scope can be recorded as a documented limit.
3. **Fix and re-run.** Fix the defect with a test that fails without the change, run the affected package tests and
   `npm run verify`, then re-run the same real-project case to confirm the finding is gone and nothing else moved
   unexpectedly.
4. **Record briefly.** Add a dated entry to [external-test-results.md](../testing/external-test-results.md):
   project and commit, tool version/commit and core version, what was run, the finding (or none), the reproduction
   test, and the fix and re-run result. A small table of key counts is enough; raw records are optional.

No independent re-run, second agent, sampling plan, planted defects, cross-platform repeat or full figure
recomputation is required. Do not do extra work to turn an old status such as `NEEDS REVIEW` into `CHECKED`;
records written earlier stay as they are.

If a structured record is kept, it holds `project`, `projectCommit`, `tool`, `task`, `map`, `ditaval`, `root`,
`command`, `cwd`, `env`, `exitCode`, `expected`, `observed`, `findings` and `artifacts`. `root` is the value passed
to `--root`, relative to `cwd` (or absolute); `map` and `ditaval` are relative to `cwd`; `cwd` and `artifacts` are
relative to the suite directory; `{tools}` stands for the `dita-tools` checkout or install prefix. `--root` is
always passed: the default is guessed from the repository the maps are in.

`tool` says which build produced the result: `source: "workspace"` is built from a `dita-tools` checkout with
`npm run build` (`version` from `packages/<package>/package.json`, `commit` from `git rev-parse HEAD`);
`source: "installed"` is installed from published release tarballs (`version` from the installed package,
`commit` from the release tag `<package>-<version>^{commit}`); `core` is the `@dita-viewer/core` version actually
resolved at run time. A finding has `id`, `title`, `package`, a reproduction reference and its resolution.

Old records may carry `status` values such as `CHECKED`, `FAIL`, `NOT APPLICABLE` or `NEEDS REVIEW` from earlier
versions of this plan. They are historical and are not rewritten.

## 7. Task catalog

Commands run against the built workspace (`npm run build`) unless the run compares released versions
(`tool.source: "installed"`, tarballs installed into a prefix under the suite directory). Exit `1` is normal for
`dita-check` on a project with errors. Flags are confirmed against each `--help` when a task is first run.

| Order | Package | How it is invoked | What is checked | Prerequisites |
| --- | --- | --- | --- | --- |
| — | `dita-project`, `dita-refactor` | No `bin`. Covered through the tools below | — | — |
| 1 | `dita-check` | `dita-check <map> --root <dir> [--config <file>] [--ditaval <file>] --json` | Findings, orphans, baseline, titles | Maps and topics. `--ditaval` takes one map; several need `dita-check.json` |
| 2 | `dita-text` | `dita-text --map <map> --root <dir> --out <absolute>` | Feed records, resolved keys and conref | A map |
| 3 | `dita-search` | `dita-search query <words> --map <map> --root <dir>`; `index` and `chunks` with `--out <absolute>` | Hits, breadcrumbs, reuse, chunks | A map; phrases chosen beforehand |
| 4 | `dita-mcp` | `dita-mcp --root <dir> --map <map>` over stdio; driver as in `packages/dita-mcp/test/` | `project_diagnostics`, outline, keys, references | A root map or `dita-check.json`; no `--allow-write` |
| 5 | `dita-fix` | `dita-fix links --map <map> --root <dir>` (preview), then `--write` on a clone; `rename <old> <new>` likewise | Plan accuracy, edits, rollback | A clone under `work/` |
| 6 | `dita-corpus` | `dita-corpus --src-map … --src-root … --src-lang … --tgt-map … --tgt-root … --tgt-lang … --out <absolute> --report <absolute>` | Pair counts, unmatched reasons, spot-checked position pairs | Two language versions; else `NOT APPLICABLE` |

A project runs only the tasks marked `applicable`. A missing feature is `NOT APPLICABLE`, not a pass.

## 8. Phases

**Phase 1 — precheck.** Done on 2026-12-26: candidates checked out, inventory recorded in section 5 and in
[external-projects.md](../testing/external-projects.md), manifest written. No package code changes, no third-party
content committed.

**Check runs.** Whenever a change or a new release needs real-project verification, follow section 6. There is no
round-completion gate: a run is useful when it finds or confirms a defect, and its record goes into
`external-test-results.md`. Seeded defects, write tasks and `dita-corpus` pairs are optional and run only when they
answer a current question.

**Automation.** `scripts/accept-external.cjs` is optional. If added, it checks each pinned SHA, runs the applicable
tasks, writes logs and prints counts. It is not wired into `npm test`, `npm run verify` or CI.

## 9. What was verified for this spec

At `5a44da7`: `dita-project` and `dita-refactor` have no `bin` and the other six packages do; the options of
`dita-check`, `dita-corpus` and `dita-mcp` match their `--help`; `docs/status.json` marks the two items open. The
default branch of `oasis-tcs/dita-techcomm` is `DITA-2.0`. The other candidates are **unverified**.

## 10. Safety and hygiene

- Never write inside `<suite>/projects/<id>`. After every run, read-only ones included,
  `git -C projects/<id> status --porcelain --ignored` must print nothing; anything else fails the run.
- Writable copies are clones of the checkout under `work/`, so that `git diff` shows the changes:
  `git clone -c core.autocrlf=false -c core.longpaths=true <checkout> <copy>`. The options must be on the clone
  command: a clone does not inherit the source repository's local config, and setting it afterwards is too late, since
  the files are already written (on Windows, with converted line endings).
- Raw output, logs and third-party text stay in the suite directory.
- No secrets, no large binaries, no vendored third-party files in the repository.
- Network access is needed in phase 1 and possibly to install release tarballs; `npm test` never needs it.

## 11. Decisions recorded

1. **Bilingual coverage.** Phase 1 found paired language folders in `demo-project` (German `clever-tank` / English
   `clever-tank-en`, 63 identical source paths) and `userguide` (English `DITA-cf` / French `fr-FR`, 143 of 144 topic
   paths). `dita-corpus` is applicable there and `NOT APPLICABLE` in the other six. A `dita-corpus` run is optional;
   use these pairs when a change needs it.
2. **First batch.** Confirmed on 2026-12-26 as `dita-techcomm`, `docs` and `userguide`; see
   [external-projects.md](../testing/external-projects.md). The `project_diagnostics` check was done by objective
   cross-checks on 2026-12-27 (see [external-test-results.md](../testing/external-test-results.md)).
3. **Document location.** English under `docs/testing/`, linked from the roadmap's History section.
