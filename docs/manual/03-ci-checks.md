English | [简体中文](zh-CN/03-ci-checks.md)

# Checking a project in CI

`dita-check` answers one question: is this DITA map broken? It is designed to be the step that fails a pull request
or pipeline when a reference, a key, an id or a house-style term is wrong.

## What is checked

`dita-check` runs the completeness checks of `@dita-viewer/core` on the map and on every map and topic it reaches:
broken `href`, `conref`, `conrefend`, `xref`, `data` and `longdescref`; undefined keys; missing images; links to
topics no map reaches; table layout; XML and DITA structure; and so on. The editor and `dita-check` share core's
rules, so both report:

- an `invalid-id-reference` error when a `conkeyref`'s key resolves to a file that does not hold the named element id;
- a `conref-cycle` error when content references lead back to themselves (the case `dita-text` warns as `(cycle)`);
- a `missing-resource` error for a `@longdescref` or `<longdescref href>` whose file is missing;
- a `non-utf8-file` warning for a map or topic in another encoding.

On top of those, `dita-check` adds duplicate topic ids and duplicate keys (judged per publication), and optionally
topics no map reaches (`orphans`) and forbidden terms (`terms`).

It does **not** validate against a DTD or RELAX NG schema. Keep DITA-OT or a schema validator in the build for that.

Every finding carries a category in square brackets. Common categories:

| Category | Meaning |
| --- | --- |
| `missing-reference`, `missing-resource`, `incorrect-case-reference` | A file the project names is not there, or the name differs in case. These are the categories `dita-fix links` may repair. |
| `undefined-key` | A `keyref`/`conkeyref` matches no key definition reachable from the map. |
| `duplicate-id`, `duplicate-key` | The same id or key is defined twice in one publication. |
| `unreferenced-link` | A link target is not listed in any map. The message says when a DITAVAL removed the target from the maps. |
| `unreferenced-file` | With `orphans`: a `.dita` file no map reaches (line 1). |
| `invalid-id-reference` | A `conkeyref` names an element id its target does not hold. |
| `conref-cycle` | A `conref` or `conkeyref` leads back to itself, so the content is not included. |
| `non-utf8-file` | The file is not UTF-8. |
| `validation`, `File could not be read` | The file is there and cannot be opened, so nothing in it was checked. |
| `terminology` | With `terms`: a forbidden term, with the replacement in the message. |
| `orphan-scan-incomplete` | With `orphans`: a folder could not be read, so the orphan search was partial. |
| `profiling-preference` | With `reportProfilingPreferences`: an attribute or value the configured `profiling` does not define. |

The rest of the categories and messages come from core. `scripts/troubleshooting.test.cjs` keeps the quoted messages
in the package READMEs in sync with the code.

After the finding count, the report prints what it looked at and what it did not check, so `no issues` is not read as
more than it is:

```
no issues
checked: 2 DITA files, starting from 1 map
looked for: missing topics and maps, undefined keys, files that are not UTF-8, ...
not checked: schema validity; topics no map reaches (set "orphans" in dita-check.json)
```

When `terms` is configured, the "looked for" line adds `forbidden terms`, and the "not checked" line adds
`terms in map titles` and how many blocks had no `xml:lang`.

## Exit codes and failing severity

| Code | Meaning |
| --- | --- |
| `0` | Nothing at or above the failing severity. |
| `1` | The project has issues at or above it. |
| `2` | The tool could not do its job: no such map, a bad option, a malformed config or baseline, a DITAVAL outside the root, maps in different repositories, and so on. The reason goes to stderr, stdout stays empty. |

`--fail-on error` is the default; `--fail-on warning` fails on warnings too. Findings of severity `info` never fail a
build. Terminology findings are warnings unless a rule says `"severity": "error"`, so turning terminology on does not
break a build that passed.

## Output formats

| Format | Use |
| --- | --- |
| `text` (default) | One line per finding `file:line: severity: message [category]`, then a count. Clickable in most editors and CI logs. |
| `json` | Structured data for scripts: `maps`, `summary` (counts by severity and category), `findings`, `refused`, and optionally `baseline` and `scope`. |
| `github` | GitHub annotations (`::error`, `::warning`, `::notice`), up to ten of each severity, then text lines. |
| `gitlab` | GitLab Code Quality JSON array. |

- `--json` is another name for `--format json`.
- `--output <file>` writes the `json` or `gitlab` report to a file and still prints the text report to stdout, so a
  job can keep the file as an artifact while the log stays readable. The file is written whether or not the build
  passes.
- In `github` and `gitlab` formats, paths are relative to the folder the CI system calls the project
  (`GITHUB_WORKSPACE`, `CI_PROJECT_DIR`, or the current folder), which may differ from the read root.
