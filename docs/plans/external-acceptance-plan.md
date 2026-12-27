# External real-project acceptance — spec

Status: draft, written 2026-12-26 against `dev` at `5a44da7`. Phase 1 (precheck) ran on 2026-12-26 against the
checkouts listed in `tests/external/projects.json`; the results are in
[external-projects.md](../testing/external-projects.md). Facts about this repository were read from the code and
READMEs at that commit.

## 1. What it is for

`npm test` checks that the code does what its tests say. It cannot say whether the tools work on real DITA projects
with real maps, keys, `conref`, DITAVAL, bookmaps and thousands of files. This process produces that evidence in a
repeatable way, so that two questions can be answered from records instead of memory:

- Which real projects and which features were verified for a given `dita-tools` version, and what failed?
- Between two versions, did a fix hold and did anything that passed before break?

It was aimed first at the two items in [docs/status.json](../status.json) that had synthetic-fixture evidence only,
`project_diagnostics` and `topicTitle` (`dita-mcp` 0.11.0); both were closed by the round-1 evidence checks on
2026-12-27 (see [external-test-results.md](../testing/external-test-results.md)).

Not in scope: a replacement for unit or integration tests, a benchmark or timing gate, a bug tracker, a DITA-OT build
runner, or anything that runs in CI or `npm run verify`.

## 2. Principles

1. **Separate from `npm test`.** The acceptance run is invoked on purpose, may need network and time, and never joins
   `npm run verify` or CI.
2. **Pinned on both sides.** Every result names the project repository and commit SHA, the `dita-tools` version or
   commit, how the tools were loaded (`workspace` build or installed release tarballs), and the **installed
   `@dita-viewer/core` version**. Most check results come from core, so two runs of one tool version can differ.
3. **Evidence, not exit status.** Exit `0` or `1` alone proves nothing: a result is `CHECKED` only when the evidence
   checks of section 6 pass — figures recompute from the raw records, findings match the source lines, and an
   independent re-run agrees. No sign-off is required (the `NEEDS REVIEW` gate was retired on 2026-12-27). A
   synthetic fixture result is never recorded as real-project evidence.
4. **Read-only originals, writes only on copies.** Third-party checkouts under the suite directory are never modified.
   Every output file (`--out`, `--report`, `--output`, `--baseline`) is an absolute path under `results/`, because
   relative paths are resolved from the current folder, which is often the checkout.
5. **Raw output stays outside the repository.** Checkouts, raw JSON, logs and diffs live in the suite directory. The
   repository keeps summaries, commit SHAs, commands, exit codes, statuses and findings.
6. **Findings become synthetic tests before they are fixed**, following the roadmap rule "No item is built before it is
   reproduced". A defect in core is reproduced and fixed in the core repository.

## 3. Layout

In this repository (committed):

