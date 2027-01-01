# Plan: one entry point for the dita tools

Evaluated 2026-12-24 against `dev` at `43410df` (`npm run verify` green on Linux, Node 22, npm 10.9.9). Nothing was
published, no version was raised and no package was changed. `npm run check:pack` was not run.

## 1. Verdict: GO, with changes

A thin `dita-tools` package is feasible. Four points of the original task need to change first.

| The task assumes | What is true | Change |
| --- | --- | --- |
| 8 tools, so 8 `npm install -g` commands | 6 packages have a command. `dita-project` and `dita-refactor` are libraries and arrive as dependencies. `npm i -g` also takes several names at once. | List 6 tools, and the 2 libraries apart. |
| A meta-package gives the user the tools | A global install links only the top package's `bin`. A package depending on all 6 tools linked **no** command. | It needs its own command that dispatches. |
| `dita-tools install` and `update` manage the tools | With the tools as dependencies there is nothing to install, and they are updated by updating `dita-tools`. | Drop `install`. `update` only prints what to run. |
| Distribution comes before discovery | The stated problem is discovery, and it can be fixed without a new package. | Do discovery first. |

Two names are ruled out for the command:

- `dita-check`, `dita-fix` and the other tool names. With a meta-package that declared `dita-check`, installing it beside
  a global `dita-check` failed with `EEXIST`, in both orders.
- `dita`. It is the name of the DITA-OT command, which many users of these tools have on `PATH`.

**Is it worth building?** The gain over `npm i -g dita-check dita-fix ...` is one name to remember, one `npx` entry and
`doctor`. That is real but small, and nothing here shows that users have asked for it. Stage A is worth doing either
way. Stages B and C are a product decision.

## 2. Findings

### 2.1 Packages

All are unscoped, MIT, `"engines": {"node": ">=20"}`, `publishConfig.access: public`, and published with provenance.
The version on npm equals the version in `packages/<name>/package.json` for all eight.

| Package | Version | `bin` (`./dist/cli.js`) | `exports` | Dependencies in this repo (exact pins) |
| --- | --- | --- | --- | --- |
| `dita-project` | 0.7.1 | none | library | none |
| `dita-refactor` | 0.8.4 | none | library | project 0.7.1 |
| `dita-text` | 0.10.0 | `dita-text` | library | project 0.7.1 |
| `dita-check` | 0.20.0 | `dita-check` | `./terminology`, `package.json` | project 0.7.1, text 0.10.0 |
| `dita-fix` | 0.8.4 | `dita-fix` | `package.json` only | project 0.7.1, refactor 0.8.4 |
| `dita-search` | 0.6.0 | `dita-search` | library | text 0.10.0 |
| `dita-corpus` | 0.5.0 | `dita-corpus` | library | text 0.10.0 |
| `dita-mcp` | 0.18.0 | `dita-mcp` (MCP server over stdio) | `package.json` only | project 0.7.1, refactor 0.8.4, search 0.6.0 |

All but `dita-corpus` also pin `@dita-viewer/core` 1.12.0. `dita-mcp` pins `@modelcontextprotocol/sdk` 1.32.2 and `zod`
4.6.7.

### 2.2 Releasing and versions

- A tag `<package>-<version>` starts `.github/workflows/release-<package>.yml`: `npm ci`, `release-tag.cjs` (tag,
  version and dated changelog entry agree), `npm run verify`, the package's `check:pack`, `npm publish --provenance`
  through OIDC trusted publishing. No token is stored.
- `npm run release` (`scripts/release.cjs`) tags every version that is not on npm, in dependency order.
- The first version of a package is published by hand, then the trusted publisher is set up.
- Each package has its own version (all 0.x) and `CHANGELOG.md`.
- Versions are already coupled by exact pins, and `scripts/check-pack.cjs` refuses a pin that differs from the
  workspace version. The last release commit (`43410df`) released all eight together.

### 2.3 What a ninth package has to satisfy

A stub `packages/dita-tools` was added to a copy of the repo:

- `build-graph.test.cjs` fails: it needs a `tsconfig.json`, and its `references` must equal the dependencies.
  `dita-check`, `dita-fix` and `dita-mcp` are not `composite`, so referencing them would mean editing their
  `tsconfig.json`.
