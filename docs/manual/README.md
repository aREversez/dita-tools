English | [简体中文](zh-CN/README.md)

# dita-tools user manual

This manual explains how to use the tools in this repository on a real DITA project: what each tool is for, when to
reach for it, what it changes, and what to do when it says no.

The [root README](../../README.md) is the short tour and the catalogue. Each package's README is the reference for its
options and error messages. This manual sits between the two: it is task-oriented, and goes deeper than the README
without repeating every option.

## The idea in one paragraph

A DITA project is more than a folder of XML files. A map states which topics make up a publication, what keys mean,
and what a DITAVAL filters out; topics reuse each other with `conref` and refer to each other with `href`, `keyref`
and `conkeyref`. Every tool here starts from a map and follows those links, so it sees the same project a DITA build
would see. Reading a project lives in one place (`dita-text` and `dita-project`) and changing it in one place
(`dita-refactor`), which is why the command line and the AI agent always agree on the result.

## What the tools do not do

| Job | Tool | What it does | What it does not replace |
| --- | --- | --- | --- |
| Check a project before a build | `dita-check` | References, keys, duplicate ids, forbidden terms in the sources | Schema validation and the build itself (DITA-OT, a RELAX NG validator); translation checks |
| Repair and rename | `dita-fix` | Repoints a reference when one file of that name exists; rewrites references on a rename | Fixing undefined keys or ids; choosing between candidates; version control |
| Let an agent work | `dita-mcp` | Answers questions about the project; writes only with `--allow-write` | Your review of what it changes; validation |
| Find text | `dita-search` | Keyword search and chunks | Search by meaning; an index server |
| Extract text | `dita-text` | Blocks of text from topics | The titles a map holds; text inside images |
| Pair two languages | `dita-corpus` | Pairs blocks by `@id` or position and lists the rest | Sentence alignment, TMX output, judging the translation |

The limits of each are in its [package README](../../README.md#tools).

## Chapters

| Chapter | What it covers |
| --- | --- |
| [Getting started](01-getting-started.md) | Run the tools without installing anything, and fix a broken map in five minutes. |
| [Projects, roots and configuration](02-projects-and-config.md) | The read root, maps, DITAVALs, keys, and the `dita-check.json` file every tool understands. |
| [Checking a project in CI](03-ci-checks.md) | What `dita-check` reports, baselines, terminology rules, orphans and CI formats. |
| [Repairing links and renaming files](04-repair-and-rename.md) | `dita-fix links` and `dita-fix rename`: when they repair, when they ask, and what they write. |
| [Working with an AI agent](05-ai-agent.md) | Connecting `dita-mcp`, which tool answers which question, and the opt-in write path. |
| [Text, terminology and translation](06-text-and-translation.md) | The text feed (`dita-text`) and pairing two languages into a translation memory (`dita-corpus`). |
| [Search and retrieval chunks](07-search-and-chunks.md) | Querying a project as a reader sees it, saved indexes and `dita-search chunks`. |
| [Troubleshooting and glossary](08-troubleshooting.md) | Exit codes, common errors across tools, and the terms used in this manual. |

## Where to start

- **You mostly work in an IDE with an AI assistant:** start with
  [Let an agent do it](01-getting-started.md#let-an-agent-do-it) to set up read-only `dita-mcp` without a terminal.
- **First time here:** read [Getting started](01-getting-started.md), then
  [Projects, roots and configuration](02-projects-and-config.md).
- **You own CI for a docs repository:** [Checking a project in CI](03-ci-checks.md).
- **Someone broke the links again:** [Repairing links and renaming files](04-repair-and-rename.md).
- **You want an agent in the loop:** [Working with an AI agent](05-ai-agent.md).
- **Localization or content tooling:** [Text, terminology and translation](06-text-and-translation.md) and
  [Search and retrieval chunks](07-search-and-chunks.md).

## Conventions

- Commands are run from the project folder (the folder that holds `dita-check.json`, when the project has one).
- Paths printed by the tools are relative to the root and use `/` on every system.
- Where a package README documents an option in full, the manual links to it instead of copying the table.
- Version snippets and machine-specific paths are examples; pin the tool version you tested in CI.
