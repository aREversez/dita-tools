English | [简体中文](zh-CN/07-search-and-chunks.md)

# Search and retrieval chunks

`dita-search` answers "where is this said?" the way a reader of the published topics would. It searches the text a
reader meets — keys filled in, conrefs expanded in place, DITAVAL applied — in English and Chinese, and it can also
cut the same text into chunks for a retrieval system.

It has three subcommands:

```
dita-search query <words> [options]      # search a project or a saved index
dita-search index --out <file> [options] # save the index
dita-search chunks [options]             # write the chunk feed
```

## What is searched

The text comes from `dita-text`'s search export (`buildBlocks`), which differs from the plain text feed on purpose:

- Reused text is reported **where a reader meets it**, in the topic that reuses it, with `reuse` saying where the text
  is written. (For text a key supplied, `reuse` points at the key definition.)
- Code blocks are blocks of `kind: "code"` and are searched too, ranked lower; the rest is `prose`.
- A file a map reaches only to reuse from it (conref target or resource-only keydef) gets no blocks of its own; its
  text is met in the topics that reuse it, and text nothing reuses is not found.
- Each block knows its topic, enclosing sections, publication paths (`breadcrumbs`), group (table/list/steps row or
  item, with a line) and map. `keyed` maps key-supplied text ranges to their key definitions.
- Topics that could not be read are listed as not read; their text is not in the index.

The DITAVAL applies as everywhere: two maps with different DITAVALs are two publications, a topic published by both
is indexed per map, and a DITAVAL-excluded branch adds no breadcrumb.

## Query syntax

- **Words**: every word must be in the block. `save as` needs both.
- **Phrase**: `"a phrase"` in quotes requires the words next to each other, in order. The shell must pass the quotes
  on (`'"save as"'`).
- **Prefix**: a `*` at the end of a word (`install*`).
- **No** OR, NOT, fuzzy matching or regular expressions.
- Hyphens, slashes and dots inside a word are part of it; `C++` and `C#` are tokenized as `c`.
- Text and query are tokenized the same way: lower-cased, NFKC-normalised (a full-width word matches its ASCII form),
  a Han character is a word of its own. A bare Chinese query word is cut by a dictionary into words that must all be
  present, in any order and apart (`工作区权限` finds `工作区访问权限`); put characters in quotes to require the exact
  string (`"同步失败"`).

Hits are ranked by BM25 over blocks: a topic title counts three times, a section title and short description twice,
code 0.7, and query words next to each other add a bonus. Equal scores are ordered by file and line, so the same
project gives the same order every time.

## Querying

```
dita-search query "click start" --map maps/guide.ditamap
```

```
topics/welcome.dita:6: Click on Start to open the application.
  Acme Solver User Guide > Welcome to Acme Solver
1 hit
```

A hit is printed as `file:line: snippet`, so an editor can open it, followed by one indented line per publication path:
map title, the titles down to the topic, then the section. A hit whose text a conref brought in ends with `(written
at file:line)`. The count goes to standard error. With `--json` the output is `{"total": n, "hits": [...]}` with full
fields: `file`, `line`, `element`, `kind`, `score`, `topic`, `section`, `snippet`, `matches` (offsets into the
snippet), `maps`, `breadcrumbs`, `outerTopics`, `reuse` and `keys`.

Where to look, as for `dita-text`:

| Option | Meaning |
| --- | --- |
| `--map <file>` | A map to start from, relative to the current folder; repeatable. Default: maps in `dita-check.json`. |
| `--root <dir>` | What may be read. Default: root in the config, else the repository of the first map. |
| `--ditaval <file>` | Apply a DITAVAL to every map of the run. |
| `--config <file>` | Config file to read. Default: `dita-check.json` in the current folder. |

A relative path is read from the current folder, not from `--root`: run in the project folder or give absolute paths.

Query narrowing and paging:

| Option | Meaning |
| --- | --- |
| `--index <file>` | Query a saved index instead of reading the project (not with the options above). |
| `--lang <code>` | Only text in this language (`en` matches `en-US`). When reading the project, text with no language is taken as this one. |
| `--in <path>` | Only files whose path starts with this. |
| `--kind <kind>` | `prose` or `code`. |
| `--element <tag>` | Only this element as written (`p`, `title`, ...); repeatable. |
| `--limit <n>`, `--offset <n>` | Page through hits; default limit 20. |
| `--json` | Print JSON instead of lines. |

Exit codes: `0` done (no hits is done), `1` a topic a map reaches could not be read (hits or file are still written
and the run says so), `2` the tool failed or was misused.

## Saved indexes

```
dita-search index --map maps/guide.ditamap --out search-index.json
dita-search query installer --index search-index.json
```

- `index` writes the index to `--out`; it is the only file the command writes.
- The saved index holds the blocks, not the terms, and has a format record
  `{"format":"dita-search-index","version":3}`; terms are built on load, so a file saved on one Node version is
  searched with the tokenizer of the version that loads it. It also records what built it in `built` (versions of
  `dita-search`, `dita-text` and `@dita-viewer/core`, and the time).
- An index from another format version is refused: build it again.
- **A saved index does not notice that sources changed.** `query --index` answers from the file as built, whatever has
  happened to topics, maps or DITAVALs since. Rebuild after editing. (The MCP `search` tool is different: it keeps an
  in-memory index and rebuilds it when a file changes size or modification time.)

