English | [简体中文](zh-CN/08-troubleshooting.md)

# Troubleshooting and glossary

This chapter collects the errors that cut across tools and the terms used in this manual. Each package README also
has its own troubleshooting table for its specific messages; `scripts/troubleshooting.test.cjs` keeps those tables in
sync with the code.

## Exit codes across tools

| Code | Meaning | Tools |
| --- | --- | --- |
| `0` | Done. For a check, nothing at or above the failing severity. | all |
| `1` | The project has problems: findings at or above the failing severity; broken references left needing a decision; a topic that could not be read. | all |
| `2` | The tool could not do its job: bad option, missing map, invalid config or baseline, path outside the root, maps in different repositories. Reason on stderr. | all |
| `3` | Text is not paired and `--fail-on-unmatched` was given. A read failure (`1`) wins over it. | `dita-corpus` |

In CI, treat `1` as "the project fails the check" and `2` as "the CI configuration is broken"; both fail the job, but
they point at different people.

## Symptoms and fixes

### Root and path problems

| You see | Why | What to do |
| --- | --- | --- |
| `no repository was found above the map` | Nothing named a root and there is no `.git`, so the root was taken from the map's folder and files the project names lie outside it. | Pass `--root` with the folder of the whole project (or set `root` in `dita-check.json`). |
| `is outside the root` | A map, DITAVAL or path is not below the root. | Widen the root or name a path inside it. |
| Files were refused / listed in `refused` | A reference points outside the root, or through a symlink that leaves it. | Widen the root; a symlink out of the project is always refused. |
| A relative map was not found in an MCP call | The server looked in the client's workspace folders, then its start folder. | Pass an absolute path or set `root`. |

### DITAVAL and publication problems

| You see | Why | What to do |
| --- | --- | --- |
| `not a DITAVAL file` | The file given as a DITAVAL has another root element. | Give the `.ditaval` file, whose root element is `<val>`. |
| `--ditaval applies to one map` | Several maps were named. | Give each map its own `ditaval` in `dita-check.json`. |
| `the maps use different DITAVAL files` | One crawl takes one DITAVAL; the tool builds on one crawl. | Split the call per DITAVAL, or use `check`/`project_diagnostics`, which handle groups. |
| A broken reference was not repaired by `links` | It sits in content the DITAVAL leaves out; `links` matches `dita-check` and does not look there. | Run `links` without the DITAVAL to repair those too. |
| `rename` warned the DITAVAL was not applied | Renames change the source of every build, so all references are rewritten. | Expected; nothing to do. |

### Keys, links and text problems

| You see | Why | What to do |
| --- | --- | --- |
| `does not match any key definition` / `filled in nothing` | No map that was read defines the key for this use; or a DITAVAL excludes the definition. | Start from the root map that defines the key and check no DITAVAL removes it. |
| A topic's text is missing from a feed or search | The topic is not reached by the maps; or the file is not UTF-8; or it is only referenced to reuse from. | Check `dita-check` (with `orphans`), save the file as UTF-8, or look for the text where it is reused. |
| A reused sentence is found in only one place in `dita-text` | By design: reused content is reported once where it is written. | Look at `reuse` in `dita-search` hits for the places a reader meets it. |
| `File could not be read` | A file the maps reach cannot be opened, so it was not checked and, with `orphans`, unreferenced topics were not looked for. | Give yourself read access to the file and run again. |
| `is not valid UTF-8` | The file is in GBK, UTF-16 or another encoding. | Save it as UTF-8 and change the `encoding` in its XML declaration to match. The tools never transcode. |

### Config file problems

| You see | Why | What to do |
| --- | --- | --- |
| Exit 2 naming a config key or check name | The config is read strictly; unknown keys, wrong types, empty `maps` or `terms` are errors. | Fix the key or value the message names. If a newer tool wrote a key, upgrade the older tool. |
| `includeRemote` refused | Web links are never tested and nothing reaches the network. | Remove it or set it to `false`. |
| An agent ignores an edited config | `dita-mcp` reads the config once at startup. | Restart the server. |

### Check, baseline and CI problems

| You see | Why | What to do |
| --- | --- | --- |
| `known issues` no longer occur | The baseline still lists issues that were fixed. | `dita-check --update-baseline` in the same commit as the fixes. |
| A renamed file's findings show as new | Baselines key on file path and are not rewritten by `dita-fix rename`. | Run `--update-baseline` after the rename; review the baseline diff. |
| Several known findings became new after an upgrade | A release changed what core reports, or a term message changed its `(N times)` count. | Run `--update-baseline` once and approve the diff deliberately. |
| A missing baseline is an error | A mistyped path must not make every old issue look new. | Fix the path or create the baseline with `--update-baseline`. |
| `orphan-scan-incomplete` | A folder could not be read, so its topics were not checked for being unreferenced. | Grant read access or list the folder in `orphans.ignore`. |

