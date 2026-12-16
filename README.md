# dita-tools

Command line tools for DITA projects, built on [`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core).
They run on Node 20 or later and need no editor.

| Package | What it does | State |
| --- | --- | --- |
| [`dita-check`](packages/dita-check) | Fails a build when a DITA map has broken references, undefined keys or duplicate IDs. | 0.5.0 |
| [`dita-mcp`](packages/dita-mcp) | An MCP server that answers an AI agent's questions about a DITA project: what is broken, what uses a file, what a key means, what a rename would change. | 0.1.2 |
| [`dita-fix`](packages/dita-fix) | Repairs a project: points broken references at the file that exists, and renames or moves a file or folder with every reference to it. Shows what it would change unless told to `--write`. | 0.1.1 |
| [`dita-project`](packages/dita-project) | A library, not a command: what the four tools above share to load a project (the root, the read boundary, DITAVAL, paths, file-name case). | 0.1.0 (not yet released) |
| [`dita-text`](packages/dita-text) | Prints the text of a DITA project as JSON Lines, one record per block of text with its file, line, element and language: reused content once where it is written, keys filled in, code blocks left out. The feed for terminology checks, translation-memory reports and corpora. | 0.1.0 (not yet released) |

This repository holds one package per tool. Each package is built, tested and published on its own; the four tools depend on `dita-project`, so it is published first.