- The text report also says how many findings are missing-file references (`missing-reference`, `missing-resource`,
  `incorrect-case-reference`) and suggests `dita-fix links`. Other formats do not carry that note.

### GitHub Actions

The action in `packages/dita-check` runs the command with `--format github` and fails the step with its exit code:

```yaml
name: DITA
on: pull_request
jobs:
  dita-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: aREversez/dita-tools/packages/dita-check@dita-check-<version>
        with:
          version: <version>
          maps: |
            docs/guide.ditamap
            docs/admin.ditamap
          baseline: dita-check-baseline.json
```

Inputs: `maps` (one per line; omit to take them from the config file), `config`, `root`, `ditaval`, `baseline`,
`fail-on`, `working-directory`, `version`. They are passed as arguments, never as script text. Pin the version you
tested.

### GitLab CI

```yaml
dita-check:
  image: node:22
  script:
    - npx dita-check@<version> docs/guide.ditamap --format gitlab --output gl-code-quality-report.json
  artifacts:
    when: always
    reports:
      codequality: gl-code-quality-report.json
```

`when: always` uploads the report even when the job fails, which is when it matters.

### Any other CI system

Run `dita-check <map>` and let a non-zero exit code fail the job. Use `--format json` if a script needs the findings,
or `--output` to keep a report artifact.

## Baselines

A project with existing issues can adopt the check today by recording what is already there and failing only on what
is new:

```
dita-check docs/guide.ditamap --baseline dita-check-baseline.json --update-baseline   # once; commit the file
dita-check docs/guide.ditamap --baseline dita-check-baseline.json                     # in CI from then on
```

Or set `"baseline": "dita-check-baseline.json"` in `dita-check.json`. With a baseline active, the report lists only
new findings and says how many known issues it left out.

How "known" is decided:

- Same file, same category, same message. The line does not count, so an old finding that moves down a file stays
  old, and neither does severity.
- A finding repeated in one file is counted. If it occurs more often than the baseline says, the occurrences on later
  lines are new.
- An old finding in a renamed file is new. Run `--update-baseline` after a rename.
- A terminology message ends in `(N times)` when a rule matches more than once in a block, and the message is part
  of the identity: changing the count (including a partial fix) reports the finding as new so what is left is looked
  at again.
- The file itself is sorted JSON with one entry per line and no line numbers, so refreshing it after an unrelated
  edit produces no diff. Commit it.

Housekeeping:

- `--update-baseline` rewrites the file from the current run, including findings of every severity, and exits `0`.
  Do it in the same commit as the fixes.
- When issues are fixed, the baseline still lists them and the report says how many known issues no longer occur.
- A missing baseline file is an error (exit 2), not an empty baseline: a mistyped path cannot make every old issue
  look new.

## Adopting the check in an existing project

A recipe that goes from "nothing" to "CI fails on new problems":

1. Run `npx dita-check` and fix what is cheap (most missing references are repaired by `dita-fix links`).
2. Record the rest: `npx dita-check --baseline dita-check-baseline.json --update-baseline` and commit the baseline.
3. Add the CI step (the GitHub Action or the GitLab snippet above).
4. Turn on the checks that fit the project in `dita-check.json`: `orphans` to find stale topics, `terms` for house
   style.
5. When the baseline is clean, drop the baseline and let the check guard everything.

When upgrading `dita-check` across a release whose changelog says a check reports more (or less), run
`--update-baseline` once and review the baseline diff in the same commit, so new findings are decided on rather than
silently absorbed.

## A check before a release, start to finish

The project:

```
guide/
  dita-check.json            { "root": ".", "maps": ["maps/guide.ditamap"], "orphans": true }
  maps/guide.ditamap         lists welcome.dita and setup/installation.dita
  topics/welcome.dita        links to installation.dita, which is in setup/
  topics/setup/installation.dita
  topics/old-notes.dita      in no map
```

**1. Check.** The exit code is `1`, so the release waits.

```
$ npx dita-check
topics/old-notes.dita:1: warning: File is not reached from the maps that were checked: no map lists it and no reached file links to it [unreferenced-file]
topics/welcome.dita:6: error: Referenced topic not found: installation.dita [missing-reference]
topics/welcome.dita:6: warning: Link target is not referenced in any map: installation.dita [unreferenced-link]
3 issues: 1 error, 2 warnings
...
```

**2. Preview the repair.** Read the edits before you let anything write.

```
$ npx dita-fix links
3 files read; 1 reference to 1 missing file.

Would repair 1 missing file, 1 reference:
  topics/installation.dita -> topics/setup/installation.dita  (1 reference)

Edits:
  topics/welcome.dita:6:24  installation.dita -> setup/installation.dita

Dry run: nothing was written. Run again with --write to apply.
```

**3. Write, then check again.** The exit code is now `0`.

