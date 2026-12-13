# dita-tools

Command line tools for DITA projects, built on [`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core).
They run on Node 20 or later and need no editor.

| Package | What it does | State |
| --- | --- | --- |
| [`dita-check`](packages/dita-check) | Fails a build when a DITA map has broken references, undefined keys or duplicate IDs. | 0.3.0 |
| [`dita-mcp`](packages/dita-mcp) | An MCP server that answers an AI agent's questions about a DITA project: what is broken, what uses a file, what a key means, what a rename would change. | unreleased |

This repository holds one package per tool. Each package is built, tested and published on its own.
