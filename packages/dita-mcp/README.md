# dita-mcp

> Part of [dita-tools](https://github.com/aREversez/dita-tools#which-tool-do-i-need), a set of command-line and agent
> tools for DITA projects.

An [MCP](https://modelcontextprotocol.io) server for a DITA project, built on
[`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core). It answers the questions an AI agent
has while editing documentation:

- `check` -- what is broken in the project?
- `project_diagnostics` -- what is this project like before I open it up: root, config, maps, counts, and what to inspect next?
- `where_used` -- what points at this file, before I change or delete it?
- `refs_of` -- what does this file point at?
- `unreferenced` -- which files does no map include?
- `map_outline` -- what is in this map?
- `key_lookup` -- what does this key mean in this map, and where is it used?
- `list_keys` -- which keys does this map define?
- `search` -- where in the project is this said, as a reader of the published topics meets it?
- `rename_preview` -- what would a rename change, and exactly where?
- `rename_apply` (opt-in) -- apply the rename of one file or folder only when its preview digest is still current.
- `links_preview` -- how could the references to missing files be repaired, and which need a person to decide?
- `links_apply` (opt-in) -- write that repair only when its preview digest is still current.

By default, every tool is **read-only**. The server opens files and crawls maps but does not write, move or delete
anything. `rename_preview` returns the text edits a rename would make; by default, applying them is the client's job.

An explicitly enabled write path is available for a **rename of one file or folder** and for the **repair of broken links**.
Start the server with `--allow-write` to expose `rename_apply` and `links_apply`; without that flag the tools are not registered.
A write-enabled server also needs a limit: `--root`, or a `root` in `dita-check.json`. Without one it does not start, and
nothing outside it can be written.
First call `rename_preview` with exactly one rename of an existing file or folder and retain its `planDigest`. Then call `rename_apply` with the same `from`, `to` and digest.
The server crawls and computes the plan again, compares the digest of the complete plan and source snapshots, and
refuses if anything changed. It then uses `dita-refactor`'s root confinement, stale-file checks and rollback-aware
writer. A request with several renames is not accepted by `rename_apply`. For a folder the digest covers every entry in it, so a file added, removed or changed after the preview is refused; a folder that holds a symbolic link, or a target that already exists, gets no `planDigest`.

`links_apply` works the same way: call `links_preview`, keep its `planDigest`, and call `links_apply` with that digest and
the same `acceptCase`. The server plans the repair again from the files as they are now and writes it only when the
digest of the complete plan, and of the text of every file it changes, is the one you hold. The edits are the server's:
the client sends none.

This is an opt-in convenience, not a security sandbox. The path checks and writes still have a filesystem
time-of-check/time-of-use window: another process with write access to the project can race a path change between
validation and the operation. Do not expose a write-enabled server to untrusted clients or hostile project content.

## Configuring a client

The server speaks MCP over stdio and needs Node 20 or later. There is nothing to install first, and no path to give:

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

To run it from this repository instead, build it with `npm install` and `npm run build -w dita-mcp`, then point the
client at `node` with `packages/dita-mcp/dist/cli.js`. `RELEASING.md` describes how a version is published.

`--root` is what the server may read; `--map` (repeatable) is where a crawl starts when a tool call names no
map; `--config` names a config file. Without `--root` and `--config`, the server looks for `dita-check.json` in
the folder it was started in.

For reading, none of them is required: an agent can name the map in the call, by an absolute path or a relative one. A relative
map, with no root to be relative to, is looked for in the workspace folders the client has told the server about
(the MCP `roots` capability), then in the folder the server runs in; when it is in neither, the error says where
it looked and to pass an absolute path or set `root`. Each call then reads the repository of that map, or without one the folder that holds the map
and the files it names.

Without `--root`, a call may name a map anywhere the server's user can read. The agent writes that call, so a
document that talks it into another path gets an answer about that path. Where that matters, pass `--root`: nothing
outside it is read, and a call can narrow it but not widen it. A `root` in `dita-check.json` limits the same way.

With `--allow-write` one of the two is required, so the same limit holds for what is written. `--root` is also the
root of a call that names none. A client that enables writing names it in the arguments:

```json
{
  "mcpServers": {
    "dita": {
      "command": "npx",
      "args": ["-y", "dita-mcp", "--allow-write", "--root", "/path/to/your/project"]
    }
  }
}
```

## The project: dita-check.json

`dita-mcp` reads the same `dita-check.json` as [`dita-check`](https://www.npmjs.com/package/dita-check): `root`,
`maps` (each with an optional `ditaval`) and `checks`. An agent and a CI job then look at one project instead of
two definitions of it. `failOn` and `orphans` are dita-check's; they are accepted, checked for their shape and
ignored here. `baseline` is read by the rename tools only when it lies inside the root, to warn when a rename leaves its
entries behind; it is not rewritten. The rename tools also say which keys still name a renamed path. The file is
read strictly, as dita-check reads it: an unknown key or check name is an error, not a silent default.

A config file given at startup (the one `--config` names, else `dita-check.json` in the folder the server starts in) is
read once and applies to every call; restart the server after editing it.

A server started without one looks in the project of each call, and reads the file again every time: the nearest
`dita-check.json` from the folder of the first map up to the root, which is the `root` of the call or `--root`, else the
repository of that map (its folder outside a repository). For a map in a subfolder outside a repository, the search
reaches the root that fitting widens it to, such as the folder holding `maps/` and `topics/`. When a call names no map
and there is no config at or above the root (an aggregation folder holding projects in subfolders), the folders below
the root are searched to a depth of three: a single `dita-check.json` found there is adopted, while several are not
guessed between and are listed in the `no map` error so the call can name one of their folders or maps. Nothing
outside `--root` is read for this, and a config found this way never widens what the server may read or write. A call
that names neither a root nor a map finds none.

Precedence for a call: what the call names, then the command line, then `dita-check.json`, then the repository
of the first map.

A map that a call or the command line names and `dita-check.json` also lists keeps the DITAVAL the file gives it, so
that naming the map does not quietly look at different content than the CI job checks; a `ditaval` in the call
replaces it.

## Paths and paging

- A path in a tool's answer is relative to the root and uses `/`.
- A path in a tool's arguments is relative to the root too; `root` itself, and a map when there is no root yet, is
  relative to a workspace folder of the client, else to the folder the server was started in.
- Every list is paged: `limit` (default 50, at most 500) and `offset`. The answer says `total`, `hasMore` and
  `nextOffset`, so a long list is read page by page instead of flooding the conversation.
- The analysis may read only inside the root. A reference that leaves it is reported at the place that names
  it, and the files that were refused are listed.
- When nothing names the root and there is no repository at it, the root is worked out from the map and may be
  narrower than the project (`maps/` beside `topics/`, where a topic was moved). If files the maps name were refused
  for that reason, every tool says so in `warnings`, with the first of the files: what they hold is missing from
  the answer, and a call with `root` set to the folder of the whole project reads it. The field is absent when there
  is nothing to say, and a root that was named (`root`, `--root` or `dita-check.json`) is never warned about.

## Tools

### `check`

Runs the completeness checks of core on the project's maps and every map and topic they reach: broken
references, undefined keys, duplicate ids and keys, unreferenced links and the rest. It also reports what
`dita-check` adds to core (a `conkeyref` whose element id the key target does not hold, a `longdescref` whose file is
not there, a `conref-cycle` error for a content reference loop, a `non-utf8-file` warning for a map or topic in another encoding), and judges duplicate ids and keys per publication (two maps that no root map reaches together do not
report the same id or key); a content reference loop is judged per publication too, so another map's definition of a
key neither hides nor invents one. The `checks` of `dita-check.json` switch them, so the answer matches what CI sees.

```json
{ "maps": ["docs/guide.ditamap"], "root": "/path/to/docs", "limit": 50, "offset": 0 }
```

Answers `{ root, maps, findings, refused, unreadable }`, where each finding has `file`, `line`, `severity`,
`category` and `message`. `unreadable` lists the files that are there but could not be read: nothing in them was
checked, so `warnings` says so too. Three filters narrow the run before it is paged, so `total` counts what was asked for:

```json
{ "severity": "error", "category": "missing-reference", "filePrefix": "docs/admin" }
```

`severity` is a floor (`"warning"` keeps warnings and errors), `category` is one category as the findings spell
it, and `filePrefix` keeps findings under a file or folder of the root.

### `project_diagnostics`

A concise first look at an unfamiliar project, read-only, with no paging. It works with or without a map or
`dita-check.json`; with no map it scans the root for candidate maps and reports that checks were not run. When
neither the call nor the server names a root or a map, the root is the client's workspace folder if it has exactly
one, else the folder the server runs in. Pass `root` to choose another. A server started without a config reads the
`dita-check.json` of that folder.

```json
{ "root": "/path/to/project" }
```

Answers `{ root, config, maps, filters, inventory, analysis, issues, notChecked, warnings, next }`:

- `config` says whether a config is loaded, its file, and any checks it switches off (findings omit those).
- `maps.configured` lists each map with its DITAVAL and whether it was analyzed, skipped or failed;
  `maps.discovered` gives a bounded extension scan of `.ditamap`/`.bookmap` files under the root.
- `filters` lists the `.ditaval` files the same project walk found: their count, at most twenty relative paths
  (sorted, so `count` above the number of `paths` means some are left out) and whether the walk was complete. It is a hint of what filters exist, not a pairing with maps, so no configured map/DITAVAL pair is
  guessed or changed.
- `inventory.project` counts files by extension from one bounded walk (no hidden folders, links, `node_modules` or
  top-level build output); `inventory.reachable` counts files reached by the unfiltered maps; `inventory.unreferenced`
  gives the total and up to three examples. It leaves out hidden files and folders, `node_modules` and build output
  as well as what `unreferenced` leaves out by default, and the suggested `unreferenced` call carries the same filters,
  so it lists the files counted. Non-content files such as `dita-check.json` are still counted. `unreferenced` is left out, with the reason in
  `warnings`, when a map cannot be opened, or a file the maps reach cannot be read or parsed or is outside the root.
- `analysis` runs the same checks as `check`: maps sharing a DITAVAL are crawled together, maps with different
  DITAVALs separately. It gives `status` (`"complete"`, `"partial"` or `"not_run"`), one entry per run, findings
  counted by severity and category with at most five examples -- one per category, ordered by the category's worst
  severity, then its number of findings, then its name; each is the first finding of that severity in crawl
  order -- and `refused`/`unreadable`
  counts with examples.
  A missing map or DITAVAL, malformed DITAVAL, refused file or unreadable file makes the answer `partial` instead of
  failing the whole overview. Invalid `dita-check.json` and unknown check names still stop the server at startup.
- `issues` lists configuration and root problems with stable codes; `notChecked` always says terminology was not
  checked here (and whether `terms` is configured). Terminology belongs to `dita-check`.
- `next` suggests concrete existing MCP calls (`check`, `unreferenced`, `map_outline`) for the findings and maps in
  this answer.

`orphans.ignore` and `baseline` in `dita-check.json` are not applied; `warnings` says so when they are present.

### Titles

Where a result names a file that has a title, it gives the title too, without markup. It is the title as the
publication of the crawl shows it: keys filled in from the key space of the root map that reaches the file, content
references resolved, the crawl's DITAVAL applied, and for a bookmap the main book title. So one file can have another
title under another map or DITAVAL. When one crawl has several root maps that reach a file, the first one in the order
given names it; `check` and `project_diagnostics` crawl once per DITAVAL, and a finding takes the title of the run that
reported it.

Where the crawl has no title for a file (it did not reach or could not parse it, or nothing is left of the title), the
title is the one written in the file, with no key or content reference resolved and no DITAVAL applied. `unreferenced`
always gives that written title: no map reaches those files, so there is no key space to resolve them in. The field
is absent when there is none.

| Result | Field | Title of |
| --- | --- | --- |
| `check` findings, `project_diagnostics` examples, `where_used` uses | `topicTitle` | `file` |
| `refs_of` refs | `topicTitle` | `to` |
| `rename_preview` edits, `links_preview` edits | `topicTitle` | `file` |
| `links_preview` fixes | `topicTitle` | `to` |
| `unreferenced` | `topicTitles` (path to title, beside the list) | each file of the page |

### `where_used`

```json
{ "file": "docs/intro.dita" }
```

Answers `{ root, maps, file, exists, known, kind, reachable, uses }`. Each use has the `file` and `line` that
hold the reference, the `href` as written, the `kind` of reference (`topicref`, `keydef`, `xref`, `conref`, ...)
and `via` (`href`, `keyref`, `conref`, `conkeyref`). `reachable` is false when no root map reaches the file.

### `refs_of`

```json
{ "file": "docs/guide.ditamap" }
```

The other direction: the references this file makes. Answers `{ root, maps, file, exists, known, kind, refs }`,
each reference with its `line`, the `href` as written, the `to` it lands on (relative to the root), its `kind`
and `via`. `to` is absent for a same-file `#id` and for a URL, which `remote` reports.

### `map_outline`

```json
{ "maps": ["docs/guide.ditamap"] }
```

The navigation elements of the maps and the maps they reference, in crawl order: each with its `file`, `line`,
`tag`, the `href` or `keyref` it points at, the `keys` it defines, and whether it carries its own navigation title.
Core's crawl gives these flat, so this is a list and not an indented tree -- the file and line say where each one
sits. Where several elements on one line cannot be told apart, their `keys` are left out and `warnings` says so.

### `unreferenced`

```json
{ "folders": ["docs"], "include": "*.dita", "exclude": "", "excludeFolders": ".git,out" }
```

Answers `{ root, maps, folders, scanned, unreferenced, referencedOutsideDita, refused, warnings }`, the files relative
to the root, sorted. Without arguments it searches the whole root with core's defaults: editor droppings, DITAVAL
files and version-control folders are left out. A DITAVAL does not apply to this search -- core finds unreferenced
files from the maps as they are -- and the answer says so in `warnings`.

`unreferenced` is the safe-to-delete list. A candidate that a CSS `url()`, an Oxygen `.opt` resource (`href`/`src`)
or an HTML `href`/`src` under the root names is moved out of it into `referencedOutsideDita`, a page of
`{ file, referencedBy }` entries with the files that name it (relative to the root, sorted). Those files are still
not referenced by any map, so the map view is unchanged, but a publication build may need them: only `unreferenced`
is safe to delete. The scan uses the call's `excludeFolders` and skips remote URLs, fragments and empty values;
references are resolved relative to the file that writes them, with `%20`-style escapes decoded. `offset` and `limit`
page both lists.

### `key_lookup`

```json
{ "key": "product-name", "map": "docs/guide.ditamap" }
```

A key means nothing outside a map, so the map is part of the question. It defaults to the one map the server was
started with (`--map`), else the only map `dita-check.json` lists; a server started with several needs it in the
call. Answers `{ root, map, key, defined, definitions, uses, undefinedUses }`:

- a definition has its `qualified` names (with key scope prefixes), its `scopes`, the `href` as written, the
  resolved `target`, and the `file` and `line` it is defined at, plus the `keyref` it redirects to and the `text` a
  keyref to the key shows (the keyword, link text, navigation title or short description of its `<topicmeta>`), each
  when there is one. A key that only holds text has no `href` or `target`. `text` is on the definition in effect
  only, and is left out when it is the same as the key name;
- `defined` is true when a definition answers to the key where it is asked for: a bare name needs a definition
  outside every key scope, and a qualified name (`p.name`) needs a definition that carries it. A definition that
  only lives inside a scope is still listed, with its `scopes`, so a near miss is visible instead of silent;
- `uses` lists every place the key is written, with `file`, `line`, the value and the attribute;
- `undefinedUses` counts the uses that match no definition, which core decides in the scope the use sits in.

### `list_keys`

```json
{ "map": "docs/guide.ditamap", "prefix": "product-" }
```

Every definition of one map's key space, sorted by key and scope, with the same fields as a definition in
`key_lookup`; `map` defaults as it does there. It is the discovery step before `key_lookup`, which needs the
exact name; `prefix` keeps keys, or qualified names, that start with it.

### `search`

```json
{ "query": "save as", "in": "topics/admin/", "kind": "prose", "lang": "en", "maps": ["/abs/path/guide.ditamap"] }
```

Keyword search over the text of the project as a reader meets it: conrefs and keys filled in, the DITAVAL applied, English
and Chinese words, code blocks too at a lower rank (see [`dita-search`](../dita-search) for the query, the ranking and the
tokenizer). Every word of `query` must be in the block; `"quoted words"` must be next to each other, in order; a word
ending in `*` is a prefix. There is no OR and no NOT. `in` (a path prefix), `kind` (`prose` or `code`) and `lang`
(`en` matches `en-US`) narrow the hits.

Answers `{ root, maps, config, filters, builtAt, rebuilt, blocks, hits, notRead, warnings }`. `config` is the
`dita-check.json` in effect, or `null`; `filters` gives the DITAVAL each map was read with, or `null`. `hits` is a page of blocks, each with `file`,
`line`, `element`, `kind`, `score`, `topic` (its title), `section` (the titles it sits under), a `snippet` with `matches`
(offsets into the snippet), `maps` (the root maps that publish it), `breadcrumbs` (every publication path that reaches
the topic: `{ map, path }`, from the map's title down to the topic, one for each map and each place in a map, so a topic
published in two maps or referenced twice has several) and `reuse`, which says where the text is written when
a conref brought it in: the hit is at the topic that reuses it, the `reuse` is the writer's place. For a hit with text a
key supplied, `reuse` is the definition of the key that supplied a matched word (of the block's first key when the match
is in other text), and `keys` lists every key of the block with where each is defined.

The index is built on the first call and kept. Before each call the size and the modification time of every `.dita`,
`.xml`, `.ditamap`, `.bookmap` and `.ditaval` file under the root are compared with what they were, and a difference
builds the index again, whole: a change to a snippet that other topics reuse, or to a key map, changes their text too,
so only the file that changed would not be enough. `builtAt` says when the index was built and `rebuilt` whether this
call did it. `notRead` lists the topics that could not be read: their text is not in the index.

### `rename_preview`

```json
{ "renames": [{ "from": "docs/usage.dita", "to": "docs/using.dita" }] }
```

Uses core's `computeRefEdits` on every file of the project, so the edits follow DITA resolution rather than a
text search: hrefs, keyrefs, conrefs and key definitions. Answers `{ root, renames, filesScanned, filesAffected,
edits, warnings }`; for one rename of an existing file or folder it also returns `planDigest`, a SHA-256 digest of the complete plan and of what moves. Each edit has the `file` that holds it, `line`, `column`, `start`, `end`, the `oldText` and
the `newText`, and `after`, the new path of a file that is itself renamed. Column and offsets count UTF-16 code
units, as an editor does. A file that is already missing is not read; a broken reference is a finding of
`check`, not a warning here. `warnings` also names the files under the root that the maps of the run did not reach
and that hold references the rename would change: they are not rewritten, and naming the maps that reach them rewrites
them. It names too any file the maps name outside the root that was not read, for example through a symbolic link
that leaves the root. When `dita-check.json` names a renamed path (a map, a DITAVAL, the baseline, an ignored folder or a term file),
`warnings` says under which key; the file is not rewritten. With a `baseline` in `dita-check.json`, `warnings` also says when entries under a renamed file or folder will
count as new in `dita-check`; the baseline is not rewritten.




### `links_preview`

```json
{ "acceptCase": false }
```

What `dita-fix links` would repair. A reference to a missing file is pointed at the file of that name that exists, when
there is exactly one; with `acceptCase`, also at a file that differs only in the case of its name, which is a different
file on Linux. A name that exists in several places, or nowhere, is never guessed at: it is listed in `left` with its
candidates. A reference into a git submodule declared in `.gitmodules` is listed in `left` with `kind: "submodule"`
and its candidates, never repaired by name: a same-named file outside the submodule is a different file. A
`conrefend` beside a `conkeyref` (with no `conref` fallback) is not a reference of its own: DITA 1.3 replaces its
file and topic with the topic the key addresses. `warnings` names any file the maps name outside the root that was
not read. Answers
`{ root, filesScanned, brokenReferences, brokenTargets, fixes, left, filesAffected, edits, warnings }`,
and `planDigest` when there is something to write. `fixes`, `left` and `edits` are pages; `offset` and `limit` apply to
each of them. An edit has `file`, `line`, `column`, `oldText` and `newText`.

### `links_apply` (only with `--allow-write`)

```json
{ "planDigest": "<digest from links_preview>", "acceptCase": false }
```

Plans the repair again, refuses if its digest is not the one given, and otherwise writes it through `dita-refactor`'s root
checks, stale-file checks and rollback. Answers `{ root, fixes, files, moved, planDigest }`. It refuses, and writes
nothing, when there is nothing to repair any more.

### `rename_apply` (only with `--allow-write`)

```json
{ "from": "docs/usage.dita", "to": "docs/using.dita", "planDigest": "<digest from rename_preview>" }
```

Re-crawls the project, recomputes the complete plan and refuses if its digest no longer matches. It then
applies the edits and move through `dita-refactor`'s root checks, stale-file checks and rollback. It accepts
one existing file or folder, not batches. A folder moves with everything in it, and the references inside its files are
rewritten for their new place; the target must not exist. The answer includes `warnings`; when `dita-check.json` names
a `baseline` that lists findings under the old path, the baseline is read before the move and the warning is returned,
though the baseline is not rewritten.

## Troubleshooting

| You see | Why | What to do |
| --- | --- | --- |
| `no repository was found above the map` | Nothing named a root and there is no `.git`, so files outside the folder taken from the map were not read. | Call again with `root` set to the folder of the whole project. |
| `is outside what this server may read` | The call asks past the limit of `--root` or `dita-check.json`. | Restart the server with a wider `--root`. A call cannot widen it. |
| `--allow-write needs a limit` | Writing was enabled with no `--root` and no `root` in `dita-check.json`. | Add `--root <dir>` to the arguments of the server. |
| `a relative path was looked for in` | A relative map or root is in neither the workspace folders nor the folder of the server. | Pass an absolute path. |
| `no map: find the .ditamap` | No call, option or config file names a map. When the root holds several subprojects, the error lists their `dita-check.json` files. | Pass `maps`, start with `--map`, list them in `dita-check.json`, or set `root` to one of the listed project folders. |
| `the maps use different DITAVAL files` | One crawl takes one DITAVAL. | Name only maps that share it. |
| `could not be read, so their text is not searched` | `search` left those topics out, for one because a file is not UTF-8. | Save the file as UTF-8 and change the `encoding` in its XML declaration to match. |
| `is not valid UTF-8` | A file is in another encoding: `check` warns of it, and it is neither searched for references nor rewritten. | Save the file as UTF-8 and change the `encoding` in its XML declaration to match. |
| `lies outside the root and was not read` | A map names a file outside the root, for example through a symbolic link that leaves it; its references are not rewritten. | Restart the server with a wider `--root`, or move the file inside the root. |
| `changed since the preview` | A file or the plan is no longer what the digest was made from. | Run the preview again, read the new plan, then apply it. |
| `there is nothing to repair now` | The broken links the preview showed are gone. | Nothing: run `links_preview` to confirm. |

## What it does not do

- Without `--allow-write`, it never writes. With that flag, only the digest-confirmed `rename_apply` (one file or folder) and `links_apply` can write.
- It does not validate against a DTD or RELAX NG. Core checks references and consistency, not schema validity,
  so keep DITA-OT or a validator in the build.
- Each call crawls the project again, except `search`, which keeps its index and builds it again when a file of the
  project has changed. That keeps an answer current; a very large project pays for the crawl on every call, and for
  the index on the first one and after each change. A change that keeps both the size and the modification time of a
  file is not seen. `project_diagnostics` runs `check`'s crawls (one per DITAVAL group), plus one unfiltered crawl
  when a DITAVAL is used to judge unreferenced files, plus one bounded directory walk; it never calls other tools
  internally.
- Outside a repository, with no root named, every tool that takes a map first crawls the maps up to three times to
  work out the root. Naming the root (`--root`, `root` in `dita-check.json` or in the call) avoids that.
- `project_diagnostics` is an overview, not a full report: inventory and path examples are capped at three and
  finding examples at five (one per category) and `.ditaval` paths at twenty, it does not run terminology (that is `dita-check`'s), and it does
  not apply a baseline or `orphans.ignore`.
- `unreferenced` follows references from `.dita`, `.ditamap`, `.bookmap` and `.xml` files through core's crawl, and
  from `.css` (`url()`), `.opt` and `.html` (`href`/`src`) files under the root. A file named only from another file
  type, such as a JavaScript bundle or a `.properties` file, still appears in `unreferenced`; check those before
  deleting. The `.css`, `.opt` and `.html` scan is conservative: a reference inside a comment still counts.
- One crawl is one DITAVAL. Maps under different DITAVAL files cannot share the crawl that `where_used`,
  `key_lookup` and `rename_preview` are built on, and asking with such a set is an error rather than an answer
  about one of the two sets of content. `check` handles them, as dita-check does.
- One project per process at a time. The read roots of `@dita-viewer/core` are process-wide, and the server queues
  its calls so that two of them never overlap; a program that uses the same code for two projects at once, in one
  process, would see the wrong roots. Per-call roots are asked for in [core issue #29](https://github.com/aREversez/VS-Code-DITA-Viewer/issues/29), "Per-call read roots instead of process-wide `setReadRoots`".

## Development

```
npm run verify            # from the repository root: lint, build, test
npm run check:pack        # in this folder, needs the network: pack and talk to the installed server
```

The tests run the tools against the small project in `fixtures/project` and start the built server over stdio
with an MCP client, so the protocol path is covered too.