Use a saved index when you answer many queries against a snapshot — a docs portal build, a CI preview, a batch of
audits — and use direct queries while authoring.

## Chunk feed for retrieval

`dita-search chunks` cuts the text of a project into pieces for an embedding model, vector store or answer engine,
written as JSON Lines. Nothing here embeds anything; the model stays outside the toolkit and the seam is this file.

```
dita-search chunks --map maps/guide.ditamap --out chunks.jsonl
```

First line is the format record `{"format":"dita-chunks","version":1}`, then one object per chunk:

```
{"id":"c-4f2a…","textHash":"9b1c…","file":"topics/install.dita","line":12,"endLine":19,
 "topic":{"id":"install","title":"Installing the application"},"section":["System requirements"],
 "kind":"section","text":"System requirements\nThe application requires Windows 11 or later.\nAt least 8 GB …",
 "maps":["guide.ditamap"],"lang":"en-US","prev":"c-1d03…","next":"c-8e77…"}
```

Frozen from the first release: `id`, `textHash`, `file`, `line`, `topic`, `section`, `text`, `maps`. May grow:
`endLine`, `kind`, `lang`, `prev`, `next` and anything later; ignore unknown fields.

| Field | Meaning |
| --- | --- |
| `id` | `c-` plus 16 hex digits: a hash of file, section and text. Stable when lines above shift; changes when the text does. The same words twice in one section get different ids. |
| `textHash` | 16 hex digits of the text alone, so a consumer can skip an embedding it already has for the same words elsewhere. |
| `file`, `line`, `endLine` | Where the chunk appears: file, first block line, last block line. Text brought in by conref is at the topic that reuses it. |
| `topic` | Nearest topic: `id` (when it has one) and title. |
| `section` | Titles of what encloses the chunk below the root of the file: outer topics, then the section or example. Empty at the top of a body. |
| `kind` | `topic` (title and short description), `section` (a section, example, or body without one, or a part of it), or for an oversized piece that is not cut: `group` (a row or item of a group), `code` or `block` (a paragraph). |
| `text` | Blocks of the chunk as `dita-text` reads them, joined by a line feed. A section's title is the first line of its first chunk. Code keeps line breaks. |
| `maps` | Root maps that publish it. A topic two maps publish is one chunk when they read the same text, two when a DITAVAL made them differ. |
| `lang` | First language the blocks name, or `null`. |
| `prev`, `next` | Neighbours in the same topic, absent at the ends. A nested topic is its own chain. |

The splitting rules, in order:

1. Title and short description of a topic are one chunk.
2. Each section (or example, or body of a topic without one) is one chunk.
3. A chunk longer than `--max-chars` (default **1200 characters**, counted as characters, not bytes; `--max-chars <n>`
   sets it) is split **at block boundaries**, never inside a block.
4. A table, list, steps or definition list longer than the limit is split between its rows or items. A row or item, a
   code block and a paragraph are never split: one longer than the limit is its own chunk, and its `kind` says so. A
   later part of a split table does not repeat its title or header row.
5. There is no overlap in the text: a sentence is in one chunk. `prev` and `next` let a consumer add as much of a
   neighbour as it wants.

Reused text is in each chunk it is reused in, in the section it is there: an answer engine answers from where the
reader is.

Known limits of the chunking: the nesting of a list that holds a table is not known, so such a list may be cut around
the table; two adjacent sections with the same title are told apart by the second title block, so a figure title that
repeats its section's title splits the section; for a chunk shared by two maps, `prev` and `next` are those of the
first map; a long paragraph stays one chunk by design.

Options for `chunks`: the location options above, `--out <file>` (default standard output), `--max-chars <n>` (default
1200). Exit codes: `0` done, `1` a reached topic could not be read (the file is still written and the run says the
chunks are incomplete), `2` failed or misused.

## Recipes

**Find where a feature is documented:**

```bash
dita-search query "restore factory" --map docs/guide.ditamap --kind prose --limit 5
```

**Answer questions from a snapshot in another process:** build the index once, query it many times:

```bash
dita-search index --map docs/guide.ditamap --out search-index.json
dita-search query upgrade --index search-index.json --json
```

**Feed a vector store:** emit chunks with a size that fits the embedding model, embed `text`, store the other fields
as metadata, and use `id` / `textHash` to avoid duplicating embeddings:

```bash
dita-search chunks --map docs/guide.ditamap --max-chars 800 --out chunks.jsonl
```

**Check a query before wiring it into a tool:** `--json` shows the score, section, breadcrumbs and `reuse` for every
hit, which is usually enough to see why something ranked first or did not match.

## As a library

```ts
import { resolveScope } from 'dita-text';
import { buildChunks, buildSearchIndex, serializeChunks, SearchIndex } from 'dita-search';

const scope = resolveScope({ root: '.', maps: ['maps/guide.ditamap'] }, undefined, process.cwd());
const { index, skipped } = await buildSearchIndex(scope, { lang: 'en-US' });
index.query('save as', { kind: 'prose', limit: 10 });
const { chunks } = await buildChunks(scope, { maxChars: 800 });
const again = SearchIndex.fromJSON(JSON.parse(fs.readFileSync('search-index.json', 'utf8')));
```

The [dita-search README](../../packages/dita-search/README.md#the-library) and
[dita-text README](../../packages/dita-text/README.md#blocks-for-search-buildblocks) document the fields and the
single-call-at-a-time rule.
