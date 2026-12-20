# dita-search

Keyword search over the text of a DITA project as a reader meets it: conrefs and keys filled in, DITAVAL applied, in
English and Chinese. Every hit is a block of text with the file and the line where it appears.

```
dita-search query "installer" --map guide.ditamap
dita-search index --map guide.ditamap --out search-index.json
dita-search query installer --index search-index.json
```

> **Not released yet.** The package stays `private` until its first release (see `RELEASING.md`). The plan is
> `docs/search-plan.md` at the root of the repository.

The text comes from [`dita-text`](../dita-text) (its search export, `buildBlocks`): what a reader sees, so a paragraph
that a conref brings into a topic is found in that topic, with `reuse` saying where it is written. Code blocks are
searched too, ranked lower.

## The command

```
dita-search query <words> [options]
dita-search index --out <file> [options]
```

Where to look, as for `dita-text`:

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

A hit is printed as `file:line: snippet`, so an editor can open it. A hit whose text a conref brought in ends with
`(written at file:line)`. The count goes to standard error.

`index` writes the index to `--out`. That is the only file either command writes.

**Exit code:** `0` done (a query that finds nothing is done), `1` a topic a map reaches could not be read, so its text
is not in the index (the hits, or the file, are still written, and the run says the index is incomplete), `2` the tool
failed or was misused.

## The query

- Words: every one must be in the block. `dita-search query save as` needs both.
- `"a phrase"` in quotes (the shell must pass the quotes on, so `'"save as"'`): the words next to each other, in order.
- A `*` at the end of a word: words that start with it.
- A hyphen, a slash or a dot inside a word is part of it, and the word is cut as the text is cut (`C++` is `c`).
- There is no OR, no NOT, no fuzzy matching and no regular expression.

Words are cut the same way in the index and in the query: letters are lower-cased and made NFKC (a fullwidth word is
found by the ASCII word), and Chinese is cut into words by `Intl.Segmenter`, so a query word of two characters is found
in a sentence.

Hits are ranked by BM25 over blocks. A topic title counts three times, a section title and a short description twice,
code 0.7, and the words of the query next to each other add a bonus. Equal scores are ordered by file and line, so the
same project gives the same order every time.

## The library

```ts
import { resolveScope } from 'dita-text';
import { buildSearchIndex, SearchIndex } from 'dita-search';

const { index, skipped } = await buildSearchIndex(scope, { lang: 'en-US' });
const { total, hits } = index.query('save as', { kind: 'prose', limit: 10 });
fs.writeFileSync('search-index.json', JSON.stringify(index));
const again = SearchIndex.fromJSON(JSON.parse(fs.readFileSync('search-index.json', 'utf8')));
```

`buildSearchIndex` also returns `topics`, `unresolved` and `notes` as `dita-text` reports them. `skipped` lists the
topics that could not be read; when it is not empty the index lacks their text.

Hits carry `file`, `line`, `element`, `kind`, `score`, `topic`, `section`, `snippet`, `matches` (offsets into the
snippet), `maps` and `reuse`. `SearchIndex.build(blocks)` takes the blocks of `dita-text`'s `buildBlocks` too.

The saved index holds the blocks, not the terms, and has a format record, `{"format":"dita-search-index","version":1}`.
The terms are made when it is loaded, so a file saved by one version of Node is searched with the words of the version
that asks.

## Limits

- The index is built in memory on each run, or loaded whole from the saved file; there is no store behind it. The plan
  adds one only if a real project takes over 10 s to build or over 1 GB.
- `C++` and `C#` are tokenized as `c`.
- A hit says its topic and its sections, not its place in the map: there is no breadcrumb yet.
