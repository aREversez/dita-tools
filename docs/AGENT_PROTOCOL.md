# Agent Collaboration Protocol

This file describes how an agent completes a task in this repository. The basic rules are in
[AGENTS.md](../AGENTS.md); documentation ownership and update rules are in
[documentation-policy.md](maintainer/documentation-policy.md). This file does not repeat those rules; it explains how
to carry them out.

## 1. Roles and principles

- The maintainer owns product judgement, scope, acceptance and release decisions. For real projects, acceptance is
  the recorded run described in [plan section 6](plans/external-acceptance-plan.md): the agent runs the tools, writes
  a minimal reproduction test for any finding, fixes it, re-runs the tests and records the result. No second agent
  re-check or sign-off is required. The agent owns analysis, implementation, tests and honest reporting.
- Ask the maintainer about uncertain product trade-offs, scope changes or irreversible operations; do not decide
  them alone.
- Plan documents (`docs/plans/*-plan.md`), the roadmap and old commit messages can lag behind. When they conflict with the
  current code, the code, tests and actual runs win; name the difference in the report.
- Evidence levels: source inference < unit tests < integration/contract tests < synthetic fixture runs <
  real-project verification < user feedback. State the level behind each conclusion.

## 2. Task analysis

Before editing, write down (in working notes or the final report):

1. Goal: the actual problem the maintainer wants solved.
2. Scope and limits: which files, packages and behaviours are in scope; what is explicitly out of scope.
3. Acceptance criteria: what counts as done (tests, docs, command output).
4. Unknowns and assumptions: what must be confirmed in the code; what needs a maintainer decision.

When a task is ambiguous, has several reasonable options or changes a public contract, ask or list the options with
a recommendation instead of guessing and editing.

## 3. Current state and cross-package impact

1. **Read the current state.** Related source, tests, `package.json`, `tsconfig.json`, CI workflows, README,
   CHANGELOG, roadmap and relevant plan documents. Locate them with Glob/Grep/Read; do not rely on memory.
2. **Map the impact.** Dependencies follow each package's `package.json` and the root README's "How the packages fit
   together": `dita-project`, `dita-refactor` and `dita-text` are shared layers; `dita-fix` and `dita-mcp` depend on
   `dita-refactor`; `dita-check`, `dita-search` and `dita-corpus` depend on `dita-text`; `dita-mcp` also depends on
   `dita-search`. Every package except `dita-corpus` pins `@dita-viewer/core` exactly.
3. **Check the contract tests.** At least consider whether these existing checks are affected:
   - `scripts/build-graph.test.cjs`: package dependencies match tsconfig `references`;
   - `scripts/config-contract.test.cjs`: the five tools read `dita-check.json` alike;
   - `scripts/discovery.test.cjs`: package README opening lines and the root README tool table;
   - `scripts/troubleshooting.test.cjs`: quoted messages in the README troubleshooting tables still exist in code;
   - `scripts/integration.test.cjs`: command-line tools agree with each other;
   - `scripts/docs.test.cjs` / `npm run docs:check`: doc links, roadmap and status data, manual, MCP tool list, version
     pins and examples.
4. **Assess release impact.** A shared-package version change affects the packages that depend on it. Versions and
   releases are the maintainer's decision: describe the impact, do not raise versions or publish on your own.

## 4. Code changes

- Keep changes minimal and follow the structure, naming, error handling and comment style of the package.
- Do not add dependencies unless the maintainer agrees; prefer Node built-ins and existing repository helpers (for
  example `workspacePackages` from `scripts/check-pack.cjs`).
- When a public contract changes (CLI options, output formats, exit codes, MCP tools and schemas, `dita-check.json`
  keys), update the implementation, types, tests, the relevant package README and its CHANGELOG together; update a
  manual chapter only when it describes the changed behaviour.
- Do not delete or rewrite code and docs unrelated to the task; put unrelated findings under "Remaining issues" in the
  report.

## 5. Testing and verification

1. Add tests for the new behaviour or fix; confirm they fail without the change.
2. Run the tests directly related to the change; finally run `npm run verify` (lint + build + all tests). For a
   docs-only change, at least run `npm run docs:check` and `node --test scripts/docs.test.cjs`.
3. Report the commands actually run and their results, including failures or anything not run and why.
4. When examples, command output or real-project behaviour are involved, distinguish "run on a synthetic fixture" from
   "verified on a real project".

## 6. Documentation sync

Use the "Code change → documentation checklist" in [documentation-policy.md](maintainer/documentation-policy.md).
Documentation serves the product: update the docs the change actually affects, and do not update unrelated docs to
keep them looking in sync.

- put the required documentation updates in the same commit as the code;
- when user docs change, update the English source and its Chinese counterpart together: the root README's
  `README.zh-CN.md` or the manual's `docs/manual/zh-CN/` translation; package READMEs are English only;
- maintainer docs (`docs/maintainer/`) are Chinese; agent docs are English;
- when no documentation change is needed, say why in one line in the commit message or the Maintainer Change Brief;
- run `npm run docs:check` when docs changed so links, the version table, manual chapters, the MCP tool list and
  version pins still agree.

## 7. Final report

Keep the final reply concise: lead with the conclusion and result, then the evidence. Besides the usual summary, an
important task must include the Maintainer Change Brief below. Small tasks (a typo, a one-line doc fix) may have a
short note only.

### Maintainer Change Brief

```markdown
## Maintainer Change Brief

- **User problem**: what actual problem this solves; who meets it.
- **Design decision**: what approach was chosen and why; which alternatives were considered and rejected.
- **Behaviour change**: what users or agents can observe (commands, output, exit codes, MCP answers, config behaviour).
- **Affected packages**: which packages were changed or indirectly affected; whether release order matters.
- **Public contract**: whether CLI, MCP, config or output structures changed; where the CHANGELOG entry is.
- **Safety impact**: whether read boundaries, write paths, error handling or data safety changed.
- **Verification evidence**: commands actually run and their results; what the tests cover; the evidence level
  (unit/integration/synthetic fixture/real project).
- **Limits and risks**: remaining boundaries, unverified assumptions, possible follow-up work.
- **Documentation**: which docs were updated; why any were not.
- **Decisions for the maintainer**: product trade-offs, scope or release matters needing confirmation; write "none"
  when there are none.
```

Example (illustrating the granularity only, not a real change):

> **User problem**: the maintainer cannot tell whether a feature has real-project evidence. **Design decision**: add
> an evidence table instead of patching the roadmap entry by entry, because the roadmap is a status summary.
> **Verification evidence**: `npm run docs:check` passes; the documentation checks are tested on synthetic fixtures
> only, not on a real project. **Documentation**: added maintainer documentation; user manual unchanged because user
> behaviour did not change. **Decisions for the maintainer**: whether to add evidence levels to the release checklist.

## 8. Layered rules

- The root `AGENTS.md` holds the global baseline; `docs/AGENT_PROTOCOL.md` holds the workflow; the
  [documentation policy](maintainer/documentation-policy.md) holds the documentation rules.
- When a folder needs more specific constraints, place a local `AGENTS.md` there. It adds rules for that scope,
  does not repeat global content and does not relax global limits.
- Changes to the rules themselves are documentation changes: explain the motivation in the commit and update the
  documents and checks that reference them.
