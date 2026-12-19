# dita-corpus

Pairs the text of two language versions of a DITA project, for a bilingual corpus (translation memory).

> **Not released yet.** This is the pairing, as pure functions. The command, the pairs feed and the unmatched report
> follow (see `docs/bilingual-corpus-plan.md` at the root of the repository); the package stays `private` until then.

A wrong pair in a translation memory costs more than a missing one, so the pairing pairs only where there is evidence,
and lists everything else with the reason.

## How blocks are paired

The input is the records of two [`dita-text`](../dita-text) feeds, one per language, each with paths relative to its
own root.

1. **Files** are paired by path, compared exactly (`A.dita` and `a.dita` are two files). A file on one side only is
   listed: every block of it is unmatched, `file-only`.
2. **Anchors.** Inside a file, two blocks with the same `@id` and the same element are a pair, `by: "id"`, when the id
   is used once on each side. An id used twice on a side, or on two different elements, is not an anchor. An anchor
   that is moved (the two sides do not agree on its place) is still a pair, but it does not split the file into runs.
3. **Runs.** What stands between two anchors (or an anchor and an end of the file) and is not paired by id is a run.
   A run is paired in order, `by: "position"`, **only** if both sides have the same number of blocks and the same
   elements in the same order. Otherwise the whole run is listed, `run-differs`, with how it differs. So one extra
   paragraph never shifts the pairs after it by one, and with anchors it cannot reach past them.
4. **Nothing else.** No match on the text or on its length.

Also decided here:

- **Language.** With `srcLang` / `tgtLang`, a block whose `xml:lang` is another language than its side's (compared
  without the region) is left out and listed, `language`. A block that says no language is kept.
- **Ambiguous files.** If two blocks of a file start on the same line with the same element, on either side, the whole
  file is listed, `ambiguous-file`: that is a text read in two key spaces (the feed keeps both when they differ) or
  XML written on one line, and which copy belongs with which is a guess.
- **Flags.** A pair whose texts differ in length by more than ten times, when the longer has 20 characters or more,
  carries `length-ratio`. It is still a pair; deciding what to drop is the QA's job, not the pairing's.

## API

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
