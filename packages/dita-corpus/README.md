# dita-corpus

> Part of [dita-tools](https://github.com/aREversez/dita-tools#which-tool-do-i-need), a set of command-line and agent
> tools for DITA projects.

Pairs the text of two language versions of a DITA project, for a bilingual corpus (translation memory).

```
dita-corpus --src-map en/guide.ditamap --src-root en --src-lang en-US \
            --tgt-map zh/guide.ditamap --tgt-root zh --tgt-lang zh-CN \
            --out pairs.jsonl --report unmatched.csv
```

The plan is in [`docs/plans/bilingual-corpus-plan.md`](https://github.com/aREversez/dita-tools/blob/dev/docs/plans/bilingual-corpus-plan.md).

A wrong pair in a translation memory costs more than a missing one, so the pairing pairs only where there is evidence,
and lists everything else with the reason.

## The command

Each side is read as `dita-text` reads it (conrefs and keys filled in, DITAVAL applied), one side after the other, then
the blocks are paired as the next section says.

| Option (per side: `--src-…`, `--tgt-…`) | |
| --- | --- |
| `--src-map <file>` | A map to start from; may be given more than once. Needed. |
| `--src-root <dir>` | What may be read, and what the side's paths are relative to. Needed: files are paired by those paths, so the repository for one side and a language folder for the other would pair nothing. There is no default for that reason. |
| `--src-lang <code>` | The language of the side, such as `en-US`. Needed; the two must be different languages. |
| `--src-ditaval <file>` | A DITAVAL for this side's maps only. |

Other options: `--out <file>` (the pairs; default standard output), `--report <file>` (what was not paired, as CSV),
`--fail-on-unmatched`, `-h`, `-v`. There is no config file in this version.

**Exit code:** `0` done (text that is not paired is a report, not a failure), `1` a topic of either side could not be
read, so the corpus is incomplete, `2` the tool failed or was misused, `3` text is not paired and `--fail-on-unmatched`
was given. `1` wins over `3`. Warnings and a one-line summary go to standard error, what concerns a side prefixed with
`source:` or `target:`. The command writes only `--out` and `--report`.

### The pairs feed

JSON Lines. The first line is the format record, which names the two languages so that the sides cannot be read
swapped: `{"format":"dita-pairs","version":1,"src":"en-US","tgt":"zh-CN"}`. Each line after it is a pair:

```
{"src":{"file":"topics/a.dita","line":3,"element":"p","id":"intro","text":"...","keys":["product"]},
 "tgt":{"file":"topics/a.dita","line":3,"element":"p","id":"intro","text":"..."},
 "by":"id","flags":[]}
```

- **Frozen:** `src.file`, `src.line`, `src.element`, `src.text`, the same for `tgt`, and `by` (`"id"` or `"position"`;
  a consumer may trust a `position` pair less).
- **May grow:** `id`, `keys`, `flags`, anything added later. A reader ignores what it does not know.
- The extension `.jsonl` is also the text feed's. Tell them apart by the `format` of the first line, never by the name.

**Reading it.** [`laelaps`](https://github.com/aREversez/laelaps) reads this feed as a bilingual source:
`biconvert pairs.jsonl -o corpus` aligns the sentences inside each pair (never across two) and writes TMX / SDLTM / CSV.
The languages come from the first line, so `--src` and `--tgt` may be left out, and sides given the wrong way round are
an error. Nothing in `laelaps` parses DITA, and nothing here calls Python: the feed is the whole interface.

### The report

A CSV with a byte order mark (a spreadsheet opens it as UTF-8) and one row per block that was not paired:
`side,file,line,element,code,reason,text`. The text is cut at 200 characters, and a `file` or `text` that begins with
`=`, `+`, `-`, `@` or a tab gets a quote in front, so that a spreadsheet does not take it for a formula.

## How blocks are paired

The input is the records of two [`dita-text`](../dita-text) feeds, one per language, each with paths relative to its
own root.

1. **Files** are paired by path, compared exactly (`A.dita` and `a.dita` are two files). A file on one side only is
   listed: every block of it is unmatched, `file-only`.
2. **Anchors.** Inside a file, two blocks with the same `@id` and the same element are a pair, `by: "id"`, when the id
   is used once on each side. An id used twice on a side, or on two different elements, is not an anchor. An anchor
   that is moved (the two sides do not agree on its place) is still a pair, but it does not split the file into runs.
3. **Runs.** What stands between two anchors (or an anchor and an end of the file) and is not paired by id is a run.
   A run is paired in order, `by: "position"`, **only** if both sides have the same number of blocks, the same
   elements and the same ids (both none, or the same id) in the same order. Otherwise the whole run is listed,
   `run-differs`, with how it differs. So one extra paragraph never shifts the pairs after it by one, and with
   anchors it cannot reach past them, and a side filtered differently cannot pair a block that has an id with
   another block.
4. **Nothing else.** No match on the text or on its length.

Also decided here:

- **Language.** With `srcLang` / `tgtLang`, a block whose `xml:lang` is another language than its side's (compared
  without the region) is left out and listed, `language`. A block that says no language is kept.
- **A text read twice.** The feed reads each map on its own and keeps the blocks of the first reading; a block of a
  later reading is kept only when its text differs, and marked `copy`. When such a copy of an earlier block (same
  element, id and line, other text) and a key is in one of them, the whole file is listed, `ambiguous-file`: which copy
  belongs with which on the other side is a guess. Blocks that merely share a line, such as the cells of a table row
  or two paragraphs written on one line, are not marked and are paired in order like any others.
- **Flags.** A pair whose texts differ in length by more than ten times, when the longer has 20 characters or more,
  carries `length-ratio`. One whose texts do not have the same numbers (digits, each as often as it occurs, and full-width
  digits too) carries `numbers-differ`. Each side is read as its language writes numbers: `1,000.5` in English is
  `1.000,5` in German and `1 000,5` in French. A `k` suffix (`10k`, `1,5 K`) counts in thousands, and a number from 2 to
  12 in digits on one side may be written out in English or Chinese on the other. No zero is dropped, so version `1.10`
  is not `1.1`. Where a text can be read two ways (`200 404`, `300 K`), either reading may match, and two identical
  texts are never flagged. A pair that names other keys on the two sides carries `keys-differ`. A pair can carry
  several, and it is still a pair; deciding what to drop is the QA's job, not the pairing's.
- **What the flags cannot see.** Pairing by position trusts that both sides keep their blocks in the same order. If a
  translation swaps two paragraphs of the same element and they differ in nothing but words, the two pairs are wrong and
  nothing flags them: only an `@id` on the blocks (or the numbers or keys in them) can tell. So spot-check the
  `by: "position"` pairs of a file with several paragraphs in a row and no ids.

## Limits

- Nothing is matched by meaning. A block is paired by its `@id` or its position, and everything else is listed.
- Pairing by position assumes both sides keep the same order. Swapped paragraphs with no number or key in them are not
  flagged.
- Pairs are blocks, not sentences, and the output is JSON Lines, not TMX. [`laelaps`](https://github.com/aREversez/laelaps)
  aligns sentences and writes TMX.
- Flags point a reviewer at a pair. They do not judge the translation.
- One run pairs two languages, and there is no config file.
- Each side's maps and DITAVAL must be inside that side's root.

## Troubleshooting

| You see | Why | What to do |
| --- | --- | --- |
| `no file is on both sides` | Files are paired by their paths below `--src-root` and `--tgt-root`, and none match. | Set each root to the folder of its language, so the paths below the two are the same. |
| `is outside the root` | A map or DITAVAL is outside its side's `--src-root` or `--tgt-root`; a project that keeps one shared DITAVAL folder above the language folders hits this for the side whose root is the language folder. | Put the DITAVAL inside that side's root (copy it there, for example on a work copy), or choose roots that contain it. |
| `filled in nothing` | A conref target is missing, or a key is not defined for this use; `source:` or `target:` says which side. | Start from the root map that defines the key, and check that no DITAVAL leaves the definition out. |
| `is not valid UTF-8` | The text of the file is left out, so the corpus is incomplete and the exit code is `1`. | Save the file as UTF-8 and change the `encoding` in its XML declaration to match. |
| `not a DITAVAL file` | The file given as a DITAVAL has another root element. | Give the `.ditaval` file, whose root element is `<val>`. |

## API (the pairing, for a program that has the records already)

```ts
import { pairCorpus, pairBlocks, pairFiles } from 'dita-corpus';

const { pairs, unmatched } = pairCorpus(srcRecords, tgtRecords, { srcLang: 'en-US', tgtLang: 'zh-CN' });
```

- `pairCorpus(src, tgt, options)`: the whole project. Records may come in any file order; within a file they are in
  document order, as the feed has them. The result is in the order of the files' paths, so it is the same for the same
  input.
- `pairBlocks(src, tgt, options)`: the blocks of one file that is on both sides.
- `pairFiles(srcFiles, tgtFiles)`: which paths are on both sides, and on one only.

Nothing is read or written, and the input is not changed. A pair holds the very records it was given.
