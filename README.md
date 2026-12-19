# dita-tools

Command line tools for DITA projects, built on [`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core).
They run on Node 20 or later and need no editor.

| Package | What it does | State |
| --- | --- | --- |
| [`dita-check`](packages/dita-check) | Fails a build when a DITA map has broken references, undefined keys or duplicate IDs. | 0.6.0 |
| [`dita-mcp`](packages/dita-mcp) | An MCP server that answers an AI agent's questions about a DITA project: what is broken, what uses a file, what a key means, what a rename would change. | 0.2.0 |
| [`dita-fix`](packages/dita-fix) | Repairs a project: points broken references at the file that exists, and renames or moves a file or folder with every reference to it. Shows what it would change unless told to `--write`. | 0.2.0 |
| [`dita-project`](packages/dita-project) | A library, not a command: what the four tools above share to load a project (the root, the read boundary, DITAVAL, paths, file-name case). | 0.1.0 |
| [`dita-refactor`](packages/dita-refactor) | A library, not a command: what `dita-fix` and `dita-mcp` share to change a project (the plan of a link repair or a rename, and the write of that plan inside the root, whole or not at all). | 0.1.0 |
| [`dita-text`](packages/dita-text) | Prints the text of a DITA project as JSON Lines, one record per block of text with its file, line, element and language: reused content once where it is written, keys filled in, code blocks left out. The feed for terminology checks, translation-memory reports and corpora. | 0.1.0 |

This repository holds one package per tool. Each package is built, tested and published on its own; the four tools depend on `dita-project`, so it is published first; `dita-fix` and `dita-mcp` also depend on `dita-refactor`, which is published after `dita-project` and before them.

## Moving to a new release of `@dita-viewer/core`

Every package pins `@dita-viewer/core` to one exact version, so that what a package was tested with is what it is published with. To move all of them at once:

```
npm run bump-core -- 1.6.0
npm run verify
```

The script rewrites the pin in each `packages/*/package.json` (only the version changes; a range such as `^1.6.0` is refused) and then lets npm bring `package-lock.json` up to date, so the resolved URL and the integrity hash come from the registry. `--dry-run` only prints what would change; `--no-lock` leaves the lockfile alone (for when you are offline). Each package still gets its own CHANGELOG line and release.

## Building

`npm run build` runs `tsc -b` at the root. The order in which the packages are compiled is the `references` of each `tsconfig.json` (the four tools reference `dita-project`, and `dita-fix` and `dita-mcp` `dita-refactor`, which are composite projects), so a package builds what it needs first, whether it is built from the root or alone with `npm run build` inside its folder, and a package that did not change is skipped. When a package starts to depend on another one of the workspace, add the reference too; `scripts/build-graph.test.cjs` fails if the two differ.

## Testing the tools against each other

Each package tests itself. `scripts/integration.test.cjs`, part of `npm test`, runs the built `dita-check`, `dita-text`, `dita-fix` and `dita-mcp` on one project and holds them to each other, which no package can do alone:

- a map that `dita-check.json` gives a DITAVAL is filtered by all four whether it is left to the config or named on the command line (relative, with a dot segment, absolute), and a DITAVAL given with the call wins;
- two maps with different DITAVALs are two publications: the one that sees content a DITAVAL leaves out does not hand it to the other;
- a repair of broken links, a rename of a file and a rename of a folder (with a file in it that no map reaches) written by `dita-fix` and by `dita-mcp --allow-write` leave the same project, byte for byte.

It reads what each tool says it saw, not how it says it, so a change of wording does not fail it. It needs the packages built, as `npm run verify` has them.

## Performance check

`npm run perf` makes a project from a fixed seed in a temporary folder (about 3000 topics in 50 maps, with keys, conrefs, cross references and a few broken ones; `scripts/perf/generate.cjs`), runs `dita-check`, `dita-text` and a dry run of `dita-fix links` on it, and checks what they report against what the generator wrote: files read, findings by category, text records, repairs and references left. The project is never committed. The packages must be built first (`npm run build`).

Time is printed and fails the run only above the generous budgets of `scripts/perf/budgets.json`, because a tight wall-clock limit fails on a busy runner and says nothing about the tool. The counts are what the run is for. Options after `--`: `--topics`, `--maps`, `--seed`, `--no-budget`, `--keep` (keep the project and print where it is).

It is not part of `npm test` or `npm run verify`, and not of the CI matrix: the workflow `Perf` is started by hand and runs on ubuntu only. `scripts/perf.test.cjs`, which is part of `npm test`, only checks that the generator is deterministic and that the runner agrees with the tools on a small project.
