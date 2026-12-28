# Search and retrieval (`dita-search`) — design plan

Baseline: `dev` at `4811db9`, with `@dita-viewer/core` 1.5.0, `dita-text` 0.2.0 (library entry `buildFeed` / `resolveScope`
since `934f8bd`) and `dita-mcp` 0.3.0. This is tool 6 of the core roadmap ("search and RAG index"). It was written as a
plan and has since been built: `dita-search` 0.1.0 is on npm, and `dita-mcp` has had the `search` tool since 0.4.0.
What changed after those releases is in the changelogs. The status at the end says what was done.

## 1. What it is for

Two uses, in this order:

1. **Find text in a project the way the project is published.** A writer or an agent asks for a phrase and gets the
   blocks that hold it: file, line, the topic and section it is in, a snippet, and — for text that is reused by a
   `conref` — both the place where it appears and the place where it is written. Conref, keys and DITAVAL are already
   applied, so a sentence that the reader sees is found, and a sentence that a DITAVAL leaves out is not.
2. **Hand the same content to a retrieval system.** A feed of chunks (topic and section aware, with a stable id and
   a text hash) that a Python tool or a local model stack embeds and searches. Embeddings and vector search are **not**
   built in TypeScript here.

The test of the tool is not how many hits it returns, but whether the topic someone is looking for is in the first few,
and whether every hit opens the right file at the right line. A hit that cannot be traced to a source line is a bug.

## 2. Where the work goes

| Part | Where | Why there |
| --- | --- | --- |
| Read DITA, resolve conref/keys/DITAVAL, walk the resolved tree | `dita-text` (exists) | "The one place that reads DITA." A second reader of DITA would drift from the first. |
| A search mode of the extractor: reused text where it appears, code blocks, topic and section context | `dita-text`, as a **new library export**, not a change to the feed | The feed is frozen and means "each text once, where it is written"; search needs the opposite. See 4. |
| Tokenizing, the index, ranking, snippets, the chunk export, the command | new package `dita-search` (TypeScript) | Needs the search records, nothing else of DITA. No model, no native module. |
| A `search` tool for agents | `dita-mcp` | It already crawls, pages, and refuses to read outside its root; search is a tenth read-only tool. |
| Embeddings, vector search, hybrid ranking over `dita-chunks` | `laelaps` or the local model stack (Python) | Where the models and the bilingual QA already are. The seam is a file, as for `dita-text` and `dita-corpus`. |

Release order follows the dependencies: `dita-text` first, then `dita-search`, then `dita-mcp` (which pins both).

## 3. What was checked before this plan (measured here: Linux, Node 22.23, 2 cores)

These are facts the design relies on. Numbers are from a synthetic project, so they say how the cost grows, not what a
real project costs; step 8 repeats them on a real one.

