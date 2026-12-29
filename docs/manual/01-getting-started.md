English | [简体中文](zh-CN/01-getting-started.md)

# Getting started

There are two ways in: set up `dita-mcp` once and ask an AI agent in chat (see [Let an agent do it](#let-an-agent-do-it)),
or run the command-line tools yourself, starting with [A first run on a real map](#a-first-run-on-a-real-map).

## What you need

- Node 20 or later.
- A DITA project: at least one `.ditamap` and the topics it reaches. Nothing else, and no editor or DITA-OT
  installation.
- Every command runs through `npx`, so you can try one without adding it to the project.

The tools check references and consistency. They do **not** validate against a DTD or RELAX NG schema; keep DITA-OT
or a schema validator in your build for that.

## Let an agent do it

You do not have to learn any commands to get answers about a project. Add `dita-mcp` to the MCP configuration of your
editor or AI client once, then ask questions in chat: the agent picks the tool and you read the answer.

The smallest read-only entry (no `--allow-write`):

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

Most clients take this block as it is; VS Code calls the top-level key `servers` instead of `mcpServers`. Where each
client keeps the file is in [Working with an AI agent](05-ai-agent.md#where-the-config-goes-per-client).

If your client does not tell the server which workspace folder is open, name the project folder once with `--root`.
Relative map paths in your questions are then read from it:

```json
{
  "mcpServers": {
    "dita": {
      "command": "npx",
      "args": ["-y", "dita-mcp", "--root", "/path/to/your/project"]
    }
  }
}
```

Once the server is connected, ask in plain language. These three questions work as written; replace `topics/old.dita`
and `reset a password` with your own file and task:

1. **"Before we change anything on this project, can you give me the project diagnostics and tell me what is broken
   most often, with examples."** This exercises `project_diagnostics`: a read-only overview of the root, config, maps
   and findings. A good answer names the root and maps it used, gives the most frequent problem categories with one
   file and line each (at most five examples, one per category, errors first), and suggests the next call.
2. **"Before I delete topics/old.dita, use where_used to tell me what references it and whether any map publishes
   it."** This exercises `where_used`. A good answer says whether a map reaches the file (`reachable`) and lists every
   reference with its file, line, kind and how it refers; when nothing points at it, it says so plainly.
3. **"Use search to find where we tell readers how to reset a password, and show me the publication breadcrumbs."**
   This exercises `search`. A good answer quotes each block with its file and line and shows the breadcrumbs (the
   publication path from the map title to the topic, such as `Guide > Accounts > Resetting a password`), including
   where reused text came from.

By default every tool is read-only. Without `--allow-write` the agent can read the project and answer questions, but
it cannot modify, move or delete files. When you are ready to let it repair links or rename a file, see
[Working with an AI agent](05-ai-agent.md) and its [write path](05-ai-agent.md#the-write-path).

## A first run on a real map

Assume a project like this:

```
acme-docs/
  maps/guide.ditamap
  topics/welcome.dita
  topics/setup/installation.dita
```

Run the check from the project folder, naming the map directly:

```
npx dita-check maps/guide.ditamap
```

If everything is fine it prints `no issues` together with what it checked and what it did not check. If something is
broken, each line is `file:line: severity: message [category]`, and the exit code is `1`:

```
topics/welcome.dita:7: error: Referenced topic not found: installation.dita [missing-reference]
1 issue: 1 error
note: 1 finding is a broken file reference that dita-fix links may be able to repair
  see what it would change: dita-fix links --map maps/guide.ditamap   (--write makes the changes)
```

Two things about this output are worth knowing early:

- A finding has a **category** in brackets (`missing-reference`, `undefined-key`, `terminology`, ...). Categories are
  stable and are what scripts and baselines key on.
- When a broken reference might be repairable, `dita-check` tells you which command would show the repair. That is
  the next step:

```
npx dita-fix links --map maps/guide.ditamap
```

`dita-fix links` never writes until told to. It prints the plan, the edits with line and column, and exits `0` when
every broken reference can be repaired, `1` when something needs a person to decide, and `2` when the command itself
failed. To apply the plan:

```
npx dita-fix links --map maps/guide.ditamap --write
```

## Or start from a config file

Repeating `--map maps/guide.ditamap` on every command gets old. Put a `dita-check.json` in the project folder:

```json
{
  "maps": ["maps/guide.ditamap"]
}
```

Now `dita-check`, `dita-fix links`, `dita-text`, `dita-search` and `dita-mcp` all find the same map without an
argument. The file is optional; every command also works with explicit `--map`, `--root` and `--ditaval`. See
[Projects, roots and configuration](02-projects-and-config.md) for every key.

## Five commands to remember

| Goal | Command |
| --- | --- |
| Find what is broken | `npx dita-check` |
| See a repair without making it | `npx dita-fix links` |
| Move or rename a file safely | `npx dita-fix rename <from> <to>` |
| Search where something is said | `npx dita-search query "some words"` |
| Export text for translation or term work | `npx dita-text --out feed.jsonl` |

`dita-mcp` is not typed at a prompt; an MCP client starts it. See [Working with an AI agent](05-ai-agent.md).

## Installing instead of `npx`

`npx` fetches the latest version each time, which is fine for trying the tools and wrong for CI. In CI, pin the
version you tested:

- As a dev dependency in the docs repository: `npm install --save-dev dita-check` (or `dita-fix`, `dita-text`, ...).
- Or in a CI workflow: `npx dita-check@<version> maps/guide.ditamap`, and the GitHub Action by its `dita-check-<version>`
  tag. The [dita-check README](../../packages/dita-check/README.md#in-ci) has the workflow snippets.

Each package is built, tested and published on its own, and pins exactly the versions of the other packages it
depends on.

## If you see a warning about the root

The tools read only inside a **read root**: the repository the map is in (the nearest folder above it with `.git`),
or, when there is none, the folder of the map. If the map is in `maps/` and the topics are in `topics/` outside any
repository, `dita-check`, `dita-text`, `dita-search` and `dita-corpus` keep the root at `maps/`, refuse the topics
and print a warning saying so. `dita-fix` and `dita-mcp` instead grow that guessed root to cover the files the maps
name that exist, so this layout usually works for them without `--root`; they warn only when a named file lies
outside even the grown root, such as the old path of a moved topic.

The fix is always the same: pass `--root` with the folder of the whole project (or set `"root": "."` in
`dita-check.json`). This is the most common first stumble; [Projects, roots and
configuration](02-projects-and-config.md#the-read-root) explains the details.

## Next

- Adopt the check in CI without fixing the whole backlog: [Checking a project in CI](03-ci-checks.md#adopting-the-check-in-an-existing-project).
- Decide whether the config file makes sense for your repository:
  [Projects, roots and configuration](02-projects-and-config.md).
