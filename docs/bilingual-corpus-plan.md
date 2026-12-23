# Bilingual corpus (`dita-corpus`) — design plan

Baseline: `dev` at `af040f9`, with `@dita-viewer/core` 1.5.0, `dita-text` 0.2.0 and the `laelaps` reader
`readers_mono/dita_text.py`. This is tool 5 of the core roadmap. It was written as a plan and has since been built:
`dita-corpus` 0.1.0 is on npm. What changed after that release is under "Unreleased" in its changelog. The status at
the end says what was done.

## 1. What it is for

Given the English and the Chinese version of a DITA project, produce Chinese/English segment pairs for a translation
memory, say which text could not be paired and why, and write TMX / SDLTM for a CAT tool.

The pairs are only as good as the pairing. A wrong pair in a TM is worse than a missing one, so every choice below
prefers "unmatched, listed" over "paired, guessed".

## 2. Where the work goes (the split follows the one that exists)

| Part | Where | Why there |
| --- | --- | --- |
| Read DITA, resolve conref/keys/DITAVAL, one record per block | `dita-text` (exists) | "The one place that reads DITA." |
| Pair files, then blocks; report what is left over | new package `dita-corpus` (TypeScript) | Needs the records' `file`, `line`, `element`, `id`, which only the feed has; no Python should re-learn DITA. |
| Sentence alignment inside a block pair, QA, TMX/SDLTM/CSV/XLSX | `laelaps` (exists) | `align_paragraph_pairs`, the writers and the QA layer already do this; DESIGN.md forbids aligning across `ParagraphPair` boundaries, which is exactly what a block pair is. |

The seam between the two is a file: the **pairs feed** (section 5). `laelaps` gets one reader for it, so the DITA side
and the TM side stay independent and each can be tested without the other.

## 3. Pairing

### 3.1 Files