### Write-path problems

| You see | Why | What to do |
| --- | --- | --- |
| `--allow-write needs a limit` | Writing was enabled with no `--root` and no `root` in `dita-check.json`. | Add `--root <dir>` to the server arguments. |
| `changed since the preview` | A file or the plan is no longer what the digest was made from. | Preview again, read the new plan, then apply. |
| `there is nothing to repair now` | The broken links the preview showed are gone. | Run `links_preview` to confirm; nothing to do. |
| `not reached by the maps of this run` | A file outside these maps could not be checked for references to what moves. | Make it UTF-8, or update it by hand; or include the maps that reach it. |
| `lies outside the root and was not read` | A map names a file outside the root, for example through a symbolic link that leads out of it. Nothing outside the root is read, so references there are not rewritten. | Widen the root, or move the file inside it. |
| A write failed halfway | Disk full, locked file, or a refused move. | Earlier files were put back; the error names any file that could not be restored or was changed by someone else. Review with version control. |

### Search and index problems

| You see | Why | What to do |
| --- | --- | --- |
| `build the index again` | The saved index was made by a format version the tool does not read. | Run `dita-search index` again. |
| A saved index misses a recent edit, with no message | `query --index` does not look at the sources. | Rebuild the index after editing. |
| `the index is incomplete` / `the chunks are incomplete` | At least one topic was not read; the `error:` lines name each one. | Fix those files and run again. |
| Chinese query misses an exact phrase | A bare query is cut by a dictionary; words may appear apart. | Put the phrase in quotes. |

## Recovering from a bad edit

- `dita-fix` and `dita-mcp` write minimal edits and keep the rest of the file byte for byte, so the diff in version
  control shows exactly what changed.
- A failed write restores the files already written. A process killed between files can leave part of a plan applied
  and a temporary sibling file; review the diff, delete stray temporary siblings if present, and rerun the command on
  what remains.
- Renamed files and folders are not moved back automatically; use your version control to revert the rename and its
  edits together.

## Glossary

| Term | Meaning in this manual |
| --- | --- |
| **Block** | A unit of text: a paragraph, title, list item, table cell, note, step command, etc. The unit of `dita-text` records, search hits and chunks. |
| **Baseline** | A committed file recording known `dita-check` findings, so only new ones fail the build. |
| **Breadcrumb / publication path** | The navigation path from a map's title through headings to a topic or section, as in `Guide > Saving > Procedure`. A topic published in two places has several. |
| **Crawl** | Reading the project from starting maps along references, keys and conrefs, under one DITAVAL and one root. |
| **DITAVAL** | A DITA filter file (`.ditaval`) selecting what a publication keeps or excludes. |
| **Key / key space** | A named value or link defined in a map and referenced by `keyref`/`conkeyref`; its meaning is per map (and key scope). |
| **Orphan** | A `.dita` file no map reaches. |
| **Plan digest** | A SHA-256 digest of a complete repair or rename plan and its source snapshots, used by `dita-mcp`'s apply tools to refuse stale writes. |
| **Publication** | The content a build produces from one map with its DITAVAL. Two maps with different DITAVALs are two publications. |
| **Read root** | The folder boundary inside which tools may read (and, when writing is enabled, write). |
| **Stale-file check** | Refusing to write a file that changed since the tool read it, so concurrent edits are never overwritten. |

## More information

- Root README: [English](../../README.md) | [简体中文](../../README.zh-CN.md) — overview, catalogue and quick start.
- Package READMEs, with full options and their own troubleshooting tables:
  [dita-check](../../packages/dita-check/README.md), [dita-fix](../../packages/dita-fix/README.md),
  [dita-mcp](../../packages/dita-mcp/README.md), [dita-text](../../packages/dita-text/README.md),
  [dita-corpus](../../packages/dita-corpus/README.md), [dita-search](../../packages/dita-search/README.md),
  [dita-project](../../packages/dita-project/README.md), [dita-refactor](../../packages/dita-refactor/README.md).
- Design plans for search, the bilingual corpus and the terminology check live in `docs/plans/`: `search-plan.md`,
  `bilingual-corpus-plan.md`, `terminology-plan.md`.
