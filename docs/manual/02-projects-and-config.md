English | [简体中文](zh-CN/02-projects-and-config.md)

# Projects, roots and configuration

This chapter explains what the tools consider to be "the project", how they decide what they may read, and the config
file they share. Read it once; most surprises later come from these rules.

## What the tools see as a project

A run starts from one or more **maps** and crawls from them. Everything the maps reach is part of the run:

- topics a `topicref` or other reference lists;
- topics and elements a `conref`, `conkeyref` or `conrefend` pulls in;
- files a key definition (`keydef`) names;
- maps referenced from another map.

A topic that no map reaches is not read by most tools. `dita-check` can look for such files when `orphans` is set;
`dita-mcp` has an `unreferenced` tool; `dita-fix links` only looks inside reached files. That is why an orphan can go
stale for months without anyone noticing.

Maps are publications. Two maps with different DITAVALs are two different publications: the one that sees content a
DITAVAL leaves out does not hand it to the other. Where a rule depends on the map (key meanings, duplicate ids and
keys, text values), the tools judge per publication.

## The read root

Every tool reads only inside a **root**. The root is decided in this order:

1. `--root <dir>` on the command line.
2. `root` in `dita-check.json`.
3. The nearest folder above the first map that holds a `.git` (the repository).
4. The folder of the first map, when the map is in no repository.

What this means in practice:

- A file outside the root is treated as **not found**: a reference to it is reported as missing at the place that
  names it, and the files that were refused are named in a note (or in `refused` in JSON output). A map or DITAVAL
  passed as an argument must also be inside the root.
- A symbolic link inside the root that points outside it is refused too.
- Outside a repository, the fallback is the map's own folder, which is often narrower than the project (`maps/` beside
  `topics/`). When that happens and no root was named, the tool prints a warning that files the project names were
  not read. Pass `--root` with the folder of the whole project.
- `dita-fix` and `dita-mcp` go one step further when no root was named and there is no repository: before reading, a
  root is grown to cover the files the maps name that exist, so a `maps/` beside `topics/` layout usually works
  without `--root`. The refusal and warning above apply to the other tools, and to `dita-fix` and `dita-mcp` only
  when a named file lies outside even the grown root, such as the old path of a moved topic.
- A root you named is never second-guessed and never warned about.

For a repository, the root is normally the repository root; you rarely need to set it. For a docs folder inside a
larger repository, set `root` to the folder the paths in reports should be relative to.

## Paths and file-name case

- Paths in reports are relative to the root and always use `/`, on every operating system.
- File names are compared the way Linux compares them, on every system. On Windows and macOS `Intro.dita` opens for
  `intro.dita`; the tools report it as a missing file and as wrong capitalization, so a check or baseline on your
  laptop agrees with CI on Linux.

## Several maps and DITAVALs

- `--map` may be given more than once, or `maps` may list several entries in `dita-check.json`.
- Maps that share a DITAVAL are crawled together. A topic that one map links to and another lists is not reported as
  unreferenced in a multi-map run.
- Duplicate topic ids and duplicate keys are judged **per publication**: an English map and a Chinese map of the same
  project can be checked together without false duplicates, because no root map reaches both.
- One crawl takes one DITAVAL. Maps with different DITAVAL files are split into separate runs, and those maps do not
  see each other. A single-map tool that builds on one crawl (`where_used` in `dita-mcp`, for example) refuses a set
  of maps with different DITAVALs rather than guessing.
- `--ditaval <file>` applies to the one map named with it on the command line. If several maps need different
  DITAVALs, list each map as an object in `dita-check.json`:

```json
{
  "maps": [
    "docs/guide.ditamap",
    { "map": "docs/admin.ditamap", "ditaval": "docs/admin.ditaval" }
  ]
}
```