```text
docs/
  plans/external-acceptance-plan.md   # this spec
  testing/external-projects.md        # candidates, why chosen, coverage, selection
  testing/external-test-results.md    # dated record of runs
tests/external/projects.json          # machine-readable manifest (section 4)
tests/external/README.md              # how to read and extend the manifest
scripts/accept-external.cjs           # phase 3 only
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

## 6. Result record and evidence checks

One JSON file per task and case, plus a row in `docs/testing/external-test-results.md`:

```json
{
  "project": "dita-techcomm",
  "projectCommit": "<40-hex>",
  "tool": { "package": "dita-check", "version": "0.13.0", "commit": "<dita-tools commit>", "source": "workspace", "core": "1.8.0" },
  "task": "check",
  "map": "specification/dita-2.0-technical-content-specification.ditamap",
  "ditaval": null,
  "root": ".",
  "command": ["node", "{tools}/packages/dita-check/dist/cli.js", "specification/dita-2.0-technical-content-specification.ditamap", "--root", ".", "--json"],
  "cwd": "projects/dita-techcomm",
  "env": { "node": "v22.x", "os": "win32" },
  "exitCode": 1,
  "status": "CHECKED",
  "failureKind": null,
  "expected": "what the project contains and what the tool should report, written before the run is read",
  "observed": "short factual summary of the output",
  "findings": [],
  "artifacts": ["results/dita-techcomm/<run-id>/check-main.stdout.json"]
}
```

`root` is the value passed to `--root`, relative to `cwd` (or absolute); `map` and `ditaval` are relative to `cwd`.
`cwd` and `artifacts` are relative to the suite directory; `{tools}` stands for the `dita-tools` checkout or install
prefix. `--root` is always passed: the default is guessed from the repository the maps are in.

`tool` says which build produced the result:

- `source: "workspace"`: built from a `dita-tools` checkout with `npm run build`; `version` is read from
  `packages/<package>/package.json` and `commit` is `git rev-parse HEAD` of that checkout.
- `source: "installed"`: installed from published release tarballs into a prefix under the suite directory; `version`
  is read from the installed package's `package.json`, and `commit` is the commit the release tag
  `<package>-<version>` points to (`git rev-parse <package>-<version>^{commit}` in a `dita-tools` checkout, fetching
  the tag from `origin` when it is not present locally). If the tag cannot be resolved, `commit` is `null` and the
  result cannot be `CHECKED`.
- `core`: the `@dita-viewer/core` version actually resolved at run time (from the workspace's `node_modules` or the
  install prefix), not only the version pinned in `package.json`.

### Status

| Status | Meaning |
| --- | --- |
| `CHECKED` | Ran, and the evidence checks below passed: the figures recompute from the raw records, the findings match the source lines, and an independent re-run agrees (or the reason it was not repeated is recorded). |
| `FAIL` | Crashed, produced wrong output, or missed something it should have found. |
| `NOT APPLICABLE` | The project lacks the feature; no command was run; the reason is recorded. |

No sign-off is required. Records written before 2026-12-27 carry `status: NEEDS REVIEW` and `reviewedBy` /
`reviewedAt` from the retired sign-off gate; those fields are no longer written.

`FAIL` sets `failureKind`: `tool-defect`, `wrong-expectation` (the tool was right; update the task or manifest) or
`environment`. A finding has `id`, `title`, `package`, a reproduction reference and its resolution.

Results are keyed by `(dita-tools commit, core version, project commit, package, task, map, ditaval, root)`.

### What the evidence checks are

A large project returns hundreds of findings or thousands of records, so the record states what was checked. Every
record names who (a person, or an agent session) ran each check, and the independent re-run is done by one that did
not produce the results. A person is consulted only when a finding's classification (tool defect, project property,
environment) is ambiguous; the decision is recorded with its source evidence. Uncovered tasks are listed as limits.

- **False positives:** for each finding category, check every finding when there are 20 or fewer, else 20 spread
  across files, against the source line: the reported id, key or target is on the reported line. Record counts
  checked and wrong. Where possible, derive this from the raw records by script.
- **Feeds and search:** check a fixed list of items chosen from the source before the run: resolved keys, pulled
  `conref` text, filtered content, known phrases and their breadcrumbs.
- **Misses:** reading output cannot show what is absent. On a clone under `work/`, plant known defects (rename a
  referenced file, delete a key definition, break a `conref` id, make a `conref` loop), compare with
  `--update-baseline` then `--baseline`, and require each planted defect to appear. A baseline lives under `results/`.
  A round is not closed until this has run; the record gives planted and caught counts per defect type and lists
  every miss.
- **`topicTitle`:** compare with published output of the same version, map and DITAVAL. It is built by hand outside
  the runner (or taken from the project's own publication if the commit matches); record the publisher and its
  version, and state when the published site is not proven to be the same commit.
- **`project_diagnostics`:** compare maps, counts and findings with the project's own files — an independent file
  walk reproduces the inventory counts — and with `dita-check` for the same map and DITAVAL. A reviewer's own
  knowledge of the project is not required.
- **Figures:** recompute every number in the results tables from the raw records; a figure that does not recompute
  fails the check.
- **Independent re-run:** repeat the read-only cases on another platform or Node version and compare counts, feed
  and chunk totals, search totals and key lookups; record what was not repeated and why.

## 7. Task catalog

Commands run against the built workspace (`npm run build`) unless the run compares released versions
(`tool.source: "installed"`, tarballs installed into a prefix under the suite directory). Exit `1` is normal for
`dita-check` on a project with errors. Flags are confirmed against each `--help` in phase 2.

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

**Phase 0 — spec.** Done when the spec is settled, the candidate list is in section 5 and section 11 is decided.

**Phase 1 — precheck.** Check out the candidates, record section 5, write the matrix and the draft `projects.json`,
and propose the first three. No writes to any checkout, no runner.

**Phase 2 — manual round 1.** Read-only tasks first, in the order of section 7; then seeded defects and `dita-fix`
writes on clones, reviewed with `git diff`. Update `external-test-results.md`, and where evidence changed,
`docs/status.json`, [06-testing-and-evidence](../maintainer/06-testing-and-evidence.md) and the
[roadmap](../roadmap.md) together.

**Phase 3 — automation.** Only after round 1 shows the record format holds up: `scripts/accept-external.cjs` and
`npm run accept:external`. It checks each pinned SHA, runs the applicable tasks, writes records and logs, and prints
counts per status. It is not wired into `npm test`, `npm run verify` or CI.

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

## 11. Open decisions for the maintainer

1. **Bilingual coverage.** Phase 1 found paired language folders in `demo-project` (German `clever-tank` / English
   `clever-tank-en`, 63 identical source paths) and `userguide` (English `DITA-cf` / French `fr-FR`, 143 of 144 topic
   paths). `dita-corpus` is applicable there and `NOT APPLICABLE` in the other six. Confirm using these pairs, or add
   another candidate.
2. **First batch.** Confirmed on 2026-12-26 as `dita-techcomm`, `docs` and `userguide`; see
   [external-projects.md](../testing/external-projects.md). The question of which project is known well enough to
   check `project_diagnostics` by hand was settled on 2026-12-27: the check is done by objective cross-checks (see
   [external-test-results.md](../testing/external-test-results.md)).
3. **Document location.** English under `docs/testing/`, or Chinese under `docs/maintainer/`?
4. **Roadmap link.** Link this plan from the roadmap's `Now` item on real-project acceptance in the same commit?
