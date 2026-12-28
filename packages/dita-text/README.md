# dita-text

> Part of [dita-tools](https://github.com/aREversez/dita-tools#which-tool-do-i-need), a set of command-line and agent
> tools for DITA projects.

A command that prints the text of a DITA project, built on [`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core).
It reads, and writes nothing but the feed. It is the one place that reads DITA for the tools that work on its text:
a terminology check, a translation-memory leverage report, a bilingual corpus.

```
dita-text --map guide.ditamap                       # the feed, on standard output
dita-text --map guide.ditamap --out feed.jsonl      # or in a file
```

It needs Node 20 or later and no editor. It does not validate against a schema; for that keep DITA-OT or a RELAX NG
validator in the build, and [`dita-check`](https://www.npmjs.com/package/dita-check) for the references.

## The feed

JSON Lines: a format record on the first line, then one object per line, one line per block of text, in the order of
the topic files' paths and then of the text in each file.

```
{"format":"dita-text","version":1}
{"file":"topics/intro.dita","line":3,"element":"title","lang":"en-US","text":"About Acme Solver","keys":["product"]}
{"file":"topics/shared.dita","line":4,"element":"p","id":"warn","lang":"en-US","text":"Do not remove the mesh."}
```

| Field | What it holds |
| --- | --- |
| `file` | The file the text is written in, relative to the root and written with `/`. |
| `line` | The line the element starts on, counted from 1. |
| `element` | The tag as written (`p`, `li`, `title`, `entry`, `cmd`, or a specialization's own name). |
| `id` | The element's `@id`, when it has one. A corpus tool pairs blocks by it. |
| `lang` | The `@xml:lang` of the element or of the nearest ancestor that has one, then the map's, then `--lang`; `null` when none says. |
| `text` | The text, with the inline markup flattened into it and every run of white space made one space. |
| `keys` | The keys that supplied some of the text, when there are any. |
| `copy` | `true` on a block kept from a second or later reading of its topic, when its text differs from the first reading; absent otherwise. |

### What a block is

- **A block is an element that holds running text**: paragraphs, titles, list items, definitions, table cells,
  notes, short descriptions, step commands (`cmd`), the alt text of an image, a glossary entry's term and
  definition (`glossterm`, `glossdef`), parameter-list terms and descriptions (`pt`, `pd`), the parts of a hazard
  statement (`typeofhazard`, `consequence`, `howtoavoid`), and the containers that can hold text beside other
  elements (`body`, `section`, `div`). The base type decides, not the tag, so a specialization is a block when its
  `@class` is written in the file (`- topic/p my/foo `). A block inside a block is a record of its own, after the
  one it is in; the outer block keeps only the text it holds directly.
- **Inline elements** (`b`, `ph`, `codeph`, `uicontrol`, `xref`, ...) are part of the sentence they are in. Code-like
  inline elements (`codeph`, `filepath`, `cmdname`, `varname`, `apiname`, `option`, `parmname`, `userinput`,
  `systemoutput`) stay in by default; `buildFeed(scope,
  { inlineCode: 'omit' })` leaves them out, with U+FFFC where each one was, as code blocks are, for a term check that would otherwise read a file name,
  command name or option name as prose. The command's feed keeps them.
- **A `menucascade`** is joined with ` > ` between its items (`设置 > 系统 > 恢复出厂`), so the steps of a menu path
  stay apart; an item with no text adds no separator.
- **Left out**: code blocks (`codeblock`, `pre`, `screen`, `msgblock`), XML comments, draft comments and required
  cleanups, index terms, the prolog and other metadata, the `shape` and `coords` of an image map area (the text of its
  link is read), and blocks that have no text.

### Reuse and keys

- **Reused content is reported once, where it is written.** Text that a `conref`, `conkeyref` or `conrefend` brings
  in is not reported where it is reused, and the element that reuses it gets no record of its own. So a
  sentence you write once and reuse in forty topics is one line of the feed, and a check or a translation memory
  sees it once. The consequence: **a topic that no map reaches reports nothing, so text that only such a topic
  holds is reported nowhere**, even if a conref in a topic that is reached points at it.
- **Keys are filled in**, from the key space of the map the topic is read in, and named in `keys`. A topic that two
  maps publish is read in the keys of each; a block that comes out the same both times is reported once, one that
  differs (a key that means another word in the other map) is reported for both, the later reading with `copy: true`.
  A topic published in several key scopes is read in the first one.
- A reference that fills in nothing (a conref target that is not there, an undefined key) is a **warning** on
  standard error with its file and line; the text around it is still reported. `dita-check` is the tool that fails
  a build on it.

### The DITAVAL

When the run has a DITAVAL (`--ditaval`, or a `ditaval` on a map in `dita-check.json`), an element it excludes is
left out with everything below it, and so is a topic that only excluded topicrefs reach. A map without a DITAVAL is
read whole. Each map is read on its own, so maps with different DITAVAL files can be in one run.
A key definition it excludes defines no key, so the text comes from the next definition of the name.

## Feed format

The first line is a format record, not a block: `{"format":"dita-text","version":1}`. It is there for every run,
including one that found no text, so a consumer can tell a feed that is empty from one that is not a feed. A feed
made by joining several (`cat a.jsonl b.jsonl`) holds one record per part; a consumer skips them wherever they stand.

What a consumer may rely on:

- **Frozen fields:** `file`, `line`, `element`, `text` and `lang` keep their names, types and meaning. Changing any of
  them is a breaking change and raises `version`.
- **May grow:** `id`, `keys` and any field added later, which is optional. A consumer must ignore a field it does not
  know; adding one does not raise `version`.
- A line with `format` and no `file` is a format record. A consumer that sees a `version` higher than it knows should
  stop and say so rather than read on.

## As a library

The command is built on two functions, and a program may use them directly (`buildBlocks`, below, is a third, which the
command does not use):

```ts
import { buildFeed, resolveScope } from 'dita-text';

const scope = resolveScope({ root: 'en', maps: ['en/guide.ditamap'] }, undefined, process.cwd());
const feed = await buildFeed(scope, { lang: 'en-US' });
feed.records; // the records of the feed, without the format record
feed.skipped; // topics that could not be read: the feed is incomplete when this is not empty
const termsOnly = await buildFeed(scope, { lang: 'en-US', inlineCode: 'omit' }); // leave out codeph, filepath, ..., option
```

- **What is API:** `buildFeed`, `buildBlocks`, `resolveScope`, and the types `Feed`, `FeedOptions`, `FeedRecord`,
  `Blocks`, `BlocksOptions`, `SearchBlock`, `GroupKind`, `Scope`, `ScopeArgs` and `MapEntry`. Nothing else in the package can be imported (a deep import fails), and nothing here starts the
  command. A record is the feed's record, so its frozen fields (see "Feed format") are frozen here too.
- `resolveScope(args, config, cwd)` takes the config as `undefined` or as the result of a config reader of your own;
  this package does not export its reader of `dita-check.json`.
- **One call at a time.** `buildFeed` and `buildBlocks` set the read roots of `@dita-viewer/core`, which are process-wide,
  for as long as they run. Two calls at once, for two scopes, would read each other's roots; await one before starting
  the next.

### Blocks for search (`buildBlocks`)

The feed says each text once, where it is written, and leaves code out. That is right for a term check and a translation
memory and wrong for search, which has to find a sentence in the topic where the reader sees it. `buildBlocks(scope,
{ lang })` reads the same project (same maps, keys, DITAVAL and read boundary) and returns `{ blocks, topics, skipped,
unresolved, notes }`, with the other rules of "What a block is" unchanged, and these differences:

- Content a conref brought in is reported **where it appears**: `file` and `line` are the topic that reuses it and the
  line of the element that does, and `reuse` (`{ file, line }`) is where the text is written. `reuse` is absent for text
  written in place. For a block that holds reused text beside its own, `reuse` is where the first reused piece is written.
- `keyed` lists, for text keys supplied, the `key`, its `start` and `end` in `text` and the `file` and `line` of its
  definition.
- A block that holds text a key supplied, and no conref'd text, has as `reuse` the map and line of the definition of
  its first key. A search over the blocks can pick the key of the word it matched from `keyed`.
- A file the maps reach only to reuse from it (by `conref`, `conkeyref` or a resource-only reference, which a `keydef`
  is unless it says `processing-role="normal"`) is not a topic a reader gets, so it has no blocks of its own: its text is
  met in the topics that reuse it, and text in it that nothing reuses is not found. The feed still reports it.
- Code blocks (`codeblock`, `pre`, `screen`, `msgblock`) are blocks of `kind: "code"`, with their line breaks and
  indentation; the rest are `kind: "prose"`.
- Each block says what it sits in: `topic` (`id` and `title` of the nearest topic; a glossary entry's title is its
  `glossterm`), `section` (the titles of what
  encloses it below the file's root topic, outermost first: outer topics, then sections and examples; empty at the top
  of a body), `outerTopics` (how many of the first entries of `section` are those outer topics), `breadcrumbs` (the navigation paths of the map that reach the topic, one for each place the map
  references it: the map's title when it has one (read through the run's DITAVAL), then the `topichead`/`topicref` labels down to the topic, taking
  the topic's own title where a reference gives none, and going on through the outer topics to a nested one; `mapref` is followed and a DITAVAL branch or a `resource-only`
  reference adds no path), `group` (the nearest table, simple table, list, steps or definition list: `kind` and the
  `line` it is at, which is the same for every block of that group, and `item`, a number that tells its rows or items
  apart), and `map` (the root map whose crawl reached the topic).

A topic that two maps publish is read once per map, with that map's keys and DITAVAL, and its blocks are **not** folded:
each says its `map`. The blocks are in the order of the paths. This is not the feed's format and is not frozen: it is
the input of `dita-search`, which comes with it.

## Exit code

`0` no topic failed, `1` a topic that a map reaches could not be read or parsed, or is not UTF-8 (a GBK or UTF-16 file
would read as replacement characters, so its text is left out), so the feed is incomplete (it holds the rest, and
standard error says which topic and why), `2` the command failed.

Files that a root guessed from the map kept the tool from reading (a project with `maps/` beside `topics/`, outside a
repository) are a warning and not a failure: the exit code stays `0` and the feed is usable, so pass `--root` when
the warning appears. A root you named (`--root`, or `root` in `dita-check.json`) is a decision and is not warned about.

## The project

`dita-text` reads the same `dita-check.json` as `dita-check`, `dita-mcp` and `dita-fix`: `root`, and `maps` (each
with an optional `ditaval`). It reads the file as strictly as `dita-check` does: an unknown key, or the name of a
check core does not know, is an error. Precedence: what the command line names (`--map`, `--root`, `--ditaval`),
then `dita-check.json`, then the repository of the first map, then, when the map is in no repository, the map's own
folder. Nothing outside the root is read, so with that last fallback a project whose maps sit beside its topics
(`maps/` and `topics/`) is only partly in view, and the topics outside are not in the feed. `dita-text` says so in a
warning on standard error when it had to leave files out of a root it guessed; pass `--root` with the folder of the
whole project.

Names are compared as Linux compares them, on every system, so what is read here is what a Linux CI job reads.

## Troubleshooting

| You see | Why | What to do |
| --- | --- | --- |
| `no repository was found above the map` | Nothing named a root and there is no `.git`, so the root was taken from the map and files the project names lie outside it. | Pass `--root` with the folder of the whole project. |
| `is outside the root` | A map, DITAVAL or path is not below the root. | Widen `--root` (or `root` in `dita-check.json`), or name a path inside it. |
| `not a DITAVAL file` | The file given as a DITAVAL has another root element. | Give the `.ditaval` file, whose root element is `<val>`. |
| `filled in nothing` | A conref target is missing, or a key is not defined for this use. | Start from the root map that defines the key, and check that no DITAVAL leaves the definition out. |
| `is not valid UTF-8` | The text of the file is left out, the feed is incomplete and the exit code is `1`. | Save the file as UTF-8 and change the `encoding` in its XML declaration to match. |

## Limits

- Only topics are read. The titles, navigation titles and short descriptions that a **map** holds (`topicmeta`) are
  not in the feed.
- Text is not extracted from images, from the attributes of an element, or from content a `<foreign>` element
  holds.
- Generated text (the label of a note, the title an empty link takes from its target) is not in the source and is
  not reported.
- Custom specializations need `@class` written in the files, as everywhere in `@dita-viewer/core`.

## Options

```
--map <file>      a map to start from; may be given more than once
--root <dir>      what may be read
--ditaval <file>  apply a DITAVAL file to every map of the run
--config <file>   read this config file instead of dita-check.json
--lang <code>     the language of text that neither its topic nor its map gives one
--out <file>      write the feed to this file instead of standard output
```
