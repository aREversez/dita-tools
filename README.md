# dita-tools

Command line tools for DITA projects, built on [`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core).
They run on Node 20 or later and need no editor.

| Package | What it does | State |
| --- | --- | --- |
| [`dita-check`](packages/dita-check) | Fails a build when a DITA map has broken references, undefined keys or duplicate IDs. | 0.5.0 |
| [`dita-mcp`](packages/dita-mcp) | An MCP server that answers an AI agent's questions about a DITA project: what is broken, what uses a file, what a key means, what a rename would change. | 0.1.2 |
| [`dita-fix`](packages/dita-fix) | Repairs a project: points broken references at the file that exists, and renames or moves a file or folder with every reference to it. Shows what it would change unless told to `--write`. | 0.1.1 |
| [`dita-project`](packages/dita-project) | A library, not a command: what the four tools above share to load a project (the root, the read boundary, DITAVAL, paths, file-name case). | 0.1.0 (not yet released) |
| [`dita-refactor`](packages/dita-refactor) | A library, not a command: what `dita-fix` and `dita-mcp` share to change a project (the plan of a link repair or a rename, and the write of that plan inside the root, whole or not at all). | 0.1.0 (not yet released) |
| [`dita-text`](packages/dita-text) | Prints the text of a DITA project as JSON Lines, one record per block of text with its file, line, element and language: reused content once where it is written, keys filled in, code blocks left out. The feed for terminology checks, translation-memory reports and corpora. | 0.1.0 (not yet released) |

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
