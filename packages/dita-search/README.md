# dita-search

> Part of [dita-tools](https://github.com/aREversez/dita-tools#which-tool-do-i-need), a set of command-line and agent
> tools for DITA projects.

Keyword search over the text of a DITA project as a reader meets it: conrefs and keys filled in, DITAVAL applied, in
English and Chinese. Every hit is a block of text with the file and the line where it appears.

```
dita-search query "installer" --map guide.ditamap
dita-search index --map guide.ditamap --out search-index.json
dita-search query installer --index search-index.json
dita-search chunks --map guide.ditamap --out chunks.jsonl
```

The plan is in [`docs/plans/search-plan.md`](https://github.com/aREversez/dita-tools/blob/dev/docs/plans/search-plan.md).

The text comes from [`dita-text`](../dita-text) (its search export, `buildBlocks`): what a reader sees, so a paragraph
that a conref brings into a topic is found in that topic, with `reuse` saying where it is written (for text a key supplies, where the key that matched is defined). Code blocks are
searched too, ranked lower.

## The command

```
dita-search query <words> [options]
dita-search index --out <file> [options]
dita-search chunks [options]
```

Where to look, as for `dita-text`. A relative path is read from the current folder, not from `--root`: run the command
in the project's folder, or give absolute paths.

| Option | |
| --- | --- |
| `--map <file>` | A map to start from, relative to the current folder; may be given more than once. Default: the maps of `dita-check.json`. |
| `--root <dir>` | What may be read. Default: the root of `dita-check.json`, else the repository of the first map. |
| `--ditaval <file>` | Apply a DITAVAL file to every map of the run. |
| `--config <file>` | Read this config file. Default: `dita-check.json` in the current folder, if there is one. |

`query` options:

| Option | |
| --- | --- |
| `--index <file>` | Query a saved index instead of reading the project. Not with the options above. |
| `--lang <code>` | Only text in this language (`en` matches `en-US`). When the project is read, text that names no language is taken to be in this one. |
| `--in <path>` | Only files whose path starts with this. |
| `--kind <kind>` | `prose` or `code`. |
| `--element <tag>` | Only this element, as written (`p`, `title`, …); may be given more than once. |
| `--limit <n>`, `--offset <n>` | Page through the hits; the default limit is 20. |
| `--json` | Print `{"total": n, "hits": [...]}` instead of lines. |

A hit is printed as `file:line: snippet`, so an editor can open it, followed by one indented line for each publication
path that reaches the topic: the map title, the titles on the way down to the topic, then the section. A hit whose text
a conref brought in ends with `(written at file:line)`. The count goes to standard error.

`index` writes the index to `--out`. `chunks` writes the chunk feed (below) to standard output, or to `--out`, and takes
`--max-chars <n>` (default 1200). Those two files are all the command ever writes.

**Exit code:** `0` done (a query that finds nothing is done), `1` a topic a map reaches could not be read, so its text
is not in the index or the chunks (the hits, or the file, are still written, and the run says so), `2` the tool failed or
was misused.

## The chunk feed

`dita-search chunks` cuts the text of a project into pieces for a retrieval system (embeddings, a vector store, an
answer engine) and writes them as JSON Lines. Nothing here embeds anything: the models stay outside this repository, and
the seam is this file, as it is for `dita-text` and `dita-corpus`. The first line is the format record:

```
{"format":"dita-chunks","version":1}
```

then one object per chunk:

```
{"id":"c-4f2a…","textHash":"9b1c…","file":"topics/install.dita","line":12,"endLine":19,
 "topic":{"id":"install","title":"Installing the application"},"section":["System requirements"],
 "kind":"section","text":"System requirements\nThe application requires Windows 11 or later.\nAt least 8 GB …",
 "maps":["guide.ditamap"],"lang":"en-US","prev":"c-1d03…","next":"c-8e77…"}
```

**Frozen from the first release:** `id`, `textHash`, `file`, `line`, `topic`, `section`, `text`, `maps`. **May grow:**
`endLine`, `kind`, `lang`, `prev`, `next`, and anything added later; a reader ignores what it does not know.

| Field | |
| --- | --- |
| `id` | `c-` and 16 hex digits: a hash of the file, the section and the text. It does not change when the lines above shift, and it changes when the text does. The same words twice in one section get different ids. |
| `textHash` | 16 hex digits: a hash of the text alone, so a consumer can skip an embedding it already has for the same words in another place. |
| `file`, `line`, `endLine` | Where the chunk appears: the file, the line of its first block and the line of its last block. Text that a conref brings in is at the topic that reuses it. |
| `topic` | The nearest topic: its `id` (when it has one) and its title. |
| `section` | The titles of what encloses the chunk below the root of the file: outer topics, then the section or example. Empty at the top of a body. |
| `kind` | `topic` (the title and the short description), `section` (a section, an example, or the body of a topic without one, or a part of one), or, for a piece longer than the limit that is not cut: `group` (a row or item of a group), `code` or `block` (a paragraph). |
| `text` | The blocks of the chunk, each as `dita-text` reads it, joined by a line feed. A section's title is the first line of its first chunk. Code keeps its line breaks. |
| `maps` | The root maps that publish it. A topic that two maps publish is one chunk when they read the same text, and two when a DITAVAL made them differ. |
| `lang` | The first language the blocks name, or `null`. |
| `prev`, `next` | The neighbours in the same topic, left out at the ends of the chain. A nested topic is its own chain. |

The rules, in this order:

1. The title and the short description of a topic are one chunk.
2. Each section (or example, or the body of a topic that has none) is one chunk.
3. A chunk longer than `--max-chars` (default **1200 characters**, counted as characters and not as bytes or UTF-16
   units; a model counts tokens, which this tool does not know) is split **at block boundaries**, never inside a block.
4. A table, a list, steps or a definition list longer than the limit is split between its rows or items. A row or item,
   a code block and a paragraph are never split: one longer than the limit is its own chunk, and its `kind` says so. A
   later part of a split table does not repeat its title or header row.
5. There is no overlap in the text: a sentence is in one chunk. `prev` and `next` let a consumer add as much of a
   neighbour as it wants.

Reused text is in each chunk it is reused in, in the section it is in there: a system answers from where the reader is.

Limits: the nesting of a list that holds a table is not known (a block says only its nearest group), so such a list may be
cut around the table; two adjacent sections with the same title are told apart by the second title block, so a figure title that repeats its section's title splits the section; for a chunk that two maps share, `prev`
and `next` are those of the first map.

## The query

- Words: every one must be in the block. `dita-search query save as` needs both.
- `"a phrase"` in quotes (the shell must pass the quotes on, so `'"save as"'`): the words next to each other, in order.
- A `*` at the end of a word: words that start with it.
- A hyphen, a slash or a dot inside a word is part of it, and the word is cut as the text is cut (`C++` is `c`).
- There is no OR, no NOT, no fuzzy matching and no regular expression.

Words are cut the same way in the index and in the query: letters are lower-cased and made NFKC (a fullwidth word is
found by the ASCII word), and a Han character is a word of its own, so Chinese is searched by the character. A
dictionary cuts by context (`工作区` is one word in one sentence and `工作`, `区` in the next), and a query that is cut
another way than the text would not find it. A bare query word of Chinese is read as the words a dictionary cuts it into,
and each must be in the block, in any order and apart: `工作区权限` finds `工作区访问权限`, and `同步失败` finds a block that
has `同步` and `失败` anywhere in it, ranked below one that has them together. Put them in quotes to have the characters
next to each other: `"同步失败"` is that string and no other. A single character is a word (`区` finds every block with
it).

Hits are ranked by BM25 over blocks. A topic title counts three times, a section title and a short description twice,
code 0.7, and the words of the query next to each other add a bonus. Equal scores are ordered by file and line, so the
same project gives the same order every time.

Each hit also carries `breadcrumbs`: every place the topic is published, as `{ "map": "guide.ditamap", "path":
["User Guide", "Managing Documents", "Saving documents"] }`, outermost first. A topic that two maps publish has one
for each map, and a topic a map references in two places has two for that map; the paths are sorted by map and path.
The map's own title starts a path when it has one, each `topichead`/`topicref` label comes next (the topic's title
when the reference gives none), `mapref` is followed, and a DITAVAL-excluded or `resource-only` branch adds no path.
The hit's `topic` and `section` are the rest of the trail inside the topic, so a reader can show
`Guide > Managing Documents > Saving documents > Procedure`.

## The library

```ts
import { resolveScope } from 'dita-text';
import { buildChunks, buildSearchIndex, serializeChunks, SearchIndex } from 'dita-search';

const { index, skipped } = await buildSearchIndex(scope, { lang: 'en-US' });
const { total, hits } = index.query('save as', { kind: 'prose', limit: 10 });
const { chunks } = await buildChunks(scope, { maxChars: 800 });   // the objects of the chunk feed
fs.writeFileSync('chunks.jsonl', serializeChunks(chunks));
fs.writeFileSync('search-index.json', JSON.stringify(index));
const again = SearchIndex.fromJSON(JSON.parse(fs.readFileSync('search-index.json', 'utf8')));
```

`buildSearchIndex` also returns `topics`, `unresolved` and `notes` as `dita-text` reports them. `skipped` lists the
topics that could not be read; when it is not empty the index lacks their text.

Hits carry `file`, `line`, `element`, `kind`, `score`, `topic`, `section`, `snippet`, `matches` (offsets into the
snippet), `maps`, `breadcrumbs` (`{ map, path }` entries, one for each publication path that reaches the topic),
`outerTopics` (how many of the first entries of `section` are topics around this one), `reuse` and `keys` (each key that supplied text of the block: `key`, `file`, `line`). `SearchIndex.build(blocks)` takes
the blocks of `dita-text`'s `buildBlocks` too; a hand-made `IndexBlock` may name its `breadcrumbs` as `string[][]`.

The saved index holds the blocks, not the terms, and has a format record, `{"format":"dita-search-index","version":3}`.
The terms are made when it is loaded, so a file saved by one version of Node is searched with the words of the version
that asks.

The version goes up when the saved form or what is extracted into it changes, and an index of another version is
refused: build it again. A file made by `index` or `buildSearchIndex` also records what built it, in `built`: the
versions of `dita-search`, `dita-text` and `@dita-viewer/core`, and the time.

**A saved index does not notice that the sources changed.** `query --index` answers from the file as it was built,
whatever has happened to the topics, maps or DITAVAL files since. Build it again after editing them.

## Troubleshooting

| You see | Why | What to do |
| --- | --- | --- |
| `no repository was found above the map` | Nothing named a root and there is no `.git`, so the root was taken from the map and files the project names lie outside it. | Pass `--root` with the folder of the whole project. |
| `is outside the root` | A map, DITAVAL or path is not below the root. | Widen `--root` (or `root` in `dita-check.json`), or name a path inside it. |
| `not a DITAVAL file` | The file given as a DITAVAL has another root element. | Give the `.ditaval` file, whose root element is `<val>`. |
| `filled in nothing` | A conref target is missing, or a key is not defined for this use. | Start from the root map that defines the key, and check that no DITAVAL leaves the definition out. |
| `is not valid UTF-8` | The text of the file cannot be searched and the exit code is `1`. | Save the file as UTF-8 and change the `encoding` in its XML declaration to match. |
| `the index is incomplete` | At least one topic was not read; the `error:` lines name each one. | Fix those files and run again. |
| `the chunks are incomplete` | The same, for `chunks`. | Fix those files and run again. |
| `build the index again` | The saved index was made by a version with another format. | Run `dita-search index` again. |
| A saved index misses a recent edit, with no message | `query --index` does not look at the sources. | Run `dita-search index` again after editing. |

## Limits

- The index is built in memory on each run, or loaded whole from the saved file; there is no store behind it. The plan
  adds one only if a real project takes over 10 s to build or over 1 GB.
- `C++` and `C#` are tokenized as `c`.
- Chinese has no word weights: a character counts as a term, so a rare character and a common one weigh as they are
  rare and common in the project, and a Chinese block is longer, in terms, than an English one of as many words.
- Breadcrumbs follow the navigation tree of the maps. A topic reached only through a relationship table has no
  breadcrumb (its text is still found), and neither does a topic of a file when every reference to the file names
  another topic of it by id. A map with no title starts a path at its first label.
