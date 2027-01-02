# Changelog

All notable changes to `dita-mcp`.

## 0.19.0 - 2027-01-02

### Output

- `check` and `project_diagnostics` run core's `runCheckSet` (`@dita-viewer/core` 1.13.0), the same run the
  editor and `dita-check` use; the findings and their order are the same. One deliberate change in
  `project_diagnostics`: a UTF-16 map or topic is now decoded and checked (its findings are reported, and a
  `non-utf8-file` warning names it), where before it failed the XML parse. Files that are there and cannot be
  read stay a list and warnings, not findings.

### Changed

- `dita-check.json` accepts the optional `profiling` key (see `dita-check`'s changelog); `check` and
  `project_diagnostics` pass it to the profiling checks.
- `dita-project` 0.8.0, `dita-refactor` 0.8.5 and `dita-search` 0.7.0 (see their changelogs). `dita-project`
  delegates the shared check layer to core.

## 0.18.0 - 2027-01-01

### Output

- `check` and `project_diagnostics` use `@dita-viewer/core` 1.12.0, `dita-project` 0.7.1, `dita-refactor` 0.8.4 and
  `dita-search` 0.6.0: the `invalid-id-reference` finding for a keyref element absent from the key's topic (also
  without a topic id in the key's `href`), the `conref-cycle` finding from every member of a range that loops back
  into it, and a glossary entry's `glossterm` as `topicTitle` come from core. `search` reads the glossary and
  `key/elementid` text the feed now fills in.

## 0.17.0 - 2026-12-31

### Changed

- `check` and `project_diagnostics` use `@dita-viewer/core` 1.11.0, `dita-project` 0.7.0, `dita-refactor` 0.8.3 and
  `dita-search` 0.5.4: the `conkeyref` address, `longdescref`, content reference loop and `non-utf8-file` rules come
  from core, with the same findings as before. With `checkNonDita` off, a `conkeyref` address is no longer reported,
  as a direct `conref` address is not. `RunOutcome.notUtf8` and `encodingFinding` are removed.

## 0.16.0 - 2026-12-31

### Output

- `check` and `project_diagnostics` use `@dita-viewer/core` 1.10.0, `dita-project` 0.6.1, `dita-refactor` 0.8.2 and
  `dita-search` 0.5.3: a link to a topic that only a DITAVAL-excluded `reltable` row names is an `unreferenced-link`
  whose message says no map references it instead of that the profiling filters removed it.

## 0.15.0 - 2026-12-31

### Added

- `unreferenced` answers with `referencedOutsideDita`, a page of `{ file, referencedBy }` entries: files no map
  reaches that a CSS `url()`, an Oxygen `.opt` resource (`href`/`src`) or an HTML `href`/`src` under the root names,
  with the files that name them. The scan respects `excludeFolders`, resolves relative paths against the file that
  writes them and decodes percent-escapes.

### Fixed

- `unreferenced` no longer lists a published asset that only a CSS, `.opt` or HTML file under the root references as
  deletable; it is listed in `referencedOutsideDita` instead.
- A server started without a config now finds the `dita-check.json` of the only project in a subfolder when a call
  names an aggregation root and no map, instead of failing with `no map`. When several subprojects have configs, the
  `no map` error lists their `dita-check.json` paths rather than picking one.

### Changed

- `check` and `project_diagnostics` use `@dita-viewer/core` 1.9.0, `dita-project` 0.6.0, `dita-refactor` 0.8.1 and
  `dita-search` 0.5.2: content reference loops are reported by core's rule (the same `conref-cycle` findings), and an
  `unreferenced-link` whose target a DITAVAL removed from the maps says the profiling filters removed it.

## 0.14.0 - 2026-12-29

### Fixed

- A server started without a config no longer ignores the `dita-check.json` of the project a call names, so `search`
  and the other tools apply its DITAVAL files, maps and checks as the command line does. A wrong config file in that
  project is now a tool error. The config is also looked for at the wider root `fitRoot` gives a map in a subfolder
  outside a repository, so a project with `maps/` beside `topics/` finds the `dita-check.json` at its root.
- The rename tools no longer read a `baseline` in `dita-check.json` that lies outside the root; before, a config found
  for a call could make `rename_preview` and `rename_apply` read a file outside `--root`.

### Added

- `search` answers with `config` (the file in effect, or `null`) and `filters` (the DITAVAL of each map, or `null`).

## 0.13.0 - 2026-12-28

### Fixed

- `links_preview` and `links_apply` no longer report a `conrefend` beside a `conkeyref` as a broken reference to the
  path written there (from `dita-refactor`; DITA 1.3 replaces its file and topic with the key's target).
- `rename_preview` and `links_preview` now warn about files outside the root that the maps name and that were not
  read, for example through a symbolic link that leaves the root (from `dita-refactor`); before, they were passed
  over without a warning.
- `check` and `project_diagnostics` now judge a `conref-cycle` per publication, so a key another map defines
  differently no longer hides a loop in the map that closes it (from `dita-project`).

### Changed

- `dita-project` 0.5.0, `dita-refactor` 0.8.0 and `dita-search` 0.5.1.

## 0.12.0 - 2026-12-27

### Fixed

- `check` and `project_diagnostics` now report a content reference loop as a `conref-cycle` error at each reference
  that closes it, as `dita-check` does; before, nothing was reported.
- `links_preview` and `links_apply` no longer repair a reference into a git submodule declared in `.gitmodules` by
  pointing it at a same-named file of this repository, including when the root is below the repository top. Such a
  reference is listed in `left` with `kind: 'submodule'` and its candidates (from `dita-refactor`).
- `check` and `project_diagnostics` no longer report a `conkeyref` with a `conrefend` as `invalid-conref-form`, nor a
  link to a key whose definition has an `href` (a web page or a mail address) as `link-key-without-target`.

### Changed

- The check rules now come from `dita-project`, shared with `dita-check`.

## 0.11.0 - 2026-12-25

### Fixed

- `check` lists files it could not read in `unreadable` and says so in `warnings`. Before, such a file gave no
  finding and no notice.
- Outside a repository, with no root named, maps under different DITAVAL files no longer fail with "a crawl takes
  one". The root is now worked out without a DITAVAL, so a reference a filter excludes can widen it too.
- `project_diagnostics` no longer lists as unreferenced the files of a map that was skipped or failed. When part of
  what the maps reach cannot be followed (a map that cannot be opened, a file that cannot be read or parsed, a DITA
  file outside the root), `inventory.unreferenced` is left out and `warnings` says why.
- The `unreferenced` call that `project_diagnostics` suggests now carries the filters the count was made with, so it
  lists the same files.

### Added

- Results about files carry their titles: `topicTitle` on the findings of `check` and the examples of
  `project_diagnostics`, on the entries of `where_used`, `refs_of`, `rename_preview` and `links_preview`, and a
  `topicTitles` map beside the list of `unreferenced`. The titles are those of the publication that was crawled (keys
  filled in, content references resolved, DITAVAL applied), except for `unreferenced`, whose files no map reaches.
- `project_diagnostics` has a `filters` section listing the `.ditaval` files found under the root by the project
  walk: count, up to twenty relative paths and a `complete` flag. It does not guess map-to-filter pairings and leaves configured
  pairs as they are.
- `project_diagnostics`, a read-only overview for an unfamiliar project: resolved root and config, configured and
  discovered maps, bounded project/reachable/unreferenced inventory, findings summarized by severity and category
  with up to five examples (one per category, the worst severity and then the most frequent first), refused and unreadable files, partial-analysis indicators, and next MCP tool suggestions.
  Works without a configured map; missing/broken map and DITAVAL entries are reported in `issues` instead of
  failing the call. Terminology is reported as not checked here. `check` and `project_diagnostics` share one
  internal analysis pass. With no root or map named anywhere, it looks at the client's workspace folder when there
  is exactly one.

### Changed

- `@dita-viewer/core` 1.8.0, `dita-project` 0.3.0, `dita-refactor` 0.6.2 and `dita-search` 0.4.1.

## 0.10.0 - 2026-12-24

### Added

- `search` hits carry `breadcrumbs`: every publication path that reaches the topic, one for each map and place in a map,
  from the map's title down to the topic (from `dita-search`).

### Changed

- `@dita-viewer/core` 1.7.0, `dita-project` 0.2.1, `dita-refactor` 0.6.1 and `dita-search` 0.4.0. A
  `resource-only` reference to a map now applies to the whole map, in what `check` reports and `search` finds.
- The description of the `check` tool says that it does not check terminology.

## 0.9.0 - 2026-12-24

### Fixed

- `rename_preview` and `rename_apply` warn when `dita-check.json` names the renamed file or folder, or one inside it,
  and say under which key, as `dita-fix rename` does. The config file is not rewritten.

### Changed

- `dita-refactor` 0.6.0.

## 0.8.0 - 2026-12-24

### Added

- Accepts `"terms"` in `dita-check.json`, used by `dita-check`'s terminology check, and checks its shape like the
  other readers of that file. Before, a config with it exited 2 as an unknown key.

### Fixed

- `rename_preview` and `rename_apply` warn when the baseline in `dita-check.json` lists findings under the renamed
  file or folder, which `dita-check` would report as new afterwards. `rename_apply` returns the warning in
  `warnings`; the baseline is not rewritten.

### Changed

- `dita-search` 0.3.0 and `dita-refactor` 0.5.0.

## 0.7.0 - 2026-12-23

### Changed

- **Breaking:** `--allow-write` needs `--root`, or a `root` in `dita-check.json`. Without either the server now exits
  with code 2 and says so; before, it started, and a call could change any project the server's user could write to.
  Add `--root <dir>` to the arguments of a client configuration that enables writing. Read-only use is unchanged.
- `check` warns of a map or topic that is not valid UTF-8 (`non-utf8-file`), as `dita-check` does.

## 0.6.0 - 2026-12-23

### Changed

- `dita-search` 0.2.0: `search` counts a Chinese or hyphenated word only where the word is, not its characters or parts
  scattered through a block, so the order of hits can change.
- `dita-refactor` 0.4.1: a rename that only changes the case of a long name no longer fails with `ENAMETOOLONG` where
  the file system ignores case.

## 0.5.0 - 2026-12-22

### Added

- `key_lookup` and `list_keys`: a definition has `text`, what a keyref to the key shows (the keyword, link text,
  navigation title or short description of its `<topicmeta>`), so a variable such as a product name is answered
  without opening the map. It is on the definition in effect only. A definition also has `keyref` when it redirects
  to another key.
- `map_outline`: an entry has `keys`, the keys the element defines.

### Changed

- `dita-refactor` 0.4.0: `rename_apply` and `links_apply` replace each file through a temporary sibling and a rename,
  so a failed or interrupted write leaves no file cut. A symbolic link is followed to its target while the link stays
  a link, a file the process cannot write is refused before anything is written, and a long file name near the file
  system limit can be written. Across files it is still not all or nothing: a process killed between two files can
  leave part of the plan applied.

## 0.4.0 - 2026-12-22

### Added

- `search`: keyword search over the text of the project as a reader meets it (conrefs and keys filled in, the DITAVAL
  applied, English and Chinese words), with `dita-search`. Each hit is a block with its file, line, topic, sections, a
  snippet and, for text a conref brought in, where it is written. The index is built on the first call and kept; it is
  built again when a `.dita`, `.xml`, `.ditamap`, `.bookmap` or `.ditaval` file under the root has changed in size or
  modification time, and the answer says when it was built. The server now offers ten read-only tools.
- A `search` hit with text keys supplied lists them in `keys`, and its `reuse` is the definition of the one that matched.

### Fixed

- `check` now applies the same additions as `dita-check`: a `conkeyref` whose element id the key target does not hold
  is reported as `invalid-id-reference`, a missing `@longdescref` / `<longdescref href>` file as `missing-resource`,
  and `duplicate-id` / `duplicate-key` only when one root map reaches both entries, so two maps of one run that are
  separate publications no longer report the same id or key.
- `rename_preview` now warns which files the maps of the run did not reach that hold references the rename would
  change (they are not rewritten), as `dita-fix rename` does, and when the search was cut short or could not read a
  file as UTF-8. Needs `dita-refactor` with `unscannedRenameWarnings`.
- A `dita-check.json` that starts with a byte order mark (PowerShell 5's `Out-File -Encoding utf8` and older editors
  write one) was refused with "Unexpected token" and a character that cannot be seen. The mark is now ignored, in the
  config of every tool.
- `rename_preview` of a rename to a place below a symbolic link that leads out of the root gave a `planDigest` for a
  rename that `rename_apply` could only refuse. It now says so in a warning and gives no digest, and `rename_apply`
  refuses before it writes anything. (Needs `dita-refactor` with `landsInside`.)
- `rename_apply` and `links_apply` write through `dita-refactor`, which no longer rewrites a file that is not UTF-8
  (a GBK or UTF-16 topic): the file keeps its bytes and the preview warns that it was not searched.

### Changed

- `@dita-viewer/core` 1.6.0, `dita-project` 0.2.0, `dita-refactor` 0.3.0 and `dita-search` 0.1.0.

## 0.3.0 - 2026-12-19

### Changed

- `dita-refactor` 0.2.0. When a folder of the project could not be read (a permission error, say), `links_preview` and
  `links_apply` list a name found once instead of repairing it, and do not apply a name that differs in case only
  either; a warning names the folders and the error codes. `rename_preview` warns that the relative references of the
  files in a folder inside a renamed folder that could not be read are not updated.
- `rename_preview` of a folder that holds a folder that cannot be read gives no `planDigest`, as before, and says why in
  the words of its other refusals ("img in the folder cannot be read (EACCES), so a digest of what moves cannot be
  made") and not with the raw error and an absolute path. `rename_apply` refuses it the same way.

## 0.2.0 - 2026-12-18

### Added

- `rename_apply` accepts a folder. The `planDigest` of `rename_preview` then covers every entry of the folder (the
  hash of each file, and each subfolder), so a file added, removed or changed after the preview is refused. The files
  a folder carries along are read for references of their own, relative to where they are, in the preview and in the
  apply. A folder that holds a symbolic link, or has more than 20000 entries, gets no `planDigest` and the warning says
  why; a target that already exists, or a folder moved into itself, is a warning with no digest in the preview and a
  refusal in the apply.
- `links_preview`, a read-only tool: the repair of references to missing files that `dita-fix links` would write, with
  what is left for a person to decide and the edits. With `--allow-write`, `links_apply` writes it, and only when its
  complete plan, and the text of every file it changes, still match the `planDigest` of the preview; the edits are
  always the server's own.
- An opt-in `--allow-write` mode exposes `rename_apply` for a single file. It re-plans on the server and requires the SHA-256 `planDigest` from `rename_preview` to match before applying through `dita-refactor`.
- The README says under "What it does not do" that one project is analysed per process at a time, because the read
  roots of core are process-wide.
- A tool answer says in `warnings` when the root was guessed from the map (no root named, no repository at it) and
  files the maps name lay outside it and were not read, with the first three of them. An agent that reads it can
  call again with `root` set to the folder of the whole project. Before, no tool said why a topic was
  missing: `check` and `unreferenced` listed the refused files without a reason, and the others said nothing.
  `warnings` is a new optional field of the answers of `check`, `where_used`, `refs_of`, `map_outline`, `key_lookup`
  and `list_keys` (`unreferenced` and `rename_preview` had it already); it is absent when there is nothing to say.

### Fixed

- A folder moved into itself is recognised when the root is spelled through a link (a temporary folder on macOS is
  one): `rename_preview` gave it a `planDigest` and `rename_apply` did not refuse it. The two paths are now compared
  as they are written, not by what the file system resolves them to.
- `rename_apply` and `links_apply` hold the server's lock from the plan to the write. Before, the lock was taken for the
  crawl and again for the write, so another call could change the project, or the read roots, between the two. The lock
  can now be taken again by the work that holds it (the crawl inside the apply passes through), while a call from
  outside, or one that outlives the work it was started in, still waits its turn.
- A root that `fitRoot` widened over the files beside the map is still a guess, so the warning comes when a file
  lies beyond even that (a moved topic's old place, which the growth cannot reach because the file is not there).
- `rename_preview` of a file reached through a link that leads out of the root no longer fails: it previews the edits,
  leaves out `planDigest` and says why in `warnings`. `rename_apply` still refuses such a file.

### Changed

- Project loading (the root, the read boundary, DITAVAL, paths and file-name case) comes from the new package
  `dita-project`, which `dita-mcp` shares with the other tools, in place of a copy kept in step by hand. What it does
  and what it reports are as they were.
- `rename_preview` reads the project and plans its edits with the new package `dita-refactor`, the plan `dita-fix`
  writes, in place of a second copy of it. What it answers is as it was. One difference remains, on a file system
  that ignores case (macOS, Windows): a file the crawl was told of under a spelling that is not the one on disk is
  now skipped silently, as on Linux, instead of being reported as unreadable.

## 0.1.2 - 2026-12-15

### Changed

- `@dita-viewer/core` 1.5.0, in place of 1.4.0. The answers of the tools are as they were: the changes of that
  release are to how a topic is rendered and how reused content is resolved, which no tool uses.

## 0.1.1 - 2026-12-14

### Fixed

- `key_lookup` and `list_keys` take the map the server was started with (`--map`) as their default, as the
  other tools do. Before, they ignored it and read the only map of `dita-check.json`, or failed without one.
  Started with several maps, the two ask the call to name one instead of guessing.
- A map given twice in two spellings on a file system that ignores case is one map, and the spelling the
  folder uses is the one read, whichever spelling came first.

## 0.1.0 - 2026-12-14

### Added

- An MCP server over stdio, `dita-mcp`, with eight read-only tools:
  - `check`: the completeness checks of `@dita-viewer/core` 1.4.0 on the project's maps, with the `checks` of
    `dita-check.json`, filtered by severity floor, category or file prefix, and paged.
  - `where_used`: the references that point at a file, from core's reference graph, with file, line, kind and
    how the reference was written, and whether a root map reaches the file.
  - `refs_of`: the other direction -- the references one file makes, with the line of each, where it lands and
    how it was written.
  - `unreferenced`: files no map and no topic they reach refers to, with core's include and exclude filters.
  - `map_outline`: the navigation elements of the maps and the maps they reference, in crawl order, with file,
    line, target or key and whether each carries its own navigation title.
  - `key_lookup`: the definitions of one key in one map's key space (scope, href, target, file, line) and the
    places it is used, including the uses that match no definition.
  - `list_keys`: every definition of one map's key space, sorted by key and scope, with an optional prefix.
  - `rename_preview`: the text edits a rename would make, from core's `computeRefEdits`, with file, line, column
    and the old and new text. Nothing is written.
- The project is whatever `dita-check.json` says (root, maps, per-map DITAVAL, checks), so an agent and a CI job
  see one definition of the project; `--root`, `--map` and `--config` set the defaults for a run.
- Every list is paged (`limit`, `offset`, `total`, `hasMore`, `nextOffset`); a call's failure is a tool error and
  leaves the server usable.
- The analysis reads only inside the root, and files it refused are listed.
- `--root`, or a `root` in `dita-check.json`, limits what any call may read: a call can narrow it, never widen
  it. Without either there is no limit on the path a call names. Outside a repository the root grows to hold the
  files the maps name, so that `maps/` beside `topics/` works.
- A map is named by its absolute path, or by a relative one, which is looked for in the workspace folders the
  client lists (the MCP `roots` capability), then in the folder the server runs in.
