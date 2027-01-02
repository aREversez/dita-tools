# Changelog

All notable changes to `dita-text`.

## 0.11.0 - 2027-01-02

### Changed

- `@dita-viewer/core` 1.13.0 and `dita-project` 0.8.0 (its delegation to core; see its changelog). What is read and
  printed is the same.
- `dita-check.json` accepts the optional `profiling` key (see `dita-check`'s changelog), so one config file works
  across the tools; `dita-text` reads and shape-checks it, and does not run the profiling checks.

## 0.10.0 - 2027-01-01

### Output

- `@dita-viewer/core` 1.12.0 fills in an empty `<term keyref>` or `<abbreviated-form keyref>` whose key names a
  glossary entry: the term takes the entry's `glossterm`, the abbreviated form its `glossAcronym` (else the
  `glossterm`), and the text follows a `conref`/`conkeyref` chain in the entry. A `keyref="key/elementid"` resolves
  through its key instead of being reported `undefinedKey`. The `noText` and `undefinedKey` warnings for those refs
  are gone. Checked on the real projects before the release: the userguide's 138 glossary `noText` refs (98 with
  `editor-sa.ditaval`) and the built DITA-OT docs' 8 `key/elementid` refs now read their text, with unchanged block
  counts.

### Changed

- `dita-project` 0.7.1.

## 0.9.3 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.11.0 and `dita-project` 0.7.0. What is read and printed is the same.

## 0.9.2 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.10.0 and `dita-project` 0.6.1. What is read and printed is the same.

## 0.9.1 - 2026-12-31

### Changed

- `@dita-viewer/core` 1.9.0 and `dita-project` 0.6.0. What is read and printed is the same.

## 0.9.0 - 2026-12-28

### Added

- A block kept from a second or later reading of its topic, when its text differs from the first reading, now carries
  `copy: true` in the feed. The field is optional and the feed version stays 1; the text and order of records do not
  change. The `feed-two-maps.jsonl` golden file is updated for the field.

### Changed

- `dita-project` 0.5.0.

## 0.8.0 - 2026-12-27

### Fixed

- Glossary entries (`glossentry`) now yield blocks for `glossterm` and `glossdef`, parameter lists yield `pt` and
  `pd` blocks, and hazard statements yield `typeofhazard`, `consequence` and `howtoavoid` blocks, instead of their
  text being dropped or run into the enclosing block. Core's tag map gives these their own base types, while their
  DTD classes are the block types `topic/title`, `topic/abstract`, `topic/dt`/`topic/dd`, `topic/note` and `topic/li`.
- A glossary entry's `glossterm` is its title in search (`topic`, `section` and breadcrumbs) and for nested topic
  titles, instead of an empty title.
- Search `breadcrumbs` read a map's title through the run's DITAVAL: a branch the DITAVAL excludes, such as a
  `<ph>` in a bookmap's `<mainbooktitle>`, adds no text, so a title chosen by profiling attributes is no longer a
  concatenation of every product branch.

## 0.7.1 - 2026-12-25

### Changed

- `@dita-viewer/core` 1.8.0 and `dita-project` 0.3.0. What `dita-text` does and prints is the same.

## 0.7.0 - 2026-12-24

### Added

- Search blocks have `breadcrumbs`: the navigation paths of the map that reach the topic, one for each place the map
  references it, from the map's title down to the topic (following `mapref`, `topichead`/`topicref` labels, `keyref`
  targets and the topic's title when a reference gives none; DITAVAL-excluded and `resource-only` branches add none).
  A nested topic's path goes through the topics around it, and `outerTopics` says how many entries of `section` those
  are. A `keyref` target is resolved in the key scope of the reference. The breadcrumbs are not in the feed.

### Changed

- `@dita-viewer/core` 1.7.0 and `dita-project` 0.2.1. A topic that only a map referenced as `resource-only` reaches is no
  longer published: the feed marks it so, and it has no search blocks.

### Fixed

- A U+FEFF inside a word is dropped, in the feed and in search blocks. It was turned into a space, so the word reached
  search and the terminology check as two.

## 0.6.0 - 2026-12-24

### Added

- `buildFeed(scope, { inlineCode: 'omit' })` leaves out the code-like inline elements `codeph`, `filepath`,
  `cmdname`, `varname`, `apiname`, `option`,
  `parmname`, `userinput` and `systemoutput`, as code blocks are left out, so a term check does not read a file
  name, command name or option name as prose. U+FFFC marks where each one was, so the words around it are not
  read as one phrase. The default is `keep`, so the feed and its golden files are unchanged.
- Accepts `"terms"` in `dita-check.json`, used by `dita-check`'s terminology check, and checks its shape like the
  other readers of that file. Before, a config with it exited 2 as an unknown key.

## 0.5.0 - 2026-12-23

### Added

- The `group` of a search block has `item`, a number that tells the rows, list items, steps or definition entries of the
  group apart.

## 0.4.0 - 2026-12-22

### Fixed

- `buildBlocks` said where only the first key of a block is defined. A block with text keys supplied now also has
  `keyed`: each key, where its text is in the block, and where it is defined. The feed is unchanged.
