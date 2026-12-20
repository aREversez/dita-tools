# Acceptance runbook: what to run on a real en/zh project

Written to run steps 6 (`bilingual-corpus-plan.md`) and 9 (`search-plan.md`) on a real project. Every command below was
dry-run on a synthetic en/zh project against this `dev`, except the steps marked **untested without a model**: they need
a real embedding model, which was not available where this was written. Replace `en/` and `zh/` with your two language
folders and `guide.ditamap` with your root map.

The verifier in step 4 (`verify_pairs.py`) is a separate prototype, not part of this repository: it keeps model code out
of `laelaps`, whose design forbids it. Without it, do steps 1 to 3 and 6; they need no Python and no model.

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

The flags travel with each pair (`meta['dita']['flags']`). laelaps's QA does not turn them into issues yet, so a flagged
pair still shows confidence 1.00 there: review by the `flags` in `pairs.verified.jsonl` or `scores.csv`, not by
status.

## 6. Search and chunks (search plan, step 9)

Index the project once and note the time and the size of the index:

```
time node packages/dita-search/dist/cli.js index --map en/guide.ditamap --out index.json
ls -l index.json
```

Then take about **20 phrases you know the answer to**: English and Chinese words, an error code, an attribute name, a UI
label. For each, run

```
node packages/dita-search/dist/cli.js query "a phrase" --index index.json
```

and write down **the rank of the topic you wanted** (1 = first hit; "not found" if it is absent). The number that matters
is that rank, not how many hits a query returns. Then read ten hits of reused text (a conref or a key) and check that
`file:line` opens the place where the *reader* sees the text and `reuse` names the place where the *writer* wrote it.

Finally the chunks, judged against the model's input limit from step 0:

```
node packages/dita-search/dist/cli.js chunks --map en/guide.ditamap --out chunks.jsonl
python - <<'EOF'
import json, statistics
c = [json.loads(l) for l in open('chunks.jsonl', encoding='utf-8')][1:]
n = sorted(len(x['text']) for x in c)
print(len(n), 'chunks; chars: median', statistics.median(n), 'p90', n[int(.9*len(n))], 'max', n[-1])
print({k: sum(x['kind'] == k for x in c) for k in sorted({x['kind'] for x in c})})
EOF
```

`kind: "group"`, `"code"` and `"block"` are chunks longer than the limit that were not cut. If many chunks are near or
over what the model takes (roughly, a token is 3 to 4 characters of English and about 1 to 2 of Chinese; check your
model's own figure), lower `--max-chars`. The default 1,200 is the plan's number, not a measurement.

## What to bring back

A few numbers and examples are enough to decide what to change next:

1. share of text left unpaired, and the main reasons (step 2)
2. position pairs checked / wrong (step 3)
3. real swaps / flagged by the verifier / false alarms, and the thresholds you settled on (step 4)
4. the rank of the wanted topic for each of the 20 phrases, and whether `file:line` and `reuse` pointed to the right places (step 6)
5. time to index and size of the index (step 6)
6. chunk size median / p90 / max, and how many exceed the model's input limit (step 6)
