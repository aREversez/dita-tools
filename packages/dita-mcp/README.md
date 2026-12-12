# dita-mcp

An [MCP](https://modelcontextprotocol.io) server for a DITA project, built on
[`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core). It answers the questions an AI agent
has while editing documentation:

- `check` -- what is broken in the project?
- `where_used` -- what points at this file, before I change or delete it?
- `unreferenced` -- which files does no map include?
- `key_lookup` -- what does this key mean in this map, and where is it used?
- `rename_preview` -- what would a rename change, and exactly where?

Every tool is **read-only**. The server opens files and crawls maps; it never writes, moves or deletes
anything. `rename_preview` returns the text edits a rename would make, and applying them is the client's job.

## Status

The package is not on npm yet. Build and run it from this repository:

```
npm install
npm run build -w dita-mcp
node packages/dita-mcp/dist/cli.js --root /path/to/docs
```

`RELEASING.md` describes how a version is published.

## Configuring a client

The server speaks MCP over stdio. Point a client at the command and give it the project:

```json
{
  "mcpServers": {
    "dita": {
      "command": "node",
      "args": ["/path/to/dita-tools/packages/dita-mcp/dist/cli.js", "--root", "/path/to/docs"]
    }
  }
}
```

`--root` is what the server may read; `--map` (repeatable) is where a crawl starts when a tool call names no
map; `--config` names a config file. Without `--root` and `--config`, the server looks for `dita-check.json` in
the folder it was started in.

## The project: dita-check.json

`dita-mcp` reads the same `dita-check.json` as [`dita-check`](https://www.npmjs.com/package/dita-check): `root`,
`maps` (each with an optional `ditaval`) and `checks`. An agent and a CI job then look at one project instead of
two definitions of it. `failOn` and `baseline` are dita-check's; they are accepted and ignored here. The file is
read strictly, as dita-check reads it: an unknown key or check name is an error, not a silent default.

Precedence for a call: what the call names, then the command line, then `dita-check.json`, then the repository
of the first map.

## Paths and paging

- A path in a tool's answer is relative to the root and uses `/`.
- A path in a tool's arguments is relative to the root too; `root` itself is relative to the folder the server
  was started in.
- Every list is paged: `limit` (default 50, at most 500) and `offset`. The answer says `total`, `hasMore` and
  `nextOffset`, so a long list is read page by page instead of flooding the conversation.
- The analysis may read only inside the root. A reference that leaves it is reported at the place that names
  it, and the files that were refused are listed.

## Tools

### `check`

Runs the completeness checks of core on the project's maps and every map and topic they reach: broken
references, undefined keys, duplicate ids and keys, unreferenced links and the rest. The `checks` of
`dita-check.json` switch them, so the answer matches what CI sees.

```json
{ "maps": ["docs/guide.ditamap"], "root": "/path/to/docs", "limit": 50, "offset": 0 }
```

Answers `{ root, maps, findings, refused }`, where each finding has `file`, `line`, `severity`, `category` and
`message`.

### `where_used`

```json
{ "file": "docs/intro.dita" }
```

Answers `{ root, maps, file, exists, known, kind, reachable, uses }`. Each use has the `file` and `line` that
hold the reference, the `href` as written, the `kind` of reference (`topicref`, `keydef`, `xref`, `conref`, ...)
and `via` (`href`, `keyref`, `conref`, `conkeyref`). `reachable` is false when no root map reaches the file.

### `unreferenced`

```json
{ "folders": ["docs"], "include": "*.dita", "exclude": "", "excludeFolders": ".git,out" }
```

Answers `{ root, maps, folders, scanned, unreferenced, refused, warnings }`, the files relative to the root,
sorted. Without arguments it searches the whole root with core's defaults: editor droppings, DITAVAL files and
version-control folders are left out. A DITAVAL does not apply to this search -- core finds unreferenced files
from the maps as they are -- and the answer says so in `warnings`.

### `key_lookup`

```json
{ "key": "product-name", "map": "docs/guide.ditamap" }
```

A key means nothing outside a map, so the map is part of the question. Answers `{ root, map, key, defined,
definitions, uses, undefinedUses }`:

- a definition has its `qualified` names (with key scope prefixes), its `scopes`, the `href` as written, the
  resolved `target`, and the `file` and `line` it is defined at;
- `defined` is true when a definition answers to the key where it is asked for: a bare name needs a definition
  outside every key scope, and a qualified name (`p.name`) needs a definition that carries it. A definition that
  only lives inside a scope is still listed, with its `scopes`, so a near miss is visible instead of silent;
- `uses` lists every place the key is written, with `file`, `line`, the value and the attribute;
- `undefinedUses` counts the uses that match no definition, which core decides in the scope the use sits in.

### `rename_preview`

```json
{ "renames": [{ "from": "docs/usage.dita", "to": "docs/using.dita" }] }
```

Uses core's `computeRefEdits` on every file of the project, so the edits follow DITA resolution rather than a
text search: hrefs, keyrefs, conrefs and key definitions. Answers `{ root, renames, filesScanned, filesAffected,
edits, warnings }`. Each edit has the `file` that holds it, `line`, `column`, `start`, `end`, the `oldText` and
the `newText`, and `after`, the new path of a file that is itself renamed. Column and offsets count UTF-16 code
units, as an editor does. A file that is already missing is not read; a broken reference is a finding of
`check`, not a warning here.

## What it does not do

- It never writes. Applying edits, and checking the result, is the client's job.
- It does not validate against a DTD or RELAX NG. Core checks references and consistency, not schema validity,
  so keep DITA-OT or a validator in the build.
- Each call crawls the project again. That keeps an answer current and the server stateless; a very large
  project pays for it on every call.
- One crawl is one DITAVAL. Maps under different DITAVAL files cannot share the crawl that `where_used`,
  `key_lookup` and `rename_preview` are built on, and asking with such a set is an error rather than an answer
  about one of the two sets of content. `check` handles them, as dita-check does.

## Development

```
npm run verify            # from the repository root: lint, build, test
npm run check:pack        # in this folder, needs the network: pack and talk to the installed server
```

The tests run the tools against the small project in `fixtures/project` and start the built server over stdio
with an MCP client, so the protocol path is covered too.