- Under a DITAVAL, a key still took its text from a definition the DITAVAL excludes, when that one came first in the
  map. The excluded definition now defines no key, in the feed, the search blocks and the corpus, and the next one
  counts. A key with no definition left fills in nothing and is warned about where the text is kept; a reference
  inside excluded content is no longer warned about.
- `buildBlocks` gave a file that is only reused from (a conref or resource-only target) blocks of its own, listed under
  maps that do not publish it, so `dita-search` found the same text twice. Such a file now has no blocks of its own;
  its text is found in the topics that reuse it. The feed is unchanged.
- A search block whose text a key supplied had no `reuse`. It now names the map and line of the key definition; text a
  conref brought in still names where the conref's source is.
- The `shape` and `coords` of an image map area (`rect`, `10,20,30,40`) were read as words of the paragraph holding the
  image map, in the feed, the search blocks and the corpus. They are left out; the text of an area's link is read.
- A `menucascade` (a menu path such as 设置 > 系统 > 恢复出厂) was written as its items run together, with no space or
  separator (`设置系统恢复出厂`). Its items are now joined with ` > `, in the feed, the search blocks and the corpus.
- A `dita-check.json` that starts with a byte order mark (PowerShell 5's `Out-File -Encoding utf8` and older editors
  write one) was refused with "Unexpected token" and a character that cannot be seen. The mark is now ignored, in the
  config of every tool.
- A topic that is not UTF-8 (a GBK or UTF-16 file) was read with U+FFFD in place of its bytes, and the feed, the search
  blocks and everything built on them (`dita-search`, `dita-corpus`) held those characters as if they were the words,
  with exit code 0 and no warning. Such a topic is now not read: it is listed in `skipped` and `dita-text` exits 1, as
  it does for a topic that cannot be parsed, and the other topics are read as before. A topic that holds U+FFFD
  written as UTF-8 is read. Needs `dita-project` with `decodedWithoutLoss`.

### Changed

- `@dita-viewer/core` 1.6.0, for the DITAVAL filter of its key map.

## 0.3.1 - 2026-12-21

### Fixed

- A missing file under a root that is reached through a symbolic link (macOS: `/tmp`, `/var`) is a missing file, as it
  is anywhere else, and not one "outside the read root". The feed is otherwise the same.

### Changed

- `dita-project` 0.1.1, which the change above comes from.

## 0.3.0 - 2026-12-20

### Added

- A library entry: `import { buildFeed, resolveScope } from 'dita-text'`, with the types of a record and of a scope. It
  is what the command is built on, so a tool that needs the feed of a project (a bilingual corpus is the first) no
  longer has to run the command and read its output. Nothing else in the package is importable, and importing the
  entry does not start the command. `buildFeed` sets process-wide read roots while it runs, so it is one call at a
  time; the README says so.
- `buildBlocks`, a second export for search: the same project as the feed, but content a conref brought in is reported
  where it appears (with `reuse`, where it is written), code blocks are included (`kind: "code"`), and each block says
  its topic, its sections, the table or list it is in, and the map that reached it. The feed is not changed: its bytes
  for a fixture project are held by a golden test.

## 0.2.0 - 2026-12-19

### Fixed

- A map named with `--map` that `dita-check.json` lists too keeps the DITAVAL the config gives it, whatever the
  capitalization it is spelled with on a file system that ignores case (Windows, macOS). It was matched by the text
  of its path, so `--map Guide.ditamap` for a config that lists `guide.ditamap` was another map, and the feed was made
  without the DITAVAL: it carried the text that the check leaves out. The map is matched as `dita-mcp` and
  `dita-fix` match it, with `samePath` of `dita-project`.

## 0.1.0 - 2026-12-18

### Added

- `dita-text`: prints the text of a DITA project as JSON Lines, one record per block of text (a paragraph, a list
  item, a title, a table cell, a step command, ...) with its file, line, element, `@id`, language and text, and the
  keys that supplied part of it.
- Content that a conref brings in is reported once, where it is written, and not where it is reused. Code blocks,
  comments, index terms and the prolog are left out.
- Keys are filled in from the key space of the map a topic is read in. Each map of a run is read on its own, so
  maps can have DITAVAL files of their own; an element a DITAVAL excludes is left out.
- Reads `root` and `maps` from `dita-check.json`, as the other tools of this repository do.
- Exit code `1` when a topic that a map reaches could not be read or parsed, so a feed that is incomplete does not
  look complete. A reference that fills in nothing is a warning on standard error.
- A warning on standard error when the root is only the folder of the map (no `--root`, no `root` in
  `dita-check.json`, no repository above the map) and the project names files outside it: those topics are not in
  the feed, and the warning says to pass `--root`. The exit code is not changed by it.

- The first line of the feed is a format record, `{"format":"dita-text","version":1}`, also when no text was found.
  The README says which fields are frozen (`file`, `line`, `element`, `text`, `lang`) and which may grow; a breaking
  change to a frozen field raises `version`. A consumer that reads every line as a block must skip it.

### Changed

- Project loading (the root, the read boundary, DITAVAL, paths and file-name case) comes from the new package
  `dita-project`, which `dita-text` shares with the other tools, in place of a copy kept in step by hand. What it does
  and what it reports are as they were.
