# AGENTS.md

This file holds the basic rules for AI agents working in this repository. The detailed workflow is in
[docs/AGENT_PROTOCOL.md](docs/AGENT_PROTOCOL.md); documentation ownership and update rules are in
[docs/maintainer/documentation-policy.md](docs/maintainer/documentation-policy.md). A more specific `AGENTS.md` in a
folder adds to these rules and must not relax them.

## Read first

- Always: this file.
- When a task changes behaviour, spans packages or updates docs: [docs/AGENT_PROTOCOL.md](docs/AGENT_PROTOCOL.md) and
  [docs/roadmap.md](docs/roadmap.md).
- Documentation work: the documentation policy linked above.
- A package: `packages/<name>/README.md`, `CHANGELOG.md`, `RELEASING.md`, and the related source and tests.
- Design history: `docs/plans/*-plan.md` and `docs/acceptance-runbook.md` (dated snapshots, not current facts; verify them
  against the code).

Trivial edits (a typo, a one-line test tweak) need only this file and the files they touch; read the protocol, roadmap
and other documents when the task calls for them.

## Rules

1. **Make only the changes the task asks for.** Do not refactor, add features, add packages, or add unnecessary
   dependencies along the way.
2. **Read before editing.** Check the related source, tests, CI and docs first. Facts come from the current code;
   state clearly what is verified and what is inferred.
3. **Assess cross-package impact first.** `dita-project`, `dita-refactor` and `dita-text` are shared layers; check
   the packages that depend on them, the release order and the contract tests (protocol section 3).
4. **Behaviour changes need tests.** A test must fail without the change. Never report a synthetic fixture result as
   a real-project result.
5. **Update only the docs the change calls for, in the same commit.** Follow the sync table in
   [documentation-policy.md](docs/maintainer/documentation-policy.md): user-visible changes get a CHANGELOG entry and
   the related README/manual; internal refactors need tests; real-project bug fixes get tests and a short record;
   releases update versions; architecture changes update maintainer docs. Do not sync unrelated docs to keep them
   looking aligned; if no doc change is needed, say why.
6. **Keep public contracts consistent.** Changes to CLI options, output formats, exit codes, MCP tools and schemas,
   or `dita-check.json` keys need a CHANGELOG entry and matching documentation.
7. **Update the roadmap on state changes.** Change the status prose together with the version table, not only the
   table.
8. **Do not do these without the maintainer's permission:** publish to npm, raise versions, push, force-push, rewrite
   history, delete unrelated files.
9. **Report verification honestly.** Report only commands actually run and their results; name anything that was not
   run or failed.
10. **Language:** user docs are English source; the root README also has `README.zh-CN.md` and the user manual has a
    Chinese translation under `docs/manual/zh-CN/`, while package READMEs are English only; maintainer docs under
    `docs/maintainer/` are Chinese; agent docs and other repository docs are English; code comments follow the
    existing language of the file.

## When done

After an important task, include a Maintainer Change Brief in the final reply (template in
[docs/AGENT_PROTOCOL.md](docs/AGENT_PROTOCOL.md#maintainer-change-brief)) covering the problem, design decision,
behaviour change, affected packages, public contract, safety impact, verification evidence, limits, documentation
updates, and decisions for the maintainer.
