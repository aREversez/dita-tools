# One-language terminology check — design plan

Baseline: `dev` at `b78d04b`. Step 0 was run on a draft term list and the DITA-OT documentation, and the check is
released in `dita-check` 0.10.0; what step 0 found is in section 1a and the status is at the end. The decisions in
section 3 were confirmed or changed by that run.

## 1. What it is for

A project has words it must not use and words to use instead: an old product name, "click on" for "click", two
Chinese words for one thing. The check reports each forbidden use with its file and line, so that CI catches it as it
catches a broken link. It checks one language at a time. It does not compare a translation with its source; that
stays with the bilingual QA downstream.

## 1a. What step 0 showed

A draft list of 27 rules (20 English, 7 Chinese) was run over the public DITA-OT documentation
(`https://github.com/dita-ot/docs`, 3,734 text blocks in 212 files through `userguide.ditamap`). The list was written
to try the format, not taken from an official style guide.

| Run | Hits | What it showed |
| --- | --- | --- |
| First draft | 670 | 547 were `plug-in` or `plug-ins`, which that project uses as house style; the rule was wrong for them. |
| Without the `plug-in` and `just` rules | 114 | At least 9 were false hits from file names, a branch name and URLs, mostly inside `codeph` or `filepath`. |
| The rest | about 105 | Ordinary prose in a spot check; `via` alone is 46, and banning it is a style choice. |

What it changes in the design:

- **No default term list ships.** One wrong house-style rule made most of the noise; each project brings its own list.
- **Code-like inline elements and URLs must be skipped.** The plan already asked `dita-text` to leave out `codeph`,
  `filepath`, `cmdname`, `varname` and `apiname`; URLs in running text are skipped by the matcher too.
- **Step 0 is not a demand for every project.** It shows the matching works and where it fails, not that a project
  needs the check. The Chinese rules have not been run on a real Chinese project.

## 2. What the feed gives, and what it does not

The text comes from `dita-text` (`buildFeed`), the one place that reads DITA.

| Fact about the feed | Effect on the check |
| --- | --- |
| Reused content is reported once, where it is written | A term in a reused paragraph is one finding, at the place to fix it. |
| Keys are filled in; a record names them in `keys` | A product name from a key is checked. The finding may need fixing in the key definition, not at the reported line, and the feed does not say which words came from the key. |
| Code blocks, comments and metadata are left out | No false hits from code blocks. |
| Inline markup is flattened | Text in `uicontrol` and the like is checked as prose. Code-like inline elements (`codeph`, `filepath`, `cmdname`, `varname`, `apiname`, `option`) are left out when the term check asks `dita-text` to omit them. |
| A block that differs between key spaces is reported once for each | The check reports a finding once for each file, line and term. |
| A map's titles (`topicmeta`) are not in the feed | They are not checked in the first version. Say so in the report's "not checked" line. |
| A record has the line its element starts on, no column | Findings have a line only, as the other findings do. |

## 3. Decisions

| Question (from the roadmap) | Decision | Why |
| --- | --- | --- |
| Source only or target-aware | One language per rule, matched by the block's `lang` (a rule `en` covers `en-US` and other `en-*` tags). No pairing. | Target-aware checks need pairs, which `dita-corpus` makes and the downstream QA judges. |
| How terms are written | A JSON file: a list of rules `{ "lang", "forbidden", "use", "case", "allow", "severity" }`; `forbidden` is a phrase or a list of every form, `allow` likewise. No default list ships. | Read strictly like `dita-check.json`, with no new parser; step 0 showed a borrowed house-style rule is worse than none. A CSV or TBX import waits until someone has such a list. |
| Case | Ignored by default; `"case": true` for names (`iOS`). Text and terms are NFKC-normalised. | Fullwidth and halfwidth forms are the same word. |
| Inflection | None. A rule lists every form it forbids. | A stemmer would report words nobody listed, and is per language. |
| Word boundaries | Whole words where the script separates them. Substring for Han text, with `allow` for longer phrases that contain the term and are right. Han neighbours do not block a Latin word in mixed text. | `Intl.Segmenter` may split a domain term differently from its writer, which would miss it without a word. |
| URLs in prose | Skipped by the matcher; a URL is not prose. Includes a bare domain such as xref text `github.com/dita-ot/ext-plugins`. | Step 0 found a branch name and URLs reported as terms inside `codeph`/`filepath` and running text. |
| Repeats | One finding per block and rule, with the count in the message only if above one. | A baseline counts findings; one per block keeps it stable. |
| Reused text | Reported where written, as the feed does. | One fix, one finding. |
| Severity | `warning` by default, `error` per rule. | Turning the check on must not break a build that passed (`failOn` defaults to `error`). |
| Code-like inline elements | Excluded: `codeph`, `filepath`, `cmdname`, `varname`, `apiname`, `option`. `uicontrol` is checked. | `dita-text` leaves them out on request (`inlineCode: 'omit'`); the feed's default does not change. `option` was added after the step 6 run found `<option>html5-javascript</option>` reported as prose. |

