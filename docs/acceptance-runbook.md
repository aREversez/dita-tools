# Acceptance runbook: what to run on a real en/zh project

Written to run steps 6 (`docs/plans/bilingual-corpus-plan.md`) and 9 (`docs/plans/search-plan.md`) on a real project. Every command below was
dry-run on a synthetic en/zh project against this `dev`, except the steps marked **untested without a model**: they need
a real embedding model, which was not available where this was written. Replace `en/` and `zh/` with your two language
folders and `guide.ditamap` with your root map.

The verifier in step 4 (`verify_pairs.py`) is a separate prototype, not part of this repository: it keeps model code out
of `laelaps`, whose design forbids it. Without it, do steps 1 to 3 and 6; they need no Python and no model.

Relative paths are read from the current folder, not from `--root`. Run the commands in the project's folder, with the
paths to `packages/…` and `scripts/…` pointing into the `dita-tools` checkout, or give absolute paths.

## 0. Once

```
git clone -b dev https://github.com/aREversez/dita-tools.git && cd dita-tools
npm ci && npm run build

pip install numpy sentence-transformers          # the verifier (needs Python 3.9+)
```

Download the model once, so every later run works offline (**untested without a model**):

```
python -c "from sentence_transformers import SentenceTransformer as S; m = S('sentence-transformers/LaBSE'); m.save('models/LaBSE'); print('max input tokens:', m.max_seq_length)"
```

Keep the printed token limit: step 4 uses it.

## 1. Pair the two language versions (corpus plan, step 6)

```
node packages/dita-corpus/dist/cli.js \
  --src-map en/guide.ditamap --src-root en --src-lang en-US \
  --tgt-map zh/guide.ditamap --tgt-root zh --tgt-lang zh-CN \
  --out pairs.jsonl --report unmatched.csv
```

Exit `0` done; `1` a topic could not be read (the output is incomplete: fix that first); `2` the command failed.
The summary line tells you how many pairs were made **by id** and **by position**.

## 2. Read the unmatched report before anything else

Open `unmatched.csv` (UTF-8, opens in Excel). Every row is text that was *not* paired, with a reason. This is the safe
failure: nothing wrong was written. What to look for:

| If you see | It means |
| --- | --- |
| a whole file `file-only` on one side | a topic that exists in one language only: expected, or a missing translation |
| many rows from one file, `count` reasons | the two versions of that file have a different number of blocks between two ids: a paragraph added or removed in translation |
| `language` | a block whose `xml:lang` is not the side's language (a quoted English message in a Chinese topic) |

Write down the share of your text that ends up unpaired. If it is large, the cause is usually a few files.

## 3. Spot-check the position pairs (the number that matters)

The plan's acceptance criterion is not how many pairs, but **whether any `by: "position"` pair is wrong**. Pairing by
position is where a reordered paragraph slips through. In your own documents `<p>` usually has no `@id`, so most pairs
will be by position.

Check them in this order, because that is where the risk is:

1. Files with **several paragraphs of the same element in a row and no ids**.
2. Pairs flagged `length-ratio`, `numbers-differ` or `keys-differ` in `pairs.jsonl` (`flags` field).
3. A random 30 from the rest.

Write down: *pairs checked / wrong ones found*. A single wrong pair means the swap risk is real in your documents, and
step 4 earns its keep. Zero wrong in a hundred or two means it may be rare for your team.

## 4. Run the verifier (**untested without a model**)

```
python verify_pairs.py pairs.jsonl --out pairs.verified.jsonl --scores scores.csv --model models/LaBSE
```

Look at the summary on standard error (how many `swap-suspect`, how many `low-similarity`), then calibrate from
`scores.csv`:

1. Filter `by = position` and look at `similarity` for pairs you checked in step 3 and know are right: that is your
   normal range. `--low-sim` belongs below it. Re-run with a changed value if too many or too few are flagged.