- `check-pack.test.cjs` fails without `scripts/check-pack.cjs`.
- `troubleshooting.test.cjs` fails without `README.md`.
- `release.cjs` will also need `scripts/release-tag.cjs`.
- The root `package.json` is already named `dita-tools` (private). npm 10 accepted a workspace of the same name, but
  renaming the root to `dita-tools-workspace` avoids confusion.

### 2.4 Name

On 2026-12-24 the registry answered 404 for `dita-tools`, `ditatools`, `dita_tools` and `dita.tools`. That does not
guarantee that npm will accept the name, and the only reservation is a publish. Publish a working MVP, not an empty
placeholder. If npm refuses the name, fall back to a scoped one.

## 3. Decisions

### 3.1 Shape: bundle, not manager

`dita-tools` depends on the 6 command packages at exact versions and declares one `bin`, `dita-tools`.

| Alternative | Why not |
| --- | --- |
| No dependencies; `dita-tools install` runs `npm i -g` | A program that runs global installs meets permissions, version managers and Windows file locks, and the combination installed is whatever npm has that day. |
| Plain `dependencies`, no code | Puts no command on `PATH`. |
| Documentation only | Solves discovery (stage A) and nothing else. A valid place to stop. |

The cost: the whole suite is installed to run one tool (33 MB measured). Someone who wants one tool installs that tool.

### 3.2 Invocation: run the dependency's `bin` in a child process

```
require.resolve('dita-check/package.json')  ->  read "bin"  ->  spawn(process.execPath, [bin, ...args], { stdio: 'inherit' })
```

A spike did this from a global install: `--version` of all 6, exit code 2 from `dita-check` on a missing map, and an MCP
`initialize` exchange with `dita-mcp` all came through. The `bin` field is each package's public contract, and every
package already exports `./package.json`, so **no existing package changes**. Running `node` on the file also avoids the
`.cmd` shims of Windows.

| Alternative | Why not |
| --- | --- |
| `import()` the `dist/cli.js` in the same process | Saves a process, but relies on an internal path and on each CLI running on load. |
| Library calls | `check`, `fix` and `mcp` export no library. It means changing them and writing their option parsing twice. |
| `npx <tool>` | Needs the network and picks an unpinned version. |

The dispatcher must pass `SIGINT` and `SIGTERM` to the child and end the way the child ended. The spike does not do
this yet. It matters for `dita-mcp`, which a client stops.

### 3.3 Versions: exact pins, released last

- `dependencies` is the compatibility manifest: exact versions, as everywhere else in the repo. No second file.
- A tool can release alone. `dita-tools` picks it up at its own next release. Its version is raised by the largest kind
  of change it picks up.
- `release.cjs` already orders it last, because it depends on the others.

| Alternative | Why not |
| --- | --- |
| Caret ranges | Would install patch versions never run together. |
| `npm-shrinkwrap.json` | Would also freeze third-party code, at the price of one more file to keep right. Not needed for the pins of this repo, which are exact all the way down. |

"Tested together" covers the `dita-*` packages, core, the MCP SDK and zod. The SDK's own dependencies still float.

Two consequences to handle:

1. `check-pack.cjs` requires every pin to equal the workspace version, so **every version bump of a tool must edit
   `packages/dita-tools/package.json` too**. A small script, like `bump-core`, keeps this mechanical.
2. If the pins change and the version of `dita-tools` does not, `release.cjs` skips it as already published, and npm
   keeps the old set without a word. `release.cjs` must refuse when the published version's `dependencies` differ from
   the manifest.

## 4. Command specification

| Command | Behaviour |
| --- | --- |
| `dita-tools <check\|corpus\|fix\|search\|text\|mcp> [args]` | Runs that tool with `args` unchanged. |
| `dita-tools list [--json]` | Each tool: name, one line of purpose, installed version. |
| `dita-tools doctor [--online] [--strict] [--json]` | The checks below. Offline unless `--online`. |
| `dita-tools update` | Prints the installed version and `npm install --global dita-tools@latest`. Changes nothing. |
| `dita-tools --help`, `--version` | Before a tool name these belong to `dita-tools`, after it to the tool. |

`doctor` checks:

