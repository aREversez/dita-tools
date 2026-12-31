# dita-tools

[![CI](https://github.com/aREversez/dita-tools/actions/workflows/ci.yml/badge.svg)](https://github.com/aREversez/dita-tools/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/aREversez/dita-tools)](LICENSE)
![Node](https://img.shields.io/node/v/dita-check)

**English** | [简体中文](README.zh-CN.md)

**A developer toolkit for working with DITA projects.**

Check a project in CI, let an AI agent inspect it, repair it, rename things in it safely, or pull its text out for
terminology and translation work. The tools share one way of loading and changing a project, so they agree with each
other about what a project contains. They are built on
[`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core), run on Node 20 or later and need no editor.

For a longer, task-oriented walk through every tool, see the [user manual](docs/manual/README.md).

## Which tool do I need?

| I want to | Use |
| --- | --- |
| Fail CI on broken references, undefined keys, duplicate IDs or forbidden terms | [`dita-check`](packages/dita-check) |
| Repair broken links, or rename and move files without breaking them | [`dita-fix`](packages/dita-fix) |
| Let an AI agent inspect and change a DITA project | [`dita-mcp`](packages/dita-mcp) |
| Find where something is said, or cut the text into chunks for retrieval | [`dita-search`](packages/dita-search) |
| Get the text out for terminology or translation work | [`dita-text`](packages/dita-text) |
| Pair two language versions for a translation memory | [`dita-corpus`](packages/dita-corpus) |

## What the tools do not do

| Job | Tool | What it does | What it does not replace |
| --- | --- | --- | --- |
| Check a project before a build | `dita-check` | References, keys, duplicate ids, forbidden terms in the sources | Schema validation and the build itself (DITA-OT, a RELAX NG validator); translation checks |
| Repair and rename | `dita-fix` | Repoints a reference when one file of that name exists; rewrites references on a rename | Fixing undefined keys or ids; choosing between candidates; version control |
| Let an agent work | `dita-mcp` | Answers questions about the project; writes only with `--allow-write` | Your review of what it changes; validation |
| Find text | `dita-search` | Keyword search and chunks | Search by meaning; an index server |
| Extract text | `dita-text` | Blocks of text from topics | The titles a map holds; text inside images |
| Pair two languages | `dita-corpus` | Pairs blocks by `@id` or position and lists the rest | Sentence alignment, TMX output, judging the translation |

The limits of each are in its package README.

## How the tools are used

The tools are small on their own, and they are meant to be picked up for a job you already have: a broken link found
in review, a topic that has to move, a translator asking for a bilingual corpus, a term everyone writes differently.
Each section below starts from such a job and shows the command and what it prints. They use one small project:

```
acme-docs/
  dita-check.json          # one config the tools share
  terms.json               # house style rules
  maps/guide.ditamap
  topics/welcome.dita
  topics/setup/installation.dita
```

### One config, every tool (optional)

A config file is not required: every command takes `--map` and the other options on its own. Putting a
`dita-check.json` in the project folder is how you stop repeating them. Everything reads the same file, so a CI job,
an edit in your editor and an AI agent look at the same project, the same maps and the same DITAVAL.

```json
{
  "root": ".",
  "maps": ["maps/guide.ditamap"],
  "terms": ["terms.json"],
  "orphans": { "ignore": ["templates"] }
}
```

`root` is what may be read and written (the repository is used when it is left out), `maps` is where a crawl starts,
`terms` is the house style list, and `orphans` also looks for topics no map reaches. The commands below assume this
file is present; without it, pass `--map maps/guide.ditamap` (and `--root` when needed) on each call.

### Fail the build on a broken map

`dita-check` is the CI gate. It starts from the maps and follows every reference, key and conref, and exits non-zero
when something is broken:

```
dita-check
```

```
topics/welcome.dita:6: warning: Use "click" instead of "click on" [terminology]
topics/welcome.dita:7: error: Referenced topic not found: installation.dita [missing-reference]
topics/welcome.dita:7: warning: Link target is not referenced in any map: installation.dita [unreferenced-link]
3 issues: 1 error, 2 warnings
note: 1 finding is a broken file reference that dita-fix links may be able to repair
  see what it would change: dita-fix links   (--write makes the changes)
checked: 3 DITA files, starting from 1 map
...
```

- **Exit codes:** `0` clean, `1` issues at or above the failing severity, `2` the tool could not run (a wrong path, a
  bad config). `--format github` and `--format gitlab` annotate a pull request or fill a Code Quality report; see
  [dita-check](packages/dita-check#in-ci) for the workflow snippets.
- **An existing project:** record today's issues once and fail only on new ones. The baseline is a file you commit,
  so an old issue that stays old does not block the team.

  ```
  dita-check --baseline dita-check-baseline.json --update-baseline   # once
  dita-check --baseline dita-check-baseline.json                     # in CI from then on
  ```

- **House style:** `terms.json` holds the words the project has retired, per language, with the replacement to use:

  ```json
  [
    { "lang": "en", "forbidden": ["click on"], "use": "click" },
    { "lang": "zh", "forbidden": ["登陆"], "use": "登录", "allow": ["登陆舰"] }
  ]
  ```

  It reads the text as a reader meets it (keys filled in, reused content counted once, code blocks and option names
  left alone), so a rule fails the build only on prose.

### Repair broken links instead of hunting them by hand

When a topic was moved or a file was renamed and the map was not updated, `dita-fix links` finds the missing files in
the project and rewrites the references. It shows its plan and writes nothing until you pass `--write`:

```
dita-fix links
```

```
3 files read; 1 reference to 1 missing file.

Would repair 1 missing file, 1 reference:
  topics/installation.dita -> topics/setup/installation.dita  (1 reference)

Edits:
  topics/welcome.dita:7:24  installation.dita -> setup/installation.dita

Dry run: nothing was written. Run again with --write to apply.
```

It repairs a reference only when there is exactly one file of that name; several candidates, a name that differs only
in case, or a name that is gone are listed for a person (exit code `1`). `--write` applies the plan, and
`dita-check` can turn green again:

```
dita-fix links --write
```

The edits are minimal: only the reference text changes, the rest of the file stays byte for byte. A file that changed
since it was read is refused, and a failed write is rolled back.

### Move or rename a file or folder without breaking anything

`dita-fix rename` does the move and rewrites every reference to the old path, including `keydef`, `xref` and `conref`,
and the relative references inside the moved file:

```
dita-fix rename topics/setup/installation.dita topics/installation.dita
```

```
Would rename file topics/setup/installation.dita -> topics/installation.dita
3 files read; 3 references in 2 files to rewrite.

Edits:
  maps/guide.ditamap:11:19  ../topics/setup/installation.dita -> ../topics/installation.dita
  topics/welcome.dita:7:24  setup/installation.dita -> installation.dita
  topics/welcome.dita:8:16  setup/installation.dita#installation/warn -> installation.dita#installation/warn

Dry run: nothing was written. Run again with --write to apply.
```

It refuses to overwrite an existing target, and warns when `dita-check.json` or a baseline still names the old path.
A file that the named maps do not reach and that would keep pointing at the old path is named in a warning, so the
move does not silently break a second bookmap or a translation. Add `--write` to apply.

### Let an AI agent work in the project

`dita-mcp` is an MCP server. Add it to the client's configuration and the agent can ask the project itself instead of
grepping XML:

```json
{
  "mcpServers": {
    "dita": {
      "command": "npx",
      "args": ["-y", "dita-mcp"]
    }
  }
}
```

It can check the project, show what uses a file before deleting it, explain what a key means in a given map, outline
a map, find text as readers see it, and preview a rename or a link repair as exact text edits. Every tool is
read-only by default. To let the agent also apply a rename or a link repair, start it with `--allow-write --root
/path/to/project`: the agent must take a preview and send back its digest, and the server refuses if anything changed
in between. It reads the same `dita-check.json`, so its `check` tool looks at the same maps, DITAVAL files and check switches as
CI. It does not run the terminology check or the search for orphan files, and it does not apply the baseline or
`failOn`; run `dita-check` for those.

### Build a translation memory or a bilingual corpus

`dita-text` turns a project into a JSON Lines feed, one record per block of text with its file, line, element and
language. Keys are filled in, reused content is reported once where it is written, and code blocks are left out:

```
dita-text --out feed.jsonl
```

```jsonl
{"format":"dita-text","version":1}
{"file":"topics/setup/installation.dita","line":4,"element":"title","lang":"en-US","text":"Setting up Acme Solver","keys":["product"]}
{"file":"topics/setup/installation.dita","line":6,"element":"p","id":"warn","lang":"en-US","text":"Do not remove the cover while the device is on."}
{"file":"topics/welcome.dita","line":4,"element":"title","lang":"en-US","text":"Welcome to Acme Solver","keys":["product"]}
{"file":"topics/welcome.dita","line":6,"element":"p","lang":"en-US","text":"Click on Start to open the application."}
```

That feed is what the term check reads, and the input of `dita-corpus`, which pairs two language versions for a
translation memory: files by path, blocks by id or position only where the evidence is exact, everything else left in
a CSV report with the reason. It never guesses a pair:

```
dita-corpus --src-map en/guide.ditamap --src-root en --src-lang en-US \
            --tgt-map zh/guide.ditamap --tgt-root zh --tgt-lang zh-CN \
            --out pairs.jsonl --report unmatched.csv
```

`pairs.jsonl` is a scored, flag-carrying pairs feed that [`laelaps`](https://github.com/aREversez/laelaps) turns into
TMX, SDLTM or CSV; nothing here embeds a model or calls Python.

### Search the docs, or feed a retrieval system

`dita-search` searches the text as a reader meets it: keys filled in, conrefs expanded in place, DITAVAL applied,
English and Chinese. Each hit is a block with its file and line, the publication path that reaches it, and a note
when the text is reused:

```
dita-search query "click start"
```

```
topics/welcome.dita:6: Click on Start to open the application.
  Acme Solver User Guide > Welcome to Acme Solver
1 hit
```

```
dita-search query "cover"
```

```
topics/setup/installation.dita:6: Do not remove the cover while the device is on.
  Acme Solver User Guide > Setting up Acme Solver
topics/welcome.dita:8: Do not remove the cover while the device is on.  (written at topics/setup/installation.dita:6)
  Acme Solver User Guide > Welcome to Acme Solver
2 hits
```

Chinese queries work too: `dita-search query 工作区权限` matches on characters, and `"同步失败"` in quotes requires the
exact string. A saved index answers without reading the project — build it again after editing:

```
dita-search index --out search-index.json
dita-search query installer --index search-index.json
```

For a retrieval system (embeddings, a vector store, an answer engine), `dita-search chunks` cuts the text at section
and block boundaries into JSON Lines with stable ids, heading paths and language, so embeddings stay outside the
toolkit:

```
dita-search chunks --out chunks.jsonl
```

## Tools

| Package | What it does | npm |
| --- | --- | --- |
| [`dita-check`](packages/dita-check) | Fails a build when a DITA map has broken references, undefined keys or duplicate IDs, and can check a project's own list of forbidden terms. | [![npm](https://img.shields.io/npm/v/dita-check)](https://www.npmjs.com/package/dita-check) |
| [`dita-fix`](packages/dita-fix) | Repairs a project: points broken references at the file that exists, and renames or moves a file or folder with every reference to it. Shows what it would change unless told to `--write`. | [![npm](https://img.shields.io/npm/v/dita-fix)](https://www.npmjs.com/package/dita-fix) |
| [`dita-mcp`](packages/dita-mcp) | An MCP server that answers an AI agent's questions about a DITA project: what is broken, what uses a file, what a key means, what a rename would change, and where a phrase is said. | [![npm](https://img.shields.io/npm/v/dita-mcp)](https://www.npmjs.com/package/dita-mcp) |
| [`dita-text`](packages/dita-text) | Prints the text of a DITA project as JSON Lines, one record per block of text with its file, line, element and language: reused content once where it is written, keys filled in, code blocks left out. The feed for terminology checks, translation-memory reports and corpora. | [![npm](https://img.shields.io/npm/v/dita-text)](https://www.npmjs.com/package/dita-text) |
| [`dita-corpus`](packages/dita-corpus) | Pairs the text of two language versions of a project, for a translation memory: files by path, blocks by id where both sides have the same one, by position where both have the same elements in the same order, and everything else listed with its reason. Writes the pairs as JSON Lines and the rest as a CSV report. | [![npm](https://img.shields.io/npm/v/dita-corpus)](https://www.npmjs.com/package/dita-corpus) |
| [`dita-search`](packages/dita-search) | Keyword search over the text of a project as a reader meets it: conrefs and keys filled in, DITAVAL applied, English and Chinese words. Every hit is a block with its file and line, and says where reused text is written. Queries a project directly or a saved index, and cuts the text into chunks (JSON Lines) for a retrieval system. | [![npm](https://img.shields.io/npm/v/dita-search)](https://www.npmjs.com/package/dita-search) |

Each package's README has the full options, output formats, limits and a troubleshooting table.

## Libraries

These are not commands. They hold what the tools above have in common, and they are published so that the tools can
depend on them.

| Package | What it does | npm |
| --- | --- | --- |
| [`dita-project`](packages/dita-project) | What the tools share to load a project (the root, the read boundary, DITAVAL, paths and file-name case) and what `dita-check` and `dita-mcp` share to check one. | [![npm](https://img.shields.io/npm/v/dita-project)](https://www.npmjs.com/package/dita-project) |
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
dita-project   <-  dita-check, dita-text, dita-fix, dita-mcp      (load and check a project)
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
first; `dita-refactor` comes before `dita-fix` and `dita-mcp`, `dita-text` before `dita-check`, `dita-corpus` and
`dita-search`, and
`dita-search` before `dita-mcp`. Versions and changelogs live with each
package, and the badges above always show what is on npm.

### Moving to a new release of `@dita-viewer/core`

Every package pins `@dita-viewer/core` to one exact version, so that what a package was tested with is what it is published with. To move all of them at once:

```
npm run bump-core -- 1.9.0
npm run verify
```

The script rewrites the pin in each `packages/*/package.json` (only the version changes; a range such as `^1.6.0` is refused) and then lets npm bring `package-lock.json` up to date, so the resolved URL and the integrity hash come from the registry. `--dry-run` only prints what would change; `--no-lock` leaves the lockfile alone (for when you are offline). Each package still gets its own CHANGELOG line and release.

### Releasing

Raise the versions and pins, date the changelog entries, and update the roadmap's version table and status text; the
[documentation policy](docs/maintainer/documentation-policy.md) lists the rest of the documentation to check. Commit
and push, then, from that commit:

```
npm run release -- --dry-run
npm run release
```

It finds the package versions that are not on npm, pushes one tag for each, and waits for a package to be published before it tags one that depends on it. It checks everything first and pushes nothing if a check fails; one check refuses a package that depends on a published version whose `src` has changed since its tag, so give that dependency a new version too. After a failed or slow release workflow, rerun the workflow on GitHub and run the command again.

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