| Question | Result | What it decides |
| --- | --- | --- |
| Does SQLite's FTS5 find Chinese with its default tokenizer? | **No.** `unicode61` found none of `同步`, `自动同步`, `设备` in `自动同步功能支持多设备…`: a run of Han characters is one token. | A tokenizer of our own is needed whatever the store. |
| Does the `trigram` tokenizer? | Only for three characters or more: `自动同步` yes; `同步` and `设备` (two-character words, the usual size in Chinese) **no**. | Trigram is not enough for Chinese. |
| Does segmenting first fix it? | **Yes.** With `Intl.Segmenter` words joined by spaces, `同步`, `自动同步`, `设备`, `覆盖` all match. | Segment at index time and at query time, with the same code. |
| Does the `Intl.Segmenter` locale matter for Chinese? | **No.** `zh`, `en` and `und` gave the same words (`自动 \| 同步 \| 功能 \| 支持 \| 多 \| 设备`). | One segmenter, no language detection. |
| Technical strings | `file_name.dita`, `v1.2.3`, `ERR_CODE_404` stay one token; `DITA-OT` becomes `DITA`, `OT`; `maps/guide.ditamap` becomes `maps`, `guide.ditamap`; **fullwidth `ＡＢＣ１２３` stays one token**. | Normalize with NFKC and lower-case first; a hyphenated query is a phrase of its parts, which matches `DITA-OT` because the index split it the same way. |
| Is `node:sqlite` usable? | It works with FTS5 on Node 22.23, and prints an `ExperimentalWarning`. Node 20 has no `node:sqlite`, and the packages say `"node": ">=20"` and CI runs 20 and 22 on three systems. | Not a v1 dependency. A native module (`better-sqlite3`) is an install risk the packages have so far avoided. |
| What does a full extraction cost? | `dita-text` on a generated project of 3,005 topics (13 MB, 18,679 blocks): **1.1 to 1.25 s**, three runs. | A full rebuild is affordable; incremental indexing is not needed first. |
| What does an in-memory index cost? | Tokenizing and indexing those 18,679 blocks (176,113 tokens): **211 ms**; serialized 1.2 MB; a two-word query **0.6 ms**; process 144 MB. | An in-memory index is enough to start. **Caveat:** the generated text has only 58 distinct words, so the index is far smaller than a real one; a real project will have more terms and more tokens per block. |
| Does core's crawl give the nesting of a map? | `map_outline` of `dita-mcp` says it does not: "the answer is a list in crawl order … not an indented tree". | A breadcrumb (`Guide > Install > Requirements`) is not free. See 5.3. |

## 4. The extractor: a search mode, and the feed does not change

`extractBlocks` in `dita-text` is a pure function of a resolved tree. The feed's rules ("What a block is" and "Reuse and keys" in its README) are
right for a terminology check and a translation memory, and wrong for search in three places:

| Feed rule | Why it is right for the feed | What search needs |
| --- | --- | --- |
| Content brought in by a conref is **not** reported where it is reused (`reusedAt` nodes are skipped) | A sentence is translated and checked once | Reported **where it appears**, with where it is written (`reuse`). Someone who looks for a sentence in topic X must land on X. |
| Code blocks (`codeblock`, `pre`, `screen`, `msgblock`) are left out | They are not prose for a term check | **Included**, marked `kind: "code"`: commands, API names and error messages are what people search for. |
| A record has `file`, `line`, `element`, `id`, `lang`, `text`, `keys` | Enough to pair and to check | Also: the topic (id, title), the section path, and the table or list the block is in, so a hit can say where it is and a chunk can keep a table whole. |

So the change is **an additional export of `dita-text`, not an option that alters the feed**: `buildBlocks(scope, options)`
returning `SearchBlock[]`, sharing the walker (`extractBlocks` gets options: `reused: 'skip' | 'include'`,
`code: 'skip' | 'include'`, and a context callback) and the crawl, the key map and the DITAVAL of `buildFeed`. The
rules that stay:

- Text is the nearest block's, inline markup flattened, white space collapsed (code keeps its line breaks, trailing
  space removed). Elements the DITAVAL excludes are left out with everything below them.
- `lang` is resolved as in the feed.
- A reference that fills in nothing is a warning and the text around it is still reported.