| Check | Level |
| --- | --- |
| Node is 20 or later | error |
| Each of the 6 resolves, and its `bin` file exists | error |
| Each resolved version equals the pin | error |
| One version of core and of each `dita-*` package inside the install | error |
| A global install of a tool at another version than the bundled one, so `dita-check` and `dita-tools check` can disagree | warning |
| `--online`: a newer `dita-tools` is on npm | warning |

Exit codes follow `dita-check`: 0 nothing wrong, 1 problems found (warnings count only with `--strict`), 2 the command
itself failed or was used wrongly. A tool run keeps the tool's own exit code.

Known limit: the tools' messages say such things as `run dita-corpus --help`, and someone who installed only
`dita-tools` has no `dita-corpus` on `PATH`. Accept this in the MVP and say in the README to put `dita-tools` in front.

## 5. Discovery

**Entry README** (`packages/dita-tools/README.md`, and the same use-case table in the root README):

| I want to | Use |
| --- | --- |
| Fail CI on broken links, undefined keys, duplicate IDs or forbidden terms | `dita-check` |
| Repair broken links, or rename and move files without breaking them | `dita-fix` |
| Let an AI agent inspect and change a DITA project | `dita-mcp` |
| Find where something is said, or cut chunks for retrieval | `dita-search` |
| Get the text out for terminology or translation work | `dita-text` |
| Pair two language versions into a translation memory | `dita-corpus` |

Below it: the catalog of 6 tools with npm links, the 2 libraries apart, install and `npx` lines.

**For someone who arrives at `dita-mcp`:**

- Put the same short block near the top of all 8 package READMEs: "Part of dita-tools", one line, and an absolute link to
  the catalog. Today the READMEs link only to one or two neighbours each.
- Add the keyword `dita-tools` to all 8 `package.json` files.
- Both change existing packages, and both appear on npm only with each package's next release. Ride a planned release
  rather than make one for this.
- `homepage` points at `tree/main/`, and `main` is behind `dev` (the README of `dita-search` on `main` lacks
  breadcrumbs, released in 0.4.0). Merge `dev` into `main` as part of releasing.
- Keep `npx dita-mcp` in MCP client configurations. It installs less than `npx dita-tools mcp`.

## 6. Roadmap

Effort is size of change: S is under 50 lines, M is 50 to 300. Each row is one patch unless noted.

| Stage | Task | Size | Needs | MVP |
| --- | --- | --- | --- | --- |
| **A. Discovery** | A1 README block and keyword in the 8 packages | S | none | yes |
| | A2 Use-case table in the root README | S | none | yes |
| | A3 Merge `dev` into `main` | by hand | A1, A2 | yes |
| **B. Distribution** | B1 Package with dispatcher, signals and `list`, with tests | M | none | yes |
| | B2 What the repo requires: tsconfig and `build-graph` rule, `check-pack`, `release-tag`, workflow, README, RELEASING, CHANGELOG | M | B1 | yes |
| | B3 `release.cjs` refuses changed pins at a published version; script that syncs the pins | S | B2 | yes |
| | B4 First publish by hand, set up the trusted publisher | by hand | B3 | yes |
| **C. Management** | C1 `doctor` | M | B1 | no |
| | C2 `update` | S | B1 | no |

For B2, the simplest rule is that `dita-tools` imports nothing from the tools, so it gets a `tsconfig.json` without
`references`, and `build-graph.test.cjs` exempts it by name. That leaves the other packages' build settings alone.

B3 comes before the first publish so that no release can go out stale.

`check:pack` of `dita-tools` should install the tarball into an empty project and run `--version` of all 6 through it.

## 7. Risks

| Risk | Handling |
| --- | --- |
| Release work grows: a ninth package, and a pin edit on every tool release | The sync script and the check of B3. If it is still a burden, stop at stage A. |
| A bundled tool and a global one of another version disagree about a project | No command name is shared; `doctor` warns. |
| Signal and exit handling differ on Windows | Test in the existing matrix, which already covers it. No new CI axis is needed. |
| Someone else takes the name first | Publish when B is decided. |
| The `EEXIST` and bin-linking results are from npm on Linux only | Repeat in `check:pack` or by hand on Windows. |

## 8. Open questions

Defaults in brackets.

1. Build the package, or stop after stage A? (A now; B only if one install name is worth a ninth release.)
2. All 6 tools in the bundle, including `dita-corpus`? (Yes.)
3. `doctor` in the first version? (No.)
