# dita-tools

[![CI](https://github.com/aREversez/dita-tools/actions/workflows/ci.yml/badge.svg)](https://github.com/aREversez/dita-tools/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/aREversez/dita-tools)](LICENSE)
![Node](https://img.shields.io/node/v/dita-check)

**A developer toolkit for working with DITA projects.**

Check a project in CI, let an AI agent inspect it, repair it, rename things in it safely, or pull its text out for
terminology and translation work. The tools share one way of loading and changing a project, so they agree with each
other about what a project contains. They are built on
[`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core), run on Node 20 or later and need no editor.

## Which tool do I need?

| I want to | Use |
| --- | --- |
| Fail CI on broken references, undefined keys, duplicate IDs or forbidden terms | [`dita-check`](packages/dita-check) |
| Repair broken links, or rename and move files without breaking them | [`dita-fix`](packages/dita-fix) |
| Let an AI agent inspect and change a DITA project | [`dita-mcp`](packages/dita-mcp) |
| Find where something is said, or cut the text into chunks for retrieval | [`dita-search`](packages/dita-search) |
| Get the text out for terminology or translation work | [`dita-text`](packages/dita-text) |
| Pair two language versions for a translation memory | [`dita-corpus`](packages/dita-corpus) |

## Tools

| Package | What it does | npm |
| --- | --- | --- |
| [`dita-check`](packages/dita-check) | Fails a build when a DITA map has broken references, undefined keys or duplicate IDs, and can check a project's own list of forbidden terms. | [![npm](https://img.shields.io/npm/v/dita-check)](https://www.npmjs.com/package/dita-check) |
| [`dita-fix`](packages/dita-fix) | Repairs a project: points broken references at the file that exists, and renames or moves a file or folder with every reference to it. Shows what it would change unless told to `--write`. | [![npm](https://img.shields.io/npm/v/dita-fix)](https://www.npmjs.com/package/dita-fix) |
| [`dita-mcp`](packages/dita-mcp) | An MCP server that answers an AI agent's questions about a DITA project: what is broken, what uses a file, what a key means, what a rename would change, and where a phrase is said. | [![npm](https://img.shields.io/npm/v/dita-mcp)](https://www.npmjs.com/package/dita-mcp) |
| [`dita-text`](packages/dita-text) | Prints the text of a DITA project as JSON Lines, one record per block of text with its file, line, element and language: reused content once where it is written, keys filled in, code blocks left out. The feed for terminology checks, translation-memory reports and corpora. | [![npm](https://img.shields.io/npm/v/dita-text)](https://www.npmjs.com/package/dita-text) |
| [`dita-corpus`](packages/dita-corpus) | Pairs the text of two language versions of a project, for a translation memory: files by path, blocks by id where both sides have the same one, by position where both have the same elements in the same order, and everything else listed with its reason. Writes the pairs as JSON Lines and the rest as a CSV report. | [![npm](https://img.shields.io/npm/v/dita-corpus)](https://www.npmjs.com/package/dita-corpus) |
| [`dita-search`](packages/dita-search) | Keyword search over the text of a project as a reader meets it: conrefs and keys filled in, DITAVAL applied, English and Chinese words. Every hit is a block with its file and line, and says where reused text is written. Queries a project directly or a saved index, and cuts the text into chunks (JSON Lines) for a retrieval system. | [![npm](https://img.shields.io/npm/v/dita-search)](https://www.npmjs.com/package/dita-search) |

## Libraries

These are not commands. They hold what the tools above have in common, and they are published so that the tools can
depend on them.

| Package | What it does | npm |
| --- | --- | --- |
| [`dita-project`](packages/dita-project) | What every tool shares to load a project: the root, the read boundary, DITAVAL, paths and file-name case. | [![npm](https://img.shields.io/npm/v/dita-project)](https://www.npmjs.com/package/dita-project) |
| [`dita-refactor`](packages/dita-refactor) | What `dita-fix` and `dita-mcp` share to change a project: the plan of a link repair or a rename, and the write of that plan inside the root, replacing each file atomically and putting earlier files back on failure. | [![npm](https://img.shields.io/npm/v/dita-refactor)](https://www.npmjs.com/package/dita-refactor) |

## Quick start

```
npx dita-check docs/guide.ditamap                       # fail the build on broken references
npx dita-fix links --map docs/guide.ditamap             # show the repairs; add --write to make them
npx dita-text --map docs/guide.ditamap --out feed.jsonl # the project's text, one JSON record per block
```

`dita-mcp` is started by an MCP client rather than from a prompt; see its [README](packages/dita-mcp) for the
configuration. Each package's README has the full options.

## How the packages fit together

```
dita-project   <-  dita-check, dita-text, dita-fix, dita-mcp      (load a project)
dita-project   <-  dita-refactor                                  (load what it changes)
dita-refactor  <-  dita-fix, dita-mcp                             (change a project)
dita-text      <-  dita-check, dita-corpus, dita-search           (the text of a project)
dita-search    <-  dita-mcp                                       (search in an agent's session)
```

Reading and changing a project each live in one place, so a repair written by `dita-fix` and the same repair written
by `dita-mcp --allow-write` leave the same project, byte for byte.

## Development

This repository holds one package per tool or library. Each package is built, tested and published on its own; the
`dita-check`, `dita-text`, `dita-fix`, `dita-mcp` and `dita-refactor` depend on `dita-project`, so it is published
first; `dita-refactor` comes before `dita-fix` and `dita-mcp`, `dita-text` before `dita-corpus` and `dita-search`, and
`dita-search` before `dita-mcp`. Versions and changelogs live with each
package, and the badges above always show what is on npm.

### Moving to a new release of `@dita-viewer/core`

Every package pins `@dita-viewer/core` to one exact version, so that what a package was tested with is what it is published with. To move all of them at once:

```
npm run bump-core -- 1.6.0
npm run verify
```

The script rewrites the pin in each `packages/*/package.json` (only the version changes; a range such as `^1.6.0` is refused) and then lets npm bring `package-lock.json` up to date, so the resolved URL and the integrity hash come from the registry. `--dry-run` only prints what would change; `--no-lock` leaves the lockfile alone (for when you are offline). Each package still gets its own CHANGELOG line and release.

### Releasing

Raise the versions and pins, date the changelog entries, commit and push. Then, from that commit:

```
npm run release -- --dry-run
npm run release
```

It finds the package versions that are not on npm, pushes one tag for each, and waits for a package to be published before it tags one that depends on it. It checks everything first and pushes nothing if a check fails. After a failed or slow release workflow, rerun the workflow on GitHub and run the command again.

### Building

`npm run build` runs `tsc -b` at the root. The order in which the packages are compiled is the `references` of each `tsconfig.json` (the four tools reference `dita-project`, and `dita-fix` and `dita-mcp` `dita-refactor`, which are composite projects), so a package builds what it needs first, whether it is built from the root or alone with `npm run build` inside its folder, and a package that did not change is skipped. When a package starts to depend on another one of the workspace, add the reference too; `scripts/build-graph.test.cjs` fails if the two differ.

### Checking the tarballs

`npm run check:pack` from the root packs every workspace package together and runs each package's `check:pack` with the tarballs of the workspace packages it depends on, so a dependency pinned to a version that is not on npm yet is installed from the workspace. CI runs it on Ubuntu before a tag is pushed. A release workflow still runs a single package's `check:pack` against the registry, which is what a user gets after a publish.

### Testing the tools against each other

Each package tests itself. `scripts/integration.test.cjs`, part of `npm test`, runs the built `dita-check`, `dita-text`, `dita-fix`, `dita-mcp`, `dita-corpus` and `dita-search` on one project and holds them to each other, which no package can do alone:

- a map that `dita-check.json` gives a DITAVAL is filtered by all four whether it is left to the config or named on the command line (relative, with a dot segment, absolute), and a DITAVAL given with the call wins;
- two maps with different DITAVALs are two publications: the one that sees content a DITAVAL leaves out does not hand it to the other;
- a key that two maps' DITAVALs define differently has each map's text in `dita-text`, `dita-search`, the `dita-mcp` `search` tool and `dita-corpus`;
- a repair of broken links, a rename of a file and a rename of a folder (with a file in it that no map reaches) written by `dita-fix` and by `dita-mcp --allow-write` leave the same project, byte for byte;
- every block that `dita-text` prints for a side is either in a pair of `dita-corpus` or counted as not paired, a DITAVAL given for one side is applied to that side only, and the pairs the command prints are the pairs its library makes of the two feeds;
- the hits that `dita-search` prints are the hits its library finds in the blocks that `dita-text` reads, a DITAVAL leaves text out of the index, and a saved index answers as the project does.

It reads what each tool says it saw, not how it says it, so a change of wording does not fail it. It needs the packages built, as `npm run verify` has them.

### Performance check

`npm run perf` makes a project from a fixed seed in a temporary folder (about 3000 topics in 50 maps, with keys, conrefs, cross references and a few broken ones; `scripts/perf/generate.cjs`), runs `dita-check`, `dita-text`, a dry run of `dita-fix links`, `dita-search index` and `query`, and `dita-corpus` on it (against a copy marked `zh-CN`), and checks what they report against what the generator wrote: files read, findings by category, text records, repairs and references left, blocks indexed, hits and pairs. It prints the time of each; the query time includes loading the saved index, and the corpus time includes reading both sides. The project is never committed. The packages must be built first (`npm run build`).

Time is printed and fails the run only above the generous budgets of `scripts/perf/budgets.json`, because a tight wall-clock limit fails on a busy runner and says nothing about the tool. The counts are what the run is for. Options after `--`: `--topics`, `--maps`, `--seed`, `--no-budget`, `--keep` (keep the project and print where it is).

It is not part of `npm test` or `npm run verify`, and not of the CI matrix: the workflow `Perf` is started by hand and runs on ubuntu only. `scripts/perf.test.cjs`, which is part of `npm test`, only checks that the generator is deterministic and that the runner agrees with the tools on a small project.