A map named on the command line that the config also lists keeps the DITAVAL the config gives it, so naming the map
by hand does not silently check different content than CI. An explicit `--ditaval` replaces it. For a worked example
with two brands and four maps, see
[Checking a project in CI](03-ci-checks.md#four-maps-two-brands-a-worked-example).

## Keys are per map

A key means nothing outside a map that defines it. When a tool asks about a key (`dita-mcp`'s `key_lookup` or
`list_keys`), or fills keys into text (`dita-text`, `dita-search`, `dita-corpus`), the map matters:

- A topic published by two maps is read in each map's key space. When the text comes out the same both times it is
  reported once; when a key means different words in the other map, both versions are reported, each with its map.
- A key scope prefixes qualified names (`p.name`). A bare key needs a definition outside every scope; a definition
  that only lives inside a scope is listed with its scopes, so a near miss is visible.
- A DITAVAL that excludes a key definition removes the key, and the next definition of that name applies.

## The shared config file: `dita-check.json`

`dita-check.json` is read from the folder the command runs in, or from the path `--config` names; the `root` and
`maps` keys inside it do not change which config file is loaded. It is read strictly: an unknown key, an unknown
check name, an empty `maps` or `terms`, or a value of the wrong type exits with code 2 and names the file and the
key. That is deliberate: a typo should not silently leave a check on that you meant to turn off.

```json
{
  "root": ".",
  "failOn": "warning",
  "baseline": "dita-check-baseline.json",
  "maps": [
    "docs/guide.ditamap",
    { "map": "docs/admin.ditamap", "ditaval": "docs/admin.ditaval" }
  ],
  "checks": { "reportUnreferencedLinks": false, "reportMultipleRefs": true },
  "profiling": { "attributes": { "audience": ["admin", "user"] }, "singleValue": ["platform"] },
  "orphans": { "ignore": ["docs/templates"] },
  "terms": ["terms.json"]
}
```

| Key | Meaning | Used by |
| --- | --- | --- |
| `root` | What may be read and written. | all tools |
| `maps` | A path, or an object with `map` and its `ditaval`. | all tools |
| `checks` | `true` or `false` per core check name; unnamed checks keep their default. | `dita-check`, `dita-mcp` |
| `profiling` | The profiling attributes and values the project allows (see [Checking a project in CI](03-ci-checks.md#profiling-preferences-profiling)). | `dita-check`, `dita-mcp` |
| `failOn` | `"error"` (default) or `"warning"`. | `dita-check` |
| `baseline` | Path to a baseline file (see [Checking a project in CI](03-ci-checks.md#baselines)). | `dita-check` (read); `dita-mcp` rename tools (warn only) |
| `orphans` | `true` or `{ "ignore": [...] }`: also look for topics no map reaches. | `dita-check` |
| `terms` | Path or list of paths to term files. | `dita-check` |

Paths in the file are relative to the folder of the config file. Check names under `checks` are the ones
`@dita-viewer/core` uses: `batchValidate`, `checkNonDita`, `reportOutsideMapFolder`, `reportUnreferencedLinks`,
`reportMultipleRefs`, `checkDuplicateTopicIds`, `reportDuplicateKeys`, `reportUnreferencedKeys`,
`reportUnreferencedReusable`, `reportTableProblems`, `identifyProfilingConflicts`, `reportProfilingPreferences`.
`includeRemote` is refused when it is `true`: web links are never tested and nothing reaches the network.

### How the config and the command line interact

- Precedence is: what the command line names (`--map`, `--root`, `--ditaval`, `--config`), then `dita-check.json`,
  then the repository of the first map, then (outside a repository) the map folder.
- Maps on the command line **replace** the file's `maps` list, they are not added to it.
- A map named on the command line that the config lists keeps the config's `ditaval`; `--ditaval` overrides it.
- Unknown keys are rejected by every tool that reads the file. An older tool facing a newer key exits with 2; upgrade
  the tool.

### Notes for `dita-mcp`

- The config is read once, when the server starts. Restart the server after editing `dita-check.json`.
- `failOn` and `orphans` are accepted and shape-checked, then ignored by the server; terminology belongs to
  `dita-check`.
- `baseline` is read only by the rename tools, to warn when a rename leaves entries behind; it is never rewritten.
- Without `--config`, the server looks for `dita-check.json` in the folder it was started in. When that folder is not
  the project, pass `--config` so its rename warnings are based on the right config.

## Files that are not UTF-8

A map or topic in GBK, UTF-16 or another encoding gets a `non-utf8-file` warning from `dita-check`. Such a file is
left out by `dita-text`, `dita-search` and `dita-corpus`, and `dita-fix` neither searches nor rewrites it. The tools
never transcode files. Save it as UTF-8 and update the `encoding` in the XML declaration to match.

## Libraries, if you are building tooling

Two packages are libraries, not commands, and are only interesting if you write your own tooling on top:

- `dita-project` holds the shared project loading: root detection, the read boundary, DITAVAL reading, path
  reporting and Linux-style file-name case, and the checks that `dita-check` and `dita-mcp` run.
- `dita-refactor` holds the shared edits: the plan of a link repair or rename and the confined, atomic,
  rollback-aware writer.

Both are documented in their READMEs: [dita-project](../../packages/dita-project/README.md) and
[dita-refactor](../../packages/dita-refactor/README.md). One limit is worth knowing: one project at a time per
process, because core's read roots are process-wide.
