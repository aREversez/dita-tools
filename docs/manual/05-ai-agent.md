English | [简体中文](zh-CN/05-ai-agent.md)

# Working with an AI agent

`dita-mcp` is an [MCP](https://modelcontextprotocol.io) server: it lets an AI agent ask a DITA project questions and,
with an explicit opt-in, apply a small set of changes. It is built on the same crawl and the same `dita-check.json`
as the command-line tools, so the agent and CI see the same project.

## Connecting a client

The server speaks MCP over stdio, needs Node 20 or later, and has nothing to install first:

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

Useful server arguments:

| Argument | Meaning |
| --- | --- |
| `--root <dir>` | What the server may read (and, with `--allow-write`, write). |
| `--map <file>` | Default map where a crawl starts when a call names none; repeatable. |
| `--config <file>` | Config file to read instead of `dita-check.json` in the server's start folder. |
| `--allow-write` | Register `rename_apply` and `links_apply`. Requires `--root`, or `root` in `dita-check.json`. |

Without `--config`, the server reads `dita-check.json` from the folder it was started in, once at startup. If there is
none there, each call reads the one of the project it names: the nearest from the first map's folder up to the root.
When a call names no map and the root is an aggregation folder (no config at or above it), the server looks up to
three folders below the root for a config: one found there is used, several are listed in the `no map` error so the
call can name one of their folders or maps. `search` reports the file and the DITAVAL files in effect as `config` and
`filters`. For reading, none of these is required: an agent can pass a map in the call, as an absolute path or relative
to the client's workspace folders (the MCP `roots` capability), then the server's start folder.

Without a root, a call may name any map the server's user can read, so a document that talks the agent into another
path gets an answer about that path. Where that matters, pass `--root`: nothing outside it is read, and a call can
narrow the root but not widen it.

## Where the config goes, per client

Clients differ in which file holds the MCP server JSON and which top-level key they expect. The locations below were
checked against each client's official documentation in December 2026; if your client has changed since, follow its
documentation rather than the table.

| Client | Where the MCP JSON goes | Notes |
| --- | --- | --- |
| VS Code | Workspace: `.vscode/mcp.json` in the project. User profile: run **MCP: Open User Configuration** (and **MCP: Open Remote User Configuration** for a remote window) — see [VS Code docs](https://code.visualstudio.com/docs/copilot/customization/mcp-servers). | The top-level key is `servers`, not `mcpServers`; the server object inside is the same. |
| Claude Desktop | macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`. Windows: `%APPDATA%\Claude\claude_desktop_config.json` — see [MCP docs](https://modelcontextprotocol.io/docs/develop/connect-local-servers). | Top-level `mcpServers`. Restart the app after editing. |
| Cursor | Project: `.cursor/mcp.json`; global: `~/.cursor/mcp.json` — see [Cursor docs](https://cursor.com/help/customization/mcp). | Top-level `mcpServers`. The two files are merged, and the project file wins on a name clash. |
| Qoder CN | User level: `~/.qoder-cn/mcp.json`, opened from **MCP 服务 > 我的服务 > 添加** — see [Qoder CN docs](https://docs.qoder.cn/user-guide/guide-for-using-mcp). | Top-level `mcpServers`; keep the entries already there. |

For a client not listed here, check its official MCP documentation for the config file and top-level key; the server
object (`command`, `args`) is the same everywhere.

Three quirks that cost people an hour:

1. **A relative map is not found in a call.** Without a root, the server looks for a relative map in the workspace
   folders the client reports (the MCP `roots` capability), then in the folder it was started in. Many clients report
   neither. Pass an absolute map path in the prompt or call, or set the root once — `--root <dir>` in `args`, and
   relative map paths are then read from it, or `root` in `dita-check.json`.
2. **Editing `dita-check.json` or the server arguments seems to do nothing.** The arguments, and a config given at
   startup, are read once. Restart the MCP server or the client session after changing either. A config found from a
   call's root or map is read on every call.
3. **`npx` starts a different `dita-mcp` than the one you tested.** A corporate npm mirror, a cache or a pre-installed
   copy can resolve `dita-mcp` to another version. Pin it, for example `"args": ["-y", "dita-mcp@<version>"]`, or install
   it in the project and point `command`/`args` at that local copy.

## Which tool answers which question

| Question the agent has | Tool | Notes |
| --- | --- | --- |
| What does this project look like before I open it up? | `project_diagnostics` | Config, maps, discovered `.ditaval` files (`filters`), file counts, issue summary, and suggested next calls. Works with or without a map. |
| What is broken? | `check` | Same checks as `dita-check`, same `dita-check.json` switches. Filters: `severity`, `category`, `filePrefix`. Paged. |
| What points at this file before I change or delete it? | `where_used` | Each use with file, line, kind and how it refers. |
| What does this file point at? | `refs_of` | The other direction. |
| Which files does no map include? | `unreferenced` | Defaults skip editor droppings, DITAVAL files and VCS folders. A DITAVAL does not apply. Files named only from CSS, `.opt` or HTML are listed apart in `referencedOutsideDita`, with their sources, and are not safe to delete. |
| What is in this map? | `map_outline` | Navigation elements in crawl order with file, line, tag and keys. |
| What does this key mean in this map, and where is it used? | `key_lookup` | Definitions with scope, target and text, plus uses and undefined uses. |
| Which keys does this map define? | `list_keys` | Discovery before `key_lookup`; optional `prefix`. |
| Where is this said, as a reader meets it? | `search` | Conrefs and keys filled in, DITAVAL applied, English and Chinese. |
| What would a rename change, and exactly where? | `rename_preview` | Exact text edits, plus `planDigest` for one file or folder. |
| How could missing links be repaired, and which need a person? | `links_preview` | The `dita-fix links` plan as data, plus `planDigest` when writable. |
| Apply that rename / link repair | `rename_apply`, `links_apply` | Only with `--allow-write`; digest must still be current. |

A reference into a git submodule declared in `.gitmodules` is listed in `left` with `kind: "submodule"` and its
candidates; a same-named file outside the submodule is a different file, so it is never repaired by name. `.gitmodules`
is looked for above the missing file, so a root below the repository top still works.

Each list is paged: `limit` (default 50, at most 500) and `offset`; answers say `total`, `hasMore` and
`nextOffset`. Paths in answers are relative to the root and use `/`; paths in arguments are relative to the root too
(except `root` itself and a map when there is no root yet).

### What `project_diagnostics` returns

`project_diagnostics` is the first call on an unfamiliar project. Besides the resolved root, config and maps, it
reports:

- `analysis.findings`: counts by severity and category, and at most five `examples` — one per category. Categories
  are ordered by worst severity first (so errors are not crowded out by frequent warnings), then by number of
  findings, then by name; each example is the first finding of that severity in crawl order.
- `filters`: the `.ditaval` files the same project walk found: `count`, at most twenty sorted relative `paths`, and
  whether the walk was `complete`. A `count` above the number of `paths` means some were left out. It is a hint of
  which filters exist, not a pairing with maps: no configured map/DITAVAL pair is guessed or changed.
- `next`: concrete existing MCP calls (`check`, `unreferenced`, `map_outline`) for the findings and maps in this
  answer.

Terminology is not run here, and `baseline` and `orphans.ignore` are not applied; see
[Limits to know](#limits-to-know).

## Sessions that work well

**"I want to delete an old topic."** Ask the agent to call `where_used` on the file, then `refs_of` on any map that
turns up. If `where_used` says `reachable: false`, no map publishes it; decide whether it is an orphan before deleting.
`unreferenced` lists such files; a file that only a CSS `url()`, `.opt` or HTML file under the root names appears in
`referencedOutsideDita` instead, because the publication build may still need it.

**"Why does this paragraph render with the wrong product name?"** `key_lookup` on the key in the map that publishes
the topic: definitions, scopes, the text a keyref shows, every place it is used and how many uses match no
definition. `list_keys` finds the exact key name first.

**"Is this map broken?"** `check` (optionally filtered to `severity: "error"`) or `project_diagnostics` for an
overview of an unfamiliar repository.

**"Where do the docs say X?"** `search` returns blocks as readers meet them, with `breadcrumbs` showing every
publication path. The index is built on first use and rebuilt whole when any `.dita`, `.xml`, `.ditamap`, `.bookmap`
or `.ditaval` under the root changes size or modification time.

**"Rename this topic safely."** `rename_preview` with `renames: [{ "from": ..., "to": ... }]`. Read the edits and
warnings. If the server has `--allow-write`, call `rename_apply` with the same `from`, `to` and the `planDigest` from
the preview. If anything changed in between, the server refuses; take a new preview.

## The write path

By default every tool is read-only: the server opens and crawls files, and never writes, moves or deletes anything.
`rename_preview` returns the text edits; applying them is the client's job.

With `--allow-write`:

- A root limit is mandatory (`--root` or `root` in `dita-check.json`); without one the server does not start.
- `rename_apply` accepts exactly one existing file or folder, never a batch. The server re-crawls, recomputes the
  complete plan, compares the digest of the plan and of the source files, and refuses if anything changed. For a
  folder the digest covers every entry in it, so an added, removed or changed file is refused; a folder holding a
  symbolic link, or an existing target, gets no digest in the first place.
- `links_apply` works the same way: call `links_preview`, keep its `planDigest`, call `links_apply` with that digest
  and the same `acceptCase`. The server plans the repair again from the files as they are now and writes only if the
  digest matches. The client sends no edits.
- Writes go through `dita-refactor`'s root confinement, stale-file checks and rollback-aware writer, the same path
  as `dita-fix`.

Config example for a write-enabled server:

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

**This is an opt-in convenience, not a security sandbox.** Path checks and writes still have a
time-of-check/time-of-use window: another process with write access to the project can race a path change between
validation and the operation. Do not expose a write-enabled server to untrusted clients or hostile project content.

## Sharing the config with CI

`dita-mcp` reads the same `dita-check.json` as `dita-check`. `maps` (each with optional `ditaval`) and `checks` apply
to `check` and the other read tools, so the agent's answer to "what is broken" matches CI. `failOn` and `orphans` are
accepted and ignored by the server; terminology is not checked by the server — that belongs to `dita-check`.
`baseline` is read by the rename tools only to warn when entries will come back as new; it is not rewritten.

A map named by a call or on the command line that the config lists keeps the config's DITAVAL, so naming the map does
not quietly look at different content; a `ditaval` in the call replaces it.

## Limits to know

- One project per server process at a time; calls are queued so two never overlap. `@dita-viewer/core`'s read roots
  are process-wide.
- Each call crawls the project again, except `search`, which keeps an index (rebuilt when files change). A change
  that keeps both size and modification time is not seen.
- A crawl uses one DITAVAL. `where_used`, `key_lookup` and `rename_preview` refuse a set of maps with different
  DITAVALs; `check` and `project_diagnostics` handle them by running each group separately.
- No schema validation; core checks references and consistency.
- The `topicTitle` beside a path is the title as the publication of that crawl shows it (keys filled in, DITAVAL
  applied), so one file can have another title under another map or DITAVAL. `unreferenced` is the exception: no map
  reaches those files, so their titles are as written in the file.
- `project_diagnostics` is an overview: finding examples are capped at five, one per category, worst severity first;
  `filters` lists discovered `.ditaval` files without pairing them to maps; terminology is not run, and `baseline`
  and `orphans.ignore` are not applied.
- `rename_preview` and `rename_apply` warn about `dita-check.json` keys and baseline entries that still name a
  renamed path; they do not rewrite them.

The full tool schemas and troubleshooting table are in the [dita-mcp README](../../packages/dita-mcp/README.md).
