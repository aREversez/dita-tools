# One-language terminology check — design plan

Baseline: `dev` at `b78d04b`. **Proposed, not built.** The decisions in section 3 are proposals to be confirmed, and
step 0 is the condition for building at all.

## 1. What it is for

A project has words it must not use and words to use instead: an old product name, "click on" for "click", two
Chinese words for one thing. The check reports each forbidden use with its file and line, so that CI catches it as it
catches a broken link. It checks one language at a time. It does not compare a translation with its source; that
stays with the bilingual QA downstream.

## 2. What the feed gives, and what it does not

The text comes from `dita-text` (`buildFeed`), the one place that reads DITA.

| Fact about the feed | Effect on the check |
| --- | --- |
| Reused content is reported once, where it is written | A term in a reused paragraph is one finding, at the place to fix it. |
| Keys are filled in; a record names them in `keys` | A product name from a key is checked. The finding may need fixing in the key definition, not at the reported line, and the feed does not say which words came from the key. |
| Code blocks, comments and metadata are left out | No false hits from code blocks. |
| Inline markup is flattened | Text in `codeph`, `filepath`, `uicontrol` and the like is checked as prose. A file name or a button label can be a false hit. |
| A block that differs between key spaces is reported once for each | The check reports a finding once for each file, line and term. |
| A map's titles (`topicmeta`) are not in the feed | They are not checked in the first version. Say so in the report's "not checked" line. |
| A record has the line its element starts on, no column | Findings have a line only, as the other findings do. |

## 3. Proposed decisions

| Question (from the roadmap) | Proposal | Why |
| --- | --- | --- |
| Source only or target-aware | One language per rule, matched by the block's `lang`. No pairing. | Target-aware checks need pairs, which `dita-corpus` makes and the downstream QA judges. |
| How terms are written | A JSON file: a list of `{ "lang", "forbidden", "use", "case", "allow", "severity" }`. | Read strictly like `dita-check.json`, with no new parser. A CSV or TBX import waits until someone has such a list. |
| Case | Ignored by default; `"case": true` for names (`iOS`). Text and terms are NFKC-normalised. | Fullwidth and halfwidth forms are the same word. |
| Inflection | None. A rule lists every form it forbids. | A stemmer would report words nobody listed, and is per language. |
| Word boundaries | Whole words where the script separates them. Substring for Han text, with `allow` for longer phrases that contain the term and are right. | `Intl.Segmenter` may split a domain term differently from its writer, which would miss it without a word. |
| Repeats | One finding per block and rule, with the count in the message only if above one. | A baseline counts findings; one per block keeps it stable. |
| Reused text | Reported where written, as the feed does. | One fix, one finding. |
| Severity | `warning` by default, `error` per rule. | Turning the check on must not break a build that passed (`failOn` defaults to `error`). |
| Code-like inline elements | Excluded: `codeph`, `filepath`, `cmdname`, `varname`, `apiname`. `uicontrol` is checked. | Needs `dita-text` to say where these are, or to leave them out on request. The feed's default does not change. |

## 4. Where it goes

In `dita-check`, not a new package: its report formats (text, JSON, GitHub, GitLab), baseline, severities and exit
codes are what the check needs. Findings have the category `terminology`, and a message that names the rule and the
replacement and no path or line, so that a baseline entry depends only on its `file`.

- `dita-check.json` gets a `terms` key (a path, or a list of paths). No `terms`, no check, and no change in output.
- **All five readers of `dita-check.json` refuse an unknown key.** `dita-text`, `dita-search`, `dita-fix` and
  `dita-mcp` must accept `terms` in releases published before or with the `dita-check` that uses it. A colleague with
  an older tool gets exit code 2 from a config that has it; the changelogs say so.
- `dita-check` gains a dependency on `dita-text`, and reads the project a second time for the feed.
  Measure this with `npm run perf`, not with an estimate.
- Release order: `dita-text`, then `dita-check`, `dita-search`, `dita-fix` and `dita-mcp`.

## 5. Steps

0. **Show the need.** Collect a real term list (20 rules or more, at least one language) and run a throwaway script
   over the feed of a real project. Record the hits, the false hits and their causes. Stop here if the list does not
   exist or the hits are not worth a build failure. A synthetic result does not count.
1. Confirm or change the decisions of section 3 from what step 0 found.
2. Accept `terms` in every config reader; `scripts/config-contract.test.cjs` holds them to each other.
3. The matcher, a pure function of records and rules, with tests for English, Chinese, mixed text, fullwidth forms,
   `allow` and a term split by inline markup.
4. `dita-text`: leave out the code-like inline elements on request, with the feed unchanged by default.
5. Wire it into `dita-check`, with the baseline and each report format tested, and the term file in the README.
6. Run on the real project of step 0 and record precision before release.

## 6. Not in the first version

Target-language or pair checks, stemming, suggestions applied by `dita-fix`, models, a term editor, and map titles.