## 4. Where it goes

In `dita-check`, not a new package: its report formats (text, JSON, GitHub, GitLab), baseline, severities and exit
codes are what the check needs. Findings have the category `terminology`, and a message that names the rule and the
replacement and no path or line, so that a baseline entry depends only on its `file`.

- `dita-check.json` gets a `terms` key (a path, or a list of paths). No `terms`, no check, and no change in output.
- **All five readers of `dita-check.json` refuse an unknown key.** `dita-text`, `dita-search`, `dita-fix` and
  `dita-mcp` must accept `terms` in releases published before or with the `dita-check` that uses it. A colleague with
  an older tool gets exit code 2 from a config that has it; the changelogs say so.
- `dita-check` gains a dependency on `dita-text`, and reads the project a second time for the feed.
  Measured with `npm run perf -- --no-budget --topics 600 --maps 10` on Windows: `dita-check` took 15.14 s
  without terms and 20.29 s with a 20-rule term file, which includes the feed read and the matching. The full
  `npm run perf` project has the terms run too, with its own budget.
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

## 7. Status

Steps 2–5 are released (`dita-check` 0.10.0): all five config readers accept `terms`; `dita-text` has the
`inlineCode: 'omit'` option with its feed unchanged by default; the matcher and the `dita-check` wiring, reports and
baseline are tested; the term file is in the README of `dita-check`; `npm run perf` has a `dita-check terms` run.
The term check runs only when `terms` is set, and `dita-fix rename` warns when it moves a path named by that key.

Step 6 has a run on the DITA-OT docs with the built tool and the 27-rule draft list: 104 findings (step 0's second
draft had 114). Omitting the code-like inline elements, now including `option`, and skipping URLs removed the false
hits: the 3 from `<option>html5-javascript</option>` are gone, and two bare-domain xref texts (`github.com/...`) are
skipped as URLs. The remaining 104 were prose in a spot check.

The Chinese validation used the 32-rule draft in
[terminology-zh.validation.json](../terminology-zh.validation.json) over the zh-CN manual in `vs-code-dita-viewer`
(`test-dita-file/manual`, `main.ditamap`, 56 topics): 45 findings (48 matches) in 23 files, exit 0 since all are
warnings. 23 of the 32 rules hit nothing (including `你`→`您`, protected by `allow: ["你好", "迷你"]`: the only
`你` in the corpus is the wake word `你好小星`, which would otherwise be one false hit). The feed reports 7 `复位`
but raw XML has 8, because one is an `indexterm` and metadata is left out. By editorial judgement, 7 of the 48
matches are worth reviewing for consistency (`设定` 1, `经由` 1, `还原` 2, prose `账户` 3); the other 41 are
house-style or word-sense mismatches for this project: `点击`→`单击` 29 (a touch UI uses 点击, as DITA-OT uses
plug-in), `复位`→`重置` 7 (hardware reset and `复位键`, a Han substring hit), `确定`→`确认` 2 (determine/fixed),
`档案`→`文件` 1 (compliance dossier), `预设`→`默认` 1 (preset, not default), and 1 inside the `uicontrol`
`账户与数据`. No matcher or feed change follows; it confirms no default list should ship and shows the
`uicontrol` and word-sense caveats.

A trial on a real single-source Chinese project (756 files, 3 maps with DITAVAL, 14 rules) passed on 2026-12-24.
Dropping a word the UI itself uses and refining one `allow` took 123 findings to 83.