Default: **by path relative to each side's root.** `en/topics/a.dita` pairs with `zh/topics/a.dita` when the two
roots are `en` and `zh`. A file on one side only is an unmatched file (the whole file's blocks are listed as unmatched).
Paths are compared as `dita-text` compares them (as Linux does, on every system).

Not in v1: pairing by topicref order when the file names differ, or a mapping file. Both are possible later as an
option; neither is guessed by default.

### 3.2 Blocks inside a paired file

Both sides' records of the file are in document order. Pairing runs in three steps, and only the first two pair:

1. **Anchors by `id`.** Two blocks with the same `@id` and the same `element` are a pair (`by: "id"`). An `id` that
   occurs more than once in a file on either side is not an anchor.
2. **Runs between anchors, by position.** The blocks between two neighbouring anchors (or the file's ends) are
   paired in order **only if both sides have the same number of blocks, the same sequence of `element` names and the
   same `id`s (both none or the same `id`)** (`by: "position"`). Otherwise the whole run is unmatched.
3. **Nothing else.** No fuzzy matching on text, no length-based pairing, no "closest" guess.

The rule in step 2 is the one that matters: one extra paragraph on one side must not shift every pair after it by
one. With anchors, a difference is contained between two anchors; without any, the run is unmatched and listed.

A length ratio far outside the language pair's usual is flagged on the pair (`flags`), not used to reject it: laelaps'
QA already has a length-ratio check, and deciding in two places is how they drift apart.
*Changed after the first run on a synthetic project:* two more flags, `numbers-differ` and `keys-differ`, for a pair whose
texts do not have the same numbers or name the same keys. A translation that put two paragraphs of the same element in
another order is paired wrongly by position, and the pair's numbers and keys are the only evidence the feed has; two
paragraphs with neither are still paired wrongly and not flagged (a test records this as the known limit).

### 3.3 Edge cases, decided now

- **A text read in two key spaces** (two maps publish a topic with different key definitions) leaves two copies of
  an element in the feed: same line, same element, same id, and a text that differs because of a key. When a side has
  that, the whole file is refused and listed (`ambiguous-file`), since there is no way to tell which copy belongs with
  which. *Changed in step 3:* the first rule was "the same element on the same line twice", which also refused every
  file with a table row (`<row><entry>…</entry><entry>…</entry></row>` on one line) and every minified topic; blocks
  that merely share a line are now ordinary blocks, paired in order.
- **Reuse.** `dita-text` reports reused content once, where it is written. If English reuses a sentence by `conref` and
  the Chinese writes it out in place (or the other way round), one side has a block the other has not: it is
  unmatched and says so. It is not a defect of the tool, but it is the most likely cause of unmatched blocks on a real
  project, so the report names `reusedAt` differences as the first thing to check.
- **Language.** Each side's blocks get that side's `--src-lang` / `--tgt-lang` unless the record's own `lang` says
  otherwise; a record whose `lang` is a different language from its side is reported, not paired.
- **Files no map reaches** are not in the feed and so not in the corpus (the same limit as `dita-text`).
- **Map-level text** (`topicmeta`) is not in the feed and so not in the corpus.

## 4. The command

```
dita-corpus --src-map en/guide.ditamap --tgt-map zh/guide.ditamap \
            --src-root en --tgt-root zh \
            --src-lang en-US --tgt-lang zh-CN \
            --out pairs.jsonl --report unmatched.csv
```

- Per side: `--src-map` (repeatable), `--src-root`, `--src-ditaval`, `--src-lang`; the same four for `--tgt-`.
  Each side is resolved by `dita-text`'s own scope rules, so the read boundary is the same. *Changed in step 3:* maps,
  roots and languages are all needed. There is no default root: with the repository as the default for both sides,
  `en/topics/a.dita` and `zh/topics/a.dita` would be two files and nothing would pair.
- **No config file in v1.** `dita-check.json` describes one project and is read strictly by four tools under
  `scripts/config-contract.test.cjs`; a second project would need a new key in all four. Revisit once the command
  line is known to be what people write.
- `--fail-on-unmatched` for CI (like `--fail-on-issues` in laelaps); without it, unmatched text is a report, not a
  failure.
- Exit code: `0` done, `1` a topic on either side could not be read (the output is incomplete, as in `dita-text`),
  `2` the command failed, `3` only with `--fail-on-unmatched`, when something is unmatched.
- Writes nothing but `--out` and `--report`.

## 5. The pairs feed (frozen from the first release, as the text feed is)

JSON Lines. First line: `{"format":"dita-pairs","version":1,"src":"en-US","tgt":"zh-CN"}`. Then one object per pair:

```
{"src":{"file":"topics/a.dita","line":3,"element":"p","id":"intro","text":"...","keys":["product"]},
 "tgt":{"file":"topics/a.dita","line":3,"element":"p","id":"intro","text":"..."},
 "by":"id","flags":[]}
```

- **Frozen:** `src.file`, `src.line`, `src.element`, `src.text`, the same for `tgt`, `by`.
- **May grow:** `id`, `keys`, `flags`, anything added later; a reader ignores what it does not know.
- `by` is `"id"` or `"position"`; a consumer can treat `position` pairs as less certain.
- The meta line carries the languages, so a pairs feed can never be read with the sides swapped by mistake.
- `.jsonl` is also the extension of the text feed. Consumers tell them apart by the meta record's `format`, never by
  the extension, and a reader that is given the wrong one says which it got.

The review report (`--report`, CSV with a BOM so a spreadsheet opens it) has one row per unmatched block or file:
side, file, line, element, text (first 200 characters), reason (`file only on this side`, `run differs between anchors:
3 blocks vs 4`, `id repeated`, `read in two key spaces`, `language differs`).

XLSX is **not** written by this tool: it would be its first runtime dependency beyond core and `dita-project`, and
`laelaps` already writes XLSX/CSV and has the QA columns.

## 6. The `laelaps` side

- `language_tools/readers_mono/` is for one-language feeds; the pairs feed is bilingual, so it gets
  `language_tools/readers/dita_pairs.py`, returning `ParagraphPair` (key = `src.file:src.line`) with the provenance in a
  side structure the converter copies to `TranslationUnit.meta['dita']`
  (`src`/`tgt` file, line, element, id, `by`, `flags`).
- Then the existing path runs unchanged: `align_paragraph_pairs` (each block pair aligned on its own), the QA layer,
  and the tmx / sdltm / csv writers. `biconvert pairs.jsonl --src en-US --tgt zh-CN` is the whole command; the languages
  come from the meta line and a different `--src`/`--tgt` is an error.
- A `ParagraphPair.key` need not be unique (documented in `align_paragraph_pairs`), but the reader still makes it so.
- **Nothing in `dita-corpus` imports or calls Python, and nothing in `laelaps` parses DITA.**

## 7. Steps (each its own patch, each compiles, kill test first, no version bumps)

1. **`dita-text` library entry.** `exports["."]` with `buildFeed`, `formatFeed`, `resolveScope`, `FeedRecord`; README says
   what is API and what is not. Add the exports to `scripts/check-pack.cjs` in the same patch (it lists them exactly and
   runs only in the release workflow). Kill test: the entry exists and `check:pack` fails without the list change.
2. **`dita-corpus` pairing, pure.** `pairFiles`, `pairBlocks` over `FeedRecord[]`, no I/O. Kill tests: no pair crosses a
   file; id anchors; one extra block between anchors leaves the blocks after the anchor paired and the run unmatched;
   no anchors and unequal counts leaves everything unmatched (the "shift by one" case); a repeated `id` is no anchor; a
   file read in two key spaces is refused; output order is stable.
3. **Command, pairs feed and report.** Scope per side, `--out`, `--report`, exit codes, the CSV with BOM. Kill tests:
   two sides with different DITAVAL files; sides swapped is detected from the meta line; a guessed root warns per side.
4. **Package wiring.** Workspaces, project references, `scripts/build-graph.test.cjs`, release workflow, `RELEASING.md`,
   `check-pack`, root README row, CHANGELOG. Integration test in `scripts/integration.test.cjs`: the same pairs from the
   library and the command.
5. **`laelaps` reader and `biconvert` dispatch**, with `tests/test_dita_pairs_reader.py` and a fixture written by the
   real `dita-corpus` (not hand-made, so the contract is tested from both ends).
6. **Acceptance on a real project (yours).** Run on a real en/zh pair; read the unmatched report first. The number
   that matters is not how many pairs, but whether any `by: position` pair you spot-check is wrong.

## 8. Open decisions (defaults in bold)

1. **Tree layout.** Are the English and Chinese versions two folders with the same relative paths, or one tree with
   `xml:lang` per topic, or different file names? **Default: two folders, same paths.** If it is not so, section 3.1
   changes before any code is written.
2. **Package or subcommand.** **New package `dita-corpus`** over a `dita-text pair` subcommand, because `dita-text`
   promises to read and write nothing but the feed and takes one scope, not two.
3. **Position pairing.** **On, with the equal-sequence rule**, flagged `by: "position"`. The stricter alternative is
   id-only, which would drop most text on projects whose paragraphs have no `@id`.
4. **XLSX.** **Not in the TypeScript tool** (section 5).
5. **Config file.** **None in v1** (section 4).

## 9. Not covered

- Pairing by topicref order, a mapping file, or fuzzy matching of text.
- Maps' `topicmeta`, images, attributes, and any topic no map reaches.
- Terminology on the pairs: a one-sided term check needs its own definition first (see the core roadmap).
- Any claim about quality on real data: it has not been run on one yet.

## Status

- [x] 1. `dita-text` library entry
- [x] 2. pairing (pure)
- [x] 3. command, pairs feed, report
- [x] 4. package wiring and integration test
- [x] 5. `laelaps` reader and `biconvert` (`laelaps` `71c962f`: `readers/dita_pairs.py`, `.jsonl` dispatch in `biconvert`;
  its fixture is the output of this command, and it is reproduced byte for byte from `dev` here)
- [x] 6. acceptance on a real project (how to run it, step by step: `acceptance-runbook.md`); what it found is closed
  (roadmap, N5), and the fixes are unreleased
