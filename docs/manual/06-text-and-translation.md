English | [简体中文](zh-CN/06-text-and-translation.md)

# Text, terminology and translation

Two tools work on the **text** of a project rather than its links:

- `dita-text` turns a project into a flat text feed: one JSON record per block of text, with its file, line, element
  and language.
- `dita-corpus` pairs the feeds of two language versions into a bilingual corpus for a translation memory.

The same text is also what the terminology check of `dita-check` reads (see
[Checking a project in CI](03-ci-checks.md#forbidden-terms-terms)) and the basis of `dita-search` (see
[Search and retrieval chunks](07-search-and-chunks.md)).

## What the text feed is for

A DITA project is hard to process as XML: the same sentence can be written once and reused forty times, product names
live in keys, and some content is filtered out by a DITAVAL. Reading the XML directly gives you the wrong count and
the wrong words. The feed solves that once, for every consumer:

- Reused content (`conref`, `conkeyref`, `conrefend`) is reported **once, where it is written**. A sentence you write
  once and reuse in forty topics is one record.
- **Keys are filled in** from the key space of the map the topic is read in, and the record names them in `keys`.
- **The DITAVAL is applied**: excluded elements and topics reached only through excluded references are left out.
- Code blocks, XML comments, index terms, the prolog and other metadata are left out.
- Text is flattened: inline markup disappears into the sentence, white space runs become one space, and a
  `menucascade` joins its items with ` > `.

The consumers are a terminology check, a translation-memory report, a bilingual corpus, and your own scripts.

### A feed in practice

```
dita-text --map maps/guide.ditamap
```

```
{"format":"dita-text","version":1}
{"file":"topics/setup/installation.dita","line":4,"element":"title","lang":"en-US","text":"Setting up Acme Solver","keys":["product"]}
{"file":"topics/setup/installation.dita","line":6,"element":"p","id":"warn","lang":"en-US","text":"Do not remove the cover while the device is on."}
{"file":"topics/welcome.dita","line":4,"element":"title","lang":"en-US","text":"Welcome to Acme Solver","keys":["product"]}
{"file":"topics/welcome.dita","line":6,"element":"p","lang":"en-US","text":"Click on Start to open the application."}
```

Notice that the paragraph welcome.dita reuses with a conref does not appear a second time, and that
`<keyword keyref="product"/>` became `Acme Solver` with `keys: ["product"]`.

| Field | Meaning |
| --- | --- |
| `file` | The file the text is written in, relative to the root, with `/`. |
| `line` | Line the element starts on, counted from 1. |
| `element` | Tag as written (`p`, `li`, `title`, `entry`, `cmd`, or a specialization's name). |
| `id` | The element's `@id`, when it has one. Corpus pairing uses it. |
| `lang` | `@xml:lang` of the element or nearest ancestor, then the map's, then `--lang`; `null` when none says. |
| `text` | The flattened text. |
| `keys` | Keys that supplied part of the text, when any. |

What is a block:

- Elements holding running text: paragraphs, titles, list items, definitions, table cells, notes, short descriptions,
  `cmd`, image alt text, a glossary entry's term and definition (`glossterm`, `glossdef`), parameter-list terms and
  descriptions (`pt`, `pd`), the parts of a hazard statement (`typeofhazard`, `consequence`, `howtoavoid`), and
  containers that can hold text beside other elements (`body`, `section`, `div`). The base type decides, not the
  tag, so a specialization is a block when its `@class` is written in the file.
- A block inside a block is its own record after the outer one; the outer block keeps only text it holds directly.
- Inline elements (`b`, `ph`, `codeph`, `uicontrol`, `xref`, ...) stay inside the sentence. In this command's feed,
  code-like inline elements stay in too; the term check asks for a variant that omits them.

Limits of the feed:

- Only topics are read. Titles, navigation titles and short descriptions stored in a **map** (`topicmeta`) are not in
  the feed.
- Text is not extracted from images, from the attributes of an element, or from `<foreign>` content.
- Generated text (a note's label, a title an empty link takes from its target) is not in the source and not reported.
- A topic that no map reaches reports nothing — even if a reached topic conrefs into it.

### Options and exit codes

```
--map <file>      a map to start from; may be given more than once
--root <dir>      what may be read
--ditaval <file>  apply a DITAVAL file to every map of the run
--config <file>   read this config file instead of dita-check.json
--lang <code>     language of text that neither its topic nor its map gives one
--out <file>      write the feed to this file instead of standard output
```

| Exit code | Meaning |
| --- | --- |
| `0` | No topic failed (a warning about a guessed root keeps it `0`; the feed is usable). |
| `1` | A reached topic could not be read, parsed, or is not UTF-8; the feed holds the rest and stderr says which. |
| `2` | The command failed. |

A reference that fills in nothing (a missing conref target, an undefined key) is a warning on stderr with its file and
line; the surrounding text is still reported. `dita-check` is the tool that fails a build on it.

### Reading a feed safely

- The first line is a format record: `{"format":"dita-text","version":1}`, present even for an empty feed. A feed
  made by concatenating several feeds holds one record per part; skip them wherever they appear.
- Frozen fields: `file`, `line`, `element`, `text`, `lang`. Changing any is a breaking change and raises `version`.
- Optional fields such as `id`, `keys` and anything added later may grow; ignore what you do not know.
- If a consumer sees a `version` higher than it knows, stop and say so rather than read on.

### Using it as a library

Programs can import `buildFeed`, `buildBlocks` and `resolveScope` from `dita-text`. `buildFeed(scope, { lang,
inlineCode: 'omit' })` produces the term-check variant that leaves code-like inline elements out. Await one call
before starting the next: the read roots of `@dita-viewer/core` are process-wide. The full API is in the
[dita-text README](../../packages/dita-text/README.md#as-a-library).

## A bilingual corpus with `dita-corpus`

`dita-corpus` reads a DITA project in two languages (each side as `dita-text` reads it) and pairs the blocks. A wrong
pair in a translation memory costs more than a missing one, so it pairs only where there is evidence and lists
everything else with its reason.

```
dita-corpus --src-map en/guide.ditamap --src-root en --src-lang en-US \
            --tgt-map zh/guide.ditamap --tgt-root zh --tgt-lang zh-CN \
            --out pairs.jsonl --report unmatched.csv
```

Each side has its own options: `--src-map` / `--tgt-map` (repeatable), `--src-root` / `--tgt-root`, `--src-lang` /
`--tgt-lang`, and optionally `--src-ditaval` / `--tgt-ditaval`. Other options: `--out <file>` (pairs, default standard
output), `--report <file>` (unpaired blocks as CSV), `--fail-on-unmatched`, `-h`, `-v`. There is no config file.

The two roots must be set so that the paths below them match: files are paired by their path below each root. If one
root is the repository and the other a language folder, nothing pairs. The README's troubleshooting table says so
when it happens (`no file is on both sides`).

| Exit code | Meaning |
| --- | --- |
| `0` | Done. Unpaired text is a report, not a failure. |
| `1` | A topic of either side could not be read, so the corpus is incomplete. Wins over `3`. |
| `2` | The tool failed or was misused. |
| `3` | Text is not paired and `--fail-on-unmatched` was given. |

### How blocks are paired

1. **Files by path**, compared exactly (`A.dita` and `a.dita` are two files). A file on one side only is listed with
   every block unmatched, `file-only`.
2. **Anchors**: inside a file, two blocks with the same `@id` and the same element are a pair (`by: "id"`), when the
   id is used once on each side. A moved anchor is still a pair but does not split the file into runs.
3. **Runs**: what stands between anchors and is not paired by id is paired in order (`by: "position"`) **only** if
   both sides have the same number of blocks, the same elements and the same ids in the same order. Otherwise the
   whole run is listed as `run-differs` with how it differs. One extra paragraph never shifts everything after it.
4. **Nothing else**: no matching by text or length.

Decisions around pairing:

- **Language**: a block whose `xml:lang` is another language than its side's (region ignored) is left out and listed
  as `language`. A block with no language is kept.
- **A text read twice**: when two maps publish the same topic with different key definitions, the same block can
  appear with two different texts; the whole file is then listed as `ambiguous-file` rather than guessed. Blocks that
  merely share a line, such as the cells of a table row or two paragraphs written on one line, are not copies and are
  paired in order.
- **Flags** on a pair: `length-ratio` (texts differ in length by more than ten times, longer one at least 20
  characters), `numbers-differ` (different numbers, each side read as its language writes them: English `1,000.5` is
  German `1.000,5` and French `1 000,5`; full-width digits count; `10k` and `1,5 K` count in thousands; numbers 2 to 12
  may be written out in English or Chinese on the other side; version `1.10` is not `1.1`; identical texts are never
  flagged), `keys-differ` (other keys named on the
  two sides). A pair can carry several flags and is still a pair; QA decides what to drop.
- **What flags cannot see**: pairing by position trusts that both sides keep the same order. If a translation swaps
  two paragraphs that differ in nothing but words, the pairs are wrong and nothing flags it. Give blocks `@id`s when
  you can, and spot-check `by: "position"` pairs in files with several consecutive identical-looking paragraphs.

### The pairs feed and the report

`pairs.jsonl` starts with a format record that names both languages so sides cannot be read swapped:

```
{"format":"dita-pairs","version":1,"src":"en-US","tgt":"zh-CN"}
{"src":{"file":"topics/a.dita","line":3,"element":"p","id":"intro","text":"...","keys":["product"]},
 "tgt":{"file":"topics/a.dita","line":3,"element":"p","id":"intro","text":"..."},
 "by":"id","flags":[]}
```

Frozen fields: `src.file`, `src.line`, `src.element`, `src.text`, the same for `tgt`, and `by` (`"id"` or
`"position"`; trust `position` less). Everything else may grow. The extension `.jsonl` is also the text feed's; tell
them apart by the `format` field of the first line.

[`laelaps`](https://github.com/aREversez/laelaps) reads this feed as a bilingual source: `biconvert pairs.jsonl -o
corpus` aligns sentences inside each pair (never across two) and writes TMX, SDLTM or CSV. The languages come from the
first line. Nothing here calls Python or embeds a model; the feed is the whole interface.

The report is a CSV with a byte order mark (spreadsheets open it as UTF-8) and one row per unpaired block:
`side,file,line,element,code,reason,text`. Text is cut at 200 characters; a `file` or `text` starting with `=`, `+`,
`-`, `@` or a tab gets a quote in front so spreadsheets do not take it for a formula.

### A recipe for a bilingual repository

A repository that keeps both languages under matching paths:

```
docs/
  en/guide.ditamap
  en/topics/install.dita
  zh/guide.ditamap
  zh/topics/install.dita
```

```bash
dita-corpus --src-map docs/en/guide.ditamap --src-root docs/en --src-lang en-US \
            --tgt-map docs/zh/guide.ditamap --tgt-root docs/zh --tgt-lang zh-CN \
            --out pairs.jsonl --report unmatched.csv

# open unmatched.csv to see what has no counterpart and why
# then hand pairs.jsonl to the downstream tool (laelaps or your own)
```

### A worked example: from two folders to a corpus you have checked

The translation has a wrong number and one paragraph the source does not have:

```xml
<!-- en/topics/install.dita -->          <!-- zh/topics/install.dita -->
<p id="req">You need 4 GB of memory.</p>  <p id="req">需要 8 GB 内存。</p>
<p>Run the installer.</p>                 <p>运行安装程序。</p>
                                          <p>按提示操作。</p>
<p>Restart the computer.</p>              <p>重新启动计算机。</p>
```

**1. Run it.**

```bash
dita-corpus --src-map en/guide.ditamap --src-root en --src-lang en-US \
            --tgt-map zh/guide.ditamap --tgt-root zh --tgt-lang zh-CN \
            --out pairs.jsonl --report unmatched.csv
```

```
2 pairs (1 by id, 1 by position); 5 blocks not paired (2 source, 3 target) in 1 file; 1 flagged for review
```

**2. Read the flags.** In `pairs.jsonl`, the pair with `id="req"` carries `numbers-differ`: 4 GB against 8 GB. That is
a translation error to fix, not a pairing error.

**3. Read the report.** `unmatched.csv` has a row for each of the five blocks, for example:

```
src,topics/install.dita,7,p,run-differs,"2 blocks on the source side, 3 on the target side, after anchor ""req""",Run the installer.
```

One extra paragraph leaves the whole run after `req` unpaired, rather than shifting every pair by one.

**4. Fix the sources.** Correct the number, and give the matching paragraphs the same ids on both sides
(`id="run"`, `id="restart"`). Run again:

```
4 pairs (3 by id, 1 by position); 1 block not paired (0 source, 1 target) in 1 file
```

What is left is the added paragraph, listed as `run-differs` on the target side. Decide whether the source is missing
it or the translation should drop it, then give `pairs.jsonl` to `laelaps` or your own tool.

If a side has content that is intentionally filtered out per publication, give that side its own DITAVAL with
`--src-ditaval` / `--tgt-ditaval`; it applies to that side only.