What is new in a `SearchBlock` (the feed's fields stay as they are; `file` and `line` are where the block **appears**):

```
{ "file": "topics/saving.dita", "line": 14, "element": "p", "id": "save-note", "lang": "en-US", "kind": "prose",
  "text": "Select File, then Save As to save the document.",
  "topic": { "id": "saving", "title": "Saving documents" },
  "section": ["Procedure"],
  "group": { "kind": "table", "line": 20 },
  "reuse": { "file": "common/notes.dita", "line": 6 },
  "map": "guide.ditamap" }
```

- `file`/`line`: for reused text, the line in the topic that **reuses** it (`reusedAt`), because that is where the reader
  is. `reuse` is where it is written (the node's own file and range) and is absent for text written in place.
- `kind`: `prose` or `code`. `element`: the tag as written.
- `topic`: the topic's `@id` and the text of its `title`; for a nested topic, the nearest one. `section`: the titles of
  the enclosing `section`/`example`/nested topics, outermost first; empty at the top of the body. (Built in step 1:
  the nearest topic is `topic` and is not repeated in `section`, so for a block in a nested topic `section` starts with
  the outer topics' titles; an element without a `title`, such as `context`, adds nothing.)
- `group`: the nearest enclosing table, simple table, list, steps or definition list (`kind`, and `line` as its identity),
  so that a chunker never cuts one in the middle and a hit in a table cell can say it is a cell.
- `map`: the root map (relative to the root) whose crawl reached the topic. A topic that two maps publish is read once
  per map (its DITAVAL and keys may differ), so the same text can appear for both; the index folds identical
  `(file, line, text)` into one hit and lists the maps.

**Guards that must exist before anything else is built** (step 1): a golden test that the default feed of the fixture
project is byte-for-byte what it is today, killed by changing a default; and the `check:pack` export list of `dita-text`
gets the new export in the same patch (it lists exports exactly and runs only in the release workflow).

## 5. The search records and what they cannot do yet

### 5.1 The index is over blocks

One document per `SearchBlock`. A block is a paragraph, a title, a list item, a table cell, a code element: the unit
`dita-text` already makes. Searching blocks, not topics, is what keeps a hit tied to a line. A topic-level view is a
grouping of block hits, not another index.

### 5.2 Tokenizing (one function, used for the index and for the query)

1. Normalize with **NFKC**, then lower-case.
2. Split with one `Intl.Segmenter` (granularity `word`), keep the word-like segments.
3. A Han character is a token of its own (changed after the acceptance run on the fixture: ICU cuts `工作区` as one word in
   one sentence and as `工作`, `区` in another, so a query word did not find the text it was in). A bare Chinese word of a
   query is each of the words ICU cuts it into, all of which must be in the block; quoted, the characters are adjacent.
4. Nothing else: no stop words (BM25 weights them down), no stemming in v1.

The one tokenizer for both sides is the rule that makes everything in section 3's table work: `DITA-OT` in a query becomes
the phrase `dita ot`, which matches `DITA-OT` in a block because the block was split the same way. The test file has
the section 3 strings as cases.

Known limits, stated now: no stemming (`synchronize` does not find `synchronization`; a trailing `*` in the query is a
prefix match for that); Chinese is searched by the character, so it has no word weights and a single character is a word. Japanese and Korean go through the same segmenter and
are **not tested**; they are not promised.

### 5.3 Position in the book (not in v1)

Core's crawl is flat, so a hit says the topic, the section and the **map that reached it**, not the chain of
`topichead`s above the topic. Checked in step 2: the crawl's entries (`Reference`, `MapEntry`) carry a start line only,
no end line, so the nesting cannot be derived from them. It can be derived from the map itself: `parseDita` of a map
gives each `topicref` with its `sourceRange` (start and end line) and its children, so `topichead > topicref > topicref`
is a tree there (a `navtitle` or a `topichead`'s title names each level). A breadcrumb would therefore be built by reading
the maps in `dita-text` (and following `mapref` into the maps they name), which is more than a field added to what exists.
It stays out of v1; nothing in v1 depends on it. Added later in `dita-text`'s `navigationPaths` and
`SearchBlock.breadcrumbs`, and carried by `dita-search` hits as `breadcrumbs` (one `{ map, path }` for every publication
path, not one path per topic).

## 6. The index and the query

### 6.1 Storage: in memory, behind an interface

`SearchIndex` is built from `SearchBlock[]`, answers queries, and can be written to and read from one JSON file
(`dita-search index --out`, `query --index`). The default is to **build in memory on each run**: 1.2 s of extraction plus
a fraction of a second of indexing on a 3,000-topic project.

No SQLite in v1, for the reasons in section 3 (Node 20, an experimental module, a native alternative). The interface is
the exit: if the real project shows a build over **10 s** or memory over **1 GB**, a store behind the same interface is
added then, with numbers, and not before. The decision is recorded as open decision 3.

### 6.2 Ranking

BM25 over blocks (`k1` 1.2, `b` 0.75), plus fixed boosts by element: a topic `title` and `navtitle` ×3, a `shortdesc`
and a section `title` ×2, everything else ×1; code blocks ×0.7 so an example does not outrank the sentence that
explains it. A phrase match (the query words adjacent, in order) adds a fixed bonus. Ties are broken by `file`, then
`line`, so the same index gives the same order on every run and on every system. The constants are in one place and the
tests pin the **order** on a small fixture (title beats body; phrase beats scattered words; code ranks below prose), not
the scores.

### 6.3 Query language

Small on purpose:

- Bare words: **all** must occur in the block (AND). `"quoted words"`: adjacent, in order. A trailing `*`: prefix.
- A hyphen, slash or dot inside a bare word is part of the term, and is tokenized as in 5.2 (so it becomes a phrase of its
  parts).
- Filters are **options**, not syntax: `--in <path prefix>`, `--element p|title|…`, `--kind prose|code`, `--lang`, `--map`.
- No OR, no NOT, no fuzzy matching, no regular expressions in v1. Anything else is `grep`'s job; the tool is for what grep
  cannot do (resolved text, section, reuse, Chinese words).

### 6.4 What a hit says

```
{ "file": "topics/saving.dita", "line": 14, "element": "p", "kind": "prose", "score": 7.31,
  "topic": "Saving documents", "section": ["Procedure"],
  "snippet": "Select File, then Save As to save the document.",
  "matches": [{ "start": 18, "end": 25 }],
  "maps": ["guide.ditamap"], "reuse": null }
```

`matches` are offsets into `snippet` (a hit does not carry the whole `text`), not markup; the snippet is plain text, a
window of about 160 characters around the first match, cut between words, marked with `…` where it is cut, white space
made one space. A client may mark it up. Text output is `file:line: snippet`, which an editor makes clickable.

## 7. The interfaces

### 7.1 Command (`dita-search`)

```
dita-search query "save as" --map guide.ditamap [--root .] [--ditaval admin.ditaval] [--lang en-US]
            [--in topics/] [--kind prose] [--limit 20] [--json]
dita-search index --map guide.ditamap --out search-index.json
dita-search chunks --map guide.ditamap --out chunks.jsonl
```

- Scope (`--map` repeatable, `--root`, `--ditaval`, the config file) is resolved by `dita-text`'s own rules (`resolveScope`),
  so the read boundary is the same. `dita-text` does not export a config reader, so `dita-search` carries a copy, which joins the contract test of `scripts/config-contract.test.cjs`
  (a fifth reader held to the same contract).
- Exit codes as `dita-text`: `0` done; `1` a topic could not be read (the index is incomplete, and the result says so);
  `2` the command failed. A query with no hit is `0`, not an error.
- Writes nothing but `--out`.

### 7.2 Library

`buildSearchIndex(scope)`, `SearchIndex.query(q, options)`, `chunksOf(blocks, options)` and the types. Everything else is
not exported. As with `buildFeed`, building sets core's process-wide read roots, so one scope at a time.

### 7.3 `dita-mcp`: a `search` tool

Read-only, same arguments as the other tools (`root`, `maps`, `ditaval`, `offset`, `limit`) plus `query`, `in`, `kind`.
The server builds the index on the first call and keeps it. **Staleness is handled by rebuilding, not by tracking
dependencies:** before each call it compares the size and modification time of every `.dita`, `.xml`, `.ditamap` and
`.ditaval` file under the root with those at build time, and rebuilds if any differ. That is conservative on purpose: a
change to a shared snippet or a key map changes the effective text of other topics, so "only re-read the changed file" would
be wrong, and the whole rebuild is a second or two. The result says when the index was built.

The tool count goes from nine to ten read-only tools; `check-pack` of `dita-mcp` asserts the list exactly, so it changes in
the same patch. This is a minor release of `dita-mcp`.

## 8. The chunk feed (`dita-chunks`)

JSON Lines, frozen from the first release as the other feeds are. First line:
`{"format":"dita-chunks","version":1}`. Then one object per chunk:

```
{ "id": "c-4f2a…", "textHash": "9b1c…", "file": "topics/install.dita", "line": 12, "endLine": 19,
  "topic": { "id": "install", "title": "Installing the application" }, "section": ["System requirements"],
  "kind": "section", "text": "The application requires Windows 11 or later. At least 8 GB of memory is recommended.",
  "maps": ["guide.ditamap"], "lang": "en-US", "prev": "c-1d03…", "next": "c-8e77…" }
```

- **Frozen:** `id`, `textHash`, `file`, `line`, `topic`, `section`, `text`, `maps`.
- **May grow:** `endLine`, `kind`, `lang`, `prev`, `next`, anything added later; a reader ignores what it does not know.
- `id` is a hash of `(file, section, text)`: it does not change when lines above shift, and it changes when the text does.
  `textHash` is a hash of the text alone, so a consumer can skip an embedding it already has for the same words.

Chunking rules (in this order):

1. The topic's `title` and `shortdesc` are one chunk (`kind: "topic"`).
2. Each **section** (or `example`, or the body of a topic with none) is one chunk, with the section title first.
3. A chunk longer than the limit (default **1,200 characters**, an option; characters, because the tokens of a model are not
   known here) is split **at block boundaries**, never inside a block.
4. A `group` (table, list, steps, definition list) longer than the limit is split between its rows or items. A row or
   item, a `code` block and a paragraph are never split; one longer than the limit is its own chunk, and says so
   (`kind: "group"` / `"code"` / `"block"`).
5. No overlap in the text. Context is given by `prev`/`next` ids, so a consumer chooses how much neighbour text to add
   without the same sentence being embedded twice.

Reused text appears in each chunk it is reused in, with the section it is in there: a retrieval system answers from where
the reader is, and `textHash` lets it embed a repeated sentence once.

## 9. Steps (each its own patch, each compiles, kill test first, no version bumps)

1. **`dita-text`: the search mode.** `extractBlocks` options, `buildBlocks`, the `SearchBlock` type, the new export and its
   line in `scripts/check-pack.cjs` and the README. Kill tests: the default feed is byte-identical (golden); a reused block
   is reported where it is reused with `reuse` pointing at where it is written, and not in the feed; code appears only when
   asked; `section` of a nested topic; `group` of a table cell; a topic in two maps is read once per map with its own
   DITAVAL; an excluded element is absent.
2. **Spike (a report, not a patch):** whether the crawl's entries give a map's nesting (5.3); numbers of this plan on a
   real project. Recorded in the Status section below.
3. **`dita-search`: tokenizer, pure.** Cases are the strings of section 3's table (including fullwidth and Chinese words), and
   a query tokenized as the index tokenizes. Kill test: drop NFKC, and the fullwidth case fails.
4. **`dita-search`: index, BM25, query, snippets, pure** over `SearchBlock[]`. Kill tests: AND; phrase adjacency (words in
   the wrong order do not match); prefix; the Chinese phrase `自动同步` finds a block with `自动 同步`; the order tests of 6.2;
   ties are stable; the same blocks give the same JSON (the saved index round-trips).
5. **`dita-search`: the command** (`query`, `index`, scope, config, exit codes, text and JSON output), the config contract
   test, and an incomplete index that says so.
6. **Package wiring.** Workspaces, project references, `scripts/build-graph.test.cjs`, release workflow, `RELEASING.md`,
   `check-pack`, root README row, CHANGELOG. Integration test in `scripts/integration.test.cjs`: the same hits from the
   library and the command on one project, and the DITAVAL scope across both.
7. **`dita-mcp`: the `search` tool** and its staleness rebuild. Kill tests: a changed file makes the next call see the new
   text; a changed *shared* snippet makes the reusing topics' hits change; the tool cannot read outside the root; the
   tool list of `check-pack`.
8. **Chunk feed.** `chunksOf`, the command, the frozen format in the README. Kill tests: a table is split only between rows; ids stable
   under a line shift and different under a text change; `prev`/`next` form one chain per topic; the same project twice gives
   the same bytes.
9. **Acceptance on a real project (yours).** Take about 20 phrases you know the answer to (English, Chinese, an error
   code, an attribute name, a UI label) and read where the right topic ranks. The number that matters is not hits per query
   but the rank of the topic you wanted. Then read ten reused-text hits and check that `file:line` opens the reader's
   place and `reuse` the writer's.
10. **Later, only if asked:** the Python reader and embeddings in `laelaps` / the local stack over `dita-chunks`;
    hybrid ranking there; a breadcrumb (5.3); a store behind `SearchIndex` if the 6.1 limits are crossed; Japanese and Korean
    tests.

## 10. Open decisions (defaults in bold)

1. **First consumer.** **The writer's keyword search (command and MCP tool) first, the chunk feed second.** The alternative,
   the chunk feed first, would be built without being able to check that what it carries is what people look for.
2. **Package.** **New `dita-search`**, with the search mode as an export of `dita-text`. The alternative, a `dita-text
   search` subcommand, breaks `dita-text`'s promise to write nothing but the feed.
3. **Store.** **In memory, with a JSON file as the saved form, no SQLite in v1** (sections 3 and 6.1). Revisit on the
   measured limits.
4. **Staleness in the MCP server.** **Rebuild when any file's size or modification time changed.** The alternative, tracking
   which files depend on which, is a second implementation of reuse and is the likeliest source of a stale answer.
5. **Stemming.** **None; a trailing `*` for prefix.** English stemming would help `synchronize`/`synchronization` and does
   nothing for Chinese; it can be added behind the same tokenizer if the acceptance step shows it is missed.
6. **Reused text in a hit.** **Where it appears, with where it is written.** The alternative (once, where written) is the
   feed's rule and is wrong for someone looking in a topic.
7. **Chunk size.** **1,200 characters, at block boundaries.** Needs a look at the real sections and at the embedding model
   you use; it is an option, not a promise.

## 11. Not covered, and risks

- **Vectors, embeddings, reranking, hybrid ranking.** Outside this repository by decision (section 2). The chunk feed is the
  seam; nothing in `dita-search` imports a model.
- **Maps' `topicmeta`, images, attributes** (`keywords`, `audience`, `product`), index terms, and any topic no map reaches.
  The last is the same limit as `dita-text`, and for search it is worse: text that is only in an unreached topic is not
  found. `dita-check` with `"orphans"` set in `dita-check.json` is the tool that lists those topics.
- **Real-project numbers.** Every number in section 3 is from generated data. The vocabulary there is tiny (58 words), so index size
  and query time on a real project are not known; step 9 measures them.
- **Memory.** An in-memory index of a very large project (hundreds of thousands of blocks) is not measured. The limits in
  6.1 are where it would be noticed.
- **Process-wide read roots.** `buildFeed` and `buildBlocks` set core's read roots for as long as they run; a server that
  builds an index while another build runs would corrupt both. The MCP tool builds under a lock, one at a time.
- **Index freshness is a promise about files on disk.** A document open and unsaved in an editor is not in the index.

## Status

- [x] 1. `dita-text` search mode (on `dev` after `5776928`; `buildBlocks`, golden test of the feed in `packages/dita-text/test/golden/`)
- [x] 2. spike: map nesting (answered above: not from the crawl, from the parsed map); the real-project numbers are in step 9
- [x] 3. tokenizer (pure): `packages/dita-search/src/tokenize.ts`; `tokenize` gives offsets into the original text as well as the terms
- [x] 4. index, ranking, query (pure): `packages/dita-search/src` (`SearchIndex`, `QueryError`); the input is `IndexBlock`, which a `SearchBlock` satisfies, so there is no dependency on `dita-text` yet; the saved index holds the documents, not the terms
- [x] 5. command: `dita-search query` and `index` (`--index` to query a saved file), `buildSearchIndex` in the library; the config reader is a copy of `dita-text`'s (it does not export its own) held by the contract test; `--lang` both filters and names the language of text that has none; `dita-text` pinned at 0.3.0
- [x] 6. package wiring and integration test: release workflow and tag/pack rules and their tests, `check:pack` (installs from the registry; passed), README, CHANGELOG, `RELEASING.md`, root README row, section 5 of `scripts/integration.test.cjs`; released as 0.1.0
- [x] 7. `dita-mcp` `search` tool: `packages/dita-mcp/src/search.ts` (`SearchIndexes` keeps an index per project, DITAVAL and language, at most four; the signature is the size and modification time of every `.dita`, `.xml`, `.ditamap`, `.bookmap`, `.ditaval` under the root, and a project too big for `walkFiles` is never trusted); builds under the server's lock; released in `dita-mcp` 0.4.0, after `dita-search` 0.1.0
- [x] 8. chunk feed: `packages/dita-search/src/chunks.ts` (`chunksOf`, pure, over what `buildBlocks` returns), `buildChunks`, `serializeChunks`, the command `dita-search chunks [--out] [--max-chars]`; the format is in the README of `dita-search`. Decided while building it (the plan did not say): the title is told from the body by position (the first block of a topic, then the short description after it), not by element, because `section` of a block does not tell a topic title from a section title; a paragraph longer than the limit is its own chunk of kind `block`; chunk text joins blocks with a line feed; ids and `textHash` are 16 hex digits; the same words twice in one section get different ids; `prev`/`next` are left out at the ends; a chunk two maps share has the neighbours of the first map. Two sibling sections with one title are two chunks (the title block of a section that comes again in its own run begins a new one; found on the acceptance fixture). Known: a block says only its nearest group, so a list that holds a table can be cut around the table. `check:pack` lists the exports of the package exactly and runs `chunks` on the installed tarball (it was stale after the first commit of this step, and would have failed the release workflow). Chunk size 1,200 characters is still the plan's default: chunk lengths were measured on a real project (step 9), but not against a model.
- [x] 10. breadcrumb in search hits (`dita-search` 0.4.0): `dita-text` reads the navigation tree of each map and follows `mapref`, `topichead`/`topicref` labels, `keyref` targets and the DITAVAL, giving every topic one `breadcrumbs` path for each place a map reaches it; `dita-search` folds them into hit `breadcrumbs` as `{ map, path }` and prints one indented path line per hit; saved index version 3. The 0.92 / 0.795 baseline is unchanged because ranking did not change.
- [x] 9. acceptance: run on a synthetic fixture (`dita-search-test-project`, 16 queries, both maps, a DITAVAL, the chunks): everything found where it should be, two defects found and fixed (two sibling sections with one title were one chunk; Chinese words that ICU cut differently in the query and the text were not found, now Han characters are tokens). Then run on a real project (a zh-CN DITA 1.3 project, one map, no DITAVAL, default chunk size; measured at `55b9cc1` with `scripts/search-accept.cjs`): 24 known phrases, recall at 5 **0.92**, mean reciprocal rank **0.795** (both of the topic rank); index of 15,435 blocks from 758 files built in 1.5 s, 4,360,062 bytes; 2,751 chunks, characters median 86, p90 369, max 1,447, 3 over 1,200, all long paragraphs; 10 of 10 reused-text hits pointed to the right places. The ranking and chunk splitting measured here are in `dita-search` 0.2.0. These are the baseline for ranking changes. No embedding model was measured, so the chunk size is still the plan's. How to run it: `../acceptance-runbook.md`
