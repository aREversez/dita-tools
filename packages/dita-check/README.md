# dita-check

Fails a build when a DITA map is broken. It runs the completeness checks of
[`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core) on a map and on every map and topic it
reaches, and exits with a code a CI job can act on.

> Not published yet: run it from a clone of this repository (`npm ci`, `npm run build`, then
> `node packages/dita-check/dist/cli.js`). Node 20 or later.

```
dita-check <map> [--root <dir>] [--ditaval <file>] [--fail-on error|warning] [--json]
```

```
$ dita-check docs/guide.ditamap
docs/install.dita:15: error: Referenced topic not found: troubleshooting.dita [missing-reference]
docs/install.dita:15: warning: Link target is not referenced in any map: troubleshooting.dita [unreferenced-link]
2 issues: 1 error, 1 warning
```

## What it checks

Everything the completeness check of the VS Code DITA Viewer does by default (broken `href`, `conref` and
`xref`, undefined keys, missing images, links to topics no map reaches, table layout and so on), plus
**duplicate topic ids** and **duplicate keys**, which a build wants and the defaults leave off. The category of
each finding is in square brackets.

It checks references and consistency. It does **not** validate against a schema or a DTD: keep DITA-OT or a
RELAX NG validator in the build for that.

## Exit code

| Code | Meaning |
| --- | --- |
| 0 | Nothing at or above the failing severity. |
| 1 | The project has issues at or above it. |
| 2 | The tool could not do its job: no such map, a folder given as the map or a file as `--root`, a file given as the map that is not a DITA map, a DITAVAL that is not one, is not well-formed or is outside the root, a wrong option. The reason is on stderr; stdout stays empty. |

`--fail-on error` (the default) fails on errors only; `--fail-on warning` fails on warnings too. Findings of
severity `info` never fail a build.

## The read root

A map can name a topic with `../../elsewhere/topic.dita`. So that the check never reads, or reports on, files that
are not part of the project, it reads only inside a **root**: the repository the map is in (the nearest folder
above it that holds a `.git`), or the map's own folder when there is none. `--root <dir>` names it instead; the map
and the DITAVAL must be inside it. A symbolic link inside the root that points outside it is refused too.

A file outside the root is treated as missing, so the reference to it is reported as an error at the place that
names it, and the text report adds a note naming the files that were refused. `--json` lists them in `refused`.
If a project legitimately refers outside its repository, widen the root.

Paths in every report are relative to the root and use `/`, on every operating system.

## `--json`

```json
{
  "findings": [
    { "file": "docs/install.dita", "line": 15, "severity": "error", "category": "missing-reference", "message": "Referenced topic not found: troubleshooting.dita" }
  ],
  "refused": []
}
```

`line` starts at 1. Findings are sorted by file, line and category, comparing character codes, so the order does not depend on the
language of the machine.

## Not in this version

One map per run, no config file, no baseline, no CI annotations. They are the next steps of the plan.