```
$ npx dita-fix links --write
...
Done. Review the changes with your version control.

$ npx dita-check
topics/old-notes.dita:1: warning: File is not reached from the maps that were checked: no map lists it and no reached file links to it [unreferenced-file]
1 issue: 1 warning
...
```

**4. Decide on what is left.** The warning does not block the release, but someone has to answer it: add
`old-notes.dita` to a map, delete it, or list it in `orphans.ignore`.

If the release is filtered, check what you ship: `dita-check maps/guide.ditamap --ditaval <file>`. The last line of the
report says schema validity is not checked, so the build still needs DITA-OT or a validator.

## Topics no map reaches (`orphans`)

The checks start from maps, so a `.dita` file that no map lists and nothing links to is never looked at. With
`"orphans"` in `dita-check.json`, `dita-check` also searches the root for such files and reports each as
`unreferenced-file` on line 1:

```json
{ "orphans": true }
```

or leave out folders and files that are meant to stay out of every map:

```json
{ "orphans": { "ignore": ["docs/templates", "docs/draft.dita"] } }
```

Details:

- A file counts as reached when a map lists it, a reached file links to it, or a key definition names it, whether or
  not a DITAVAL leaves it out of one map.
- Only `.dita` files are searched; dot-folders, `node_modules` and symbolic links are skipped.
- "Reached" means by the maps of this run. In a multi-map run, a file only an unnamed map uses is reported.
- An unreadable folder under the root does not stop the search: other folders are still reported and the folder is
  reported as `orphan-scan-incomplete`.
- An unreadable file does stop it: the topics only that file links to would look unreferenced.
- If the root itself cannot be read, the run fails with exit 2.

Run `dita-check` with orphans once before a rename or a link repair: `dita-fix` only sees files the run's maps reach.

## Forbidden terms (`terms`)

With `"terms"` in `dita-check.json`, `dita-check` also checks the prose for forbidden words and phrases and reports
the replacement to use. It reads the text through `dita-text`, so keys are filled in, reused content is reported once
where it is written, and DITAVAL-excluded content is left out.

A term file is a JSON array of rules:

```json
[
  { "lang": "en", "forbidden": ["click on", "clicks on"], "use": "click" },
  { "lang": "en", "forbidden": ["Javascript"], "use": "JavaScript", "case": true },
  { "lang": "zh", "forbidden": ["登陆"], "use": "登录", "allow": ["登陆舰"], "severity": "error" }
]
```

| Field | Meaning |
| --- | --- |
| `lang` | Language of the rule. `en` matches blocks whose `xml:lang` is `en`, `en-US` or another `en-*`. Blocks with no language are not checked. |
| `forbidden` | A phrase, or a list of every form the rule forbids. There is no stemming. |
| `use` | The replacement named in the finding. |
| `case` | `true` matches exactly; the default ignores case. Use it for names such as `iOS` or `JavaScript`. |
| `allow` | A longer phrase or list of phrases that contain the forbidden text and are right; not reported inside them. A phrase equal to the forbidden term is an error. |
| `severity` | `"warning"` (default) or `"error"`. |

Matching rules worth knowing:

- Text and terms are NFKC-normalised; soft hyphens and zero-width characters are dropped first. Fullwidth and
  halfwidth forms are the same word.
- A term in Han characters matches inside a run of characters (Chinese has no spaces), which is why `allow` exists.
  Other terms match as whole words only; Han neighbours do not extend a Latin word. Whitespace between two Han
  characters is ignored.
- Japanese, Korean and Thai are not supported: a term followed by a particle or written without spaces is usually
  missed.
- Code blocks and code-like inline elements (`codeph`, `filepath`, `cmdname`, `varname`, `apiname`, `option`,
  `parmname`, `userinput`, `systemoutput`) are not checked. `uicontrol` is checked, so a forbidden term that is a real
  UI label is reported where the label is quoted.
- URLs in running text are skipped, including bare domains as link text.
- A rule that matches several times in one block is one finding, with the count in the message only when above one.
  Findings have category `terminology` and no path or line in the message.
- Map titles (`topicmeta`) are not checked in this version.
- No term list ships with the tools: every project brings its own list.

The term file is read strictly, like `dita-check.json`: a file that is not JSON, a wrong type, an unknown key or a
malformed rule exits with 2 and names the file and rule. All tools that read `dita-check.json` accept the `terms`
key, so the same config works in CI and in `dita-fix`, `dita-text`, `dita-search` and `dita-mcp`.

When `terms` is set, `dita-check` reads the project a second time for the feed; on a large project that is visible in
run time. The performance check in `scripts/perf` budgets for it.

## Profiling preferences (`profiling`)

`reportProfilingPreferences` compares the profiling attributes in the content against what the project allows. It is
off by default; turn it on under `checks` and say what the project allows in `profiling`:

```json
{
  "checks": { "reportProfilingPreferences": true },
  "profiling": {
    "attributes": { "audience": ["admin", "user"], "platform": [] },
    "singleValue": ["platform"]
  }
}
```

| Field | Meaning |
| --- | --- |
| `attributes` | Each profiling attribute mapped to the values it may carry. An empty list defines the attribute without restricting its values. |
| `singleValue` | Attributes that may carry only one value at a time. |

What the check reports, all category `profiling-preference`:

- An attribute the lists do not define: a warning naming the attribute and the element it sits on.
- A value outside the attribute's list: a warning naming the attribute and the value.
- A single-value attribute carrying several values: a warning.
- With the check on and no attributes configured: one info finding saying the preferences are not configured.

Two exceptions match Oxygen: `@rev` is never judged against the preferences, and where a subject scheme enumerates
an attribute, the scheme's values take the place of the configured list; a value the scheme rejects is an error of
category `subject-scheme-violation`.

The key is read strictly like the rest of the file: an unknown key, an empty attribute name, a value that is not a
list of strings, or an empty `singleValue` entry exits with 2 and names the file and the key. All tools that read
`dita-check.json` accept `profiling`, so the same config works in CI and in `dita-fix`, `dita-text`, `dita-search`
and `dita-mcp`; `dita-check` and `dita-mcp` are the ones that run the check.

## Several maps in one run

`dita-check a.ditamap b.ditamap` checks both in one crawl, so a topic that `a` links to and only `b` lists is not
reported as unreferenced. Duplicate ids and keys are judged per publication, so an English and a Chinese map can be
checked together, and so is a content reference loop: a key another map defines differently neither hides nor
invents one. Maps using different DITAVAL files cannot share a crawl; each DITAVAL file gets its own run and
those maps do not see each other. A finding reported by two runs is printed once. See
[Projects, roots and configuration](02-projects-and-config.md#several-maps-and-ditavals) for the config shape.

### Four maps, two brands: a worked example

`acme-docs` ships two brands (`acme`, `oem`), each with two build targets (`web`, `pdf`). That gives four maps, paired
with two brand DITAVAL files:

- `maps/acme-web.ditamap` and `maps/acme-pdf.ditamap` use `filters/acme.ditaval`;
- `maps/oem-web.ditamap` and `maps/oem-pdf.ditamap` use `filters/oem.ditaval`.

Sharing one DITAVAL between two maps is fine, and it is what keeps the two acme targets in one run. The complete
`dita-check.json`:

```json
{
  "root": ".",
  "maps": [
    { "map": "maps/acme-web.ditamap", "ditaval": "filters/acme.ditaval" },
    { "map": "maps/acme-pdf.ditamap", "ditaval": "filters/acme.ditaval" },
    { "map": "maps/oem-web.ditamap", "ditaval": "filters/oem.ditaval" },
    { "map": "maps/oem-pdf.ditamap", "ditaval": "filters/oem.ditaval" }
  ]
}
```

What `dita-check` does with it:

- **Groups by DITAVAL.** It runs two crawls: the two acme maps together under `filters/acme.ditaval`, and the two oem
  maps together under `filters/oem.ditaval`. The groups do not see each other's content.
- **Judges duplicates per publication.** A duplicate id or key is reported only when one root map reaches both items,
  so the acme and oem maps can use the same id or define the same key without a false `duplicate-id` or
  `duplicate-key`. Within the acme run, `acme-web` and `acme-pdf` are still two publications: sharing a run does not
  make one map's ids the other's.
- **Prints a shared finding once.** A finding that both runs report (a topic both brands reach, for example) appears
  once in the report.
- **Searches for orphans without a filter.** With `orphans` set, the search reads all four maps unfiltered, so a topic
  any map lists is not an orphan. The DITAVAL decides what each run checks, not what counts as reached.
- **Keeps the pairing on the command line.** `dita-check maps/acme-web.ditamap` replaces the config's `maps` with
  that one map, but the map keeps `filters/acme.ditaval` because the config pairs them. Give `--ditaval <file>` to
  override it for that one map; `--ditaval` cannot be used with several maps on the command line.

An agent sees the same picture through the same `dita-check.json`: `check` follows the grouping and applies the
DITAVALs, and `project_diagnostics` lists each configured map with its DITAVAL and runs each group separately, with
discovered `.ditaval` files reported under `filters` (a hint only, never a guessed pairing). Two differences remain:
terminology is checked only by `dita-check`, and `project_diagnostics` does not apply `baseline` or `orphans.ignore`.
See [Working with an AI agent](05-ai-agent.md#what-project_diagnostics-returns) for what its summary reports and
[Limits to know](05-ai-agent.md#limits-to-know).