2. Sort by `margin` ascending: a clearly negative margin means the pair prefers another target in its run. Read the
   lowest 20 and count how many are real swaps. If the real ones all sit below some margin and the false alarms above
   it, that is your `--cycle-gain` (the default 0.20 is a starting value, not a measurement).
3. If you found wrong pairs in step 3, check that the verifier flagged them. **That is the real test of the tool.**

Write down: *real swaps found / flagged by the verifier / false alarms*.

## 5. Make the corpus

```
python -m language_tools.cli pairs.verified.jsonl -o corpus --to tmx --to csv --qa     # run inside the laelaps checkout
```

The flags travel with each pair (`meta['dita']['flags']`). With `laelaps` at `ed66227` or later (on its `dev` branch),
`--qa` reports `keys-differ` as `KEYS_DIFFER`, and the TMX and CSV keep where each pair came from and its flags.
`numbers-differ` and `length-ratio` are not turned into issues: QA's own checks of numbers and length decide those.
A pair can therefore have full confidence there and still carry a flag, so review the `flags` too.

## 6. Search and chunks (search plan, step 9)

Write about **20 phrases you know the answer to** (English and Chinese words, an error code, an attribute name, a UI
label) in a UTF-8 file: one to a line, the query, a tab, the file of the topic you want, relative to the root. Separate
several files that would each answer with `|`. Then run

```
node scripts/search-accept.cjs --phrases phrases.tsv --map en/guide.ditamap --out report.md
```

The report has the rank of the wanted topic for each phrase, recall at 5 and mean reciprocal rank, the time and size of
the index, the chunk sizes, and under "Failures to look at" the top hits of every phrase whose wanted topic was not in
the first five. It holds your phrases and file names, so keep both files out of this repository.

A term that many topics use has more than one right answer: give each of them, separated with `|`, or choose a phrase
that belongs to one topic. Otherwise the rank says more about the choice of the wanted topic than about the search.

**Collecting real failures before changing ranking.** When a real user reports a search that missed, add the query and
the topic they expected (or should have found) as a row of `phrases.tsv`, and note it in a local failure log with what
came back instead and which of these it looks like:

| What you see | What it suggests | Not yet a reason to change |
| --- | --- | --- |
| a synonym returns near text that says another word | missing synonym | embedding or a thesaurus is a later decision |
| `synchronize` misses `synchronization`, `安装` misses `安装程序` | word forms | a trailing `*` already covers prefixes; stemming would not help Chinese |
| the answer is in a long paragraph that ranks below a short block | length normalization | lowering `b` cost recall at 5 in the 0.92 baseline |
| one Chinese character returns unrelated blocks | single-character terms | quoting `"..."` requires the characters together |
| the same text appears under several maps or places | publication ambiguity | `breadcrumbs` now shows each publication path; use `--map` or the breadcrumb to tell them apart |

Run the script again after adding the case: it now counts the miss, and its "Failures to look at" section keeps the top
hits beside the wanted topic so the next change to BM25 can be judged against the same evidence.

Then do the part a script cannot: open the hits listed under "Reused text to check by hand", and check that the first
place is where the *reader* sees the text and `reuse` is where the *writer* wrote it.

Judge the chunk sizes against the model's input limit from step 0. `kind: "group"`, `"code"` and `"block"` are chunks
longer than the limit that were not cut. If many chunks are near or over what the model takes (roughly, a token is 3 to 4
characters of English and about 1 to 2 of Chinese; check your model's own figure), run again with a lower
`--max-chars`. The default 1,200 is the plan's number, not a measurement.

## What to bring back

A few numbers and examples are enough to decide what to change next:

1. share of text left unpaired, and the main reasons (step 2)
2. position pairs checked / wrong (step 3)
3. real swaps / flagged by the verifier / false alarms, and the thresholds you settled on (step 4)
4. `report.md`, and whether the reused places were right (step 6)
