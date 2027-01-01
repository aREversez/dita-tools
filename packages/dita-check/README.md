# dita-check

> Part of [dita-tools](https://github.com/aREversez/dita-tools#which-tool-do-i-need), a set of command-line and agent
> tools for DITA projects.

Fails a build when a DITA map is broken. It runs the completeness checks of
[`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core) on a map and on every map and topic it
reaches, and exits with a code a CI job can act on.

Needs Node 20 or later.

```
npx dita-check docs/guide.ditamap
npm install --save-dev dita-check        # or keep it with the project that has the maps
```

```
dita-check [<map>...] [--config <file>] [--root <dir>] [--ditaval <file>] [--fail-on error|warning]
            [--baseline <file> [--update-baseline]] [--format text|json|github|gitlab [--output <file>]]
```

```
$ dita-check docs/guide.ditamap
docs/install.dita:15: error: Referenced topic not found: troubleshooting.dita [missing-reference]
docs/install.dita:15: warning: Link target is not referenced in any map: troubleshooting.dita [unreferenced-link]
2 issues: 1 error, 1 warning
note: 1 finding is a broken file reference that dita-fix links may be able to repair
  see what it would change: dita-fix links --map docs/guide.ditamap   (--write makes the changes)
```

## What it checks

Everything the completeness check of the VS Code DITA Viewer does (broken `href`, `conref` and
`xref`, undefined keys, missing images, links to topics no map reaches, table layout and so on), plus
**duplicate topic ids** and **duplicate keys**, which a build wants and the Oxygen defaults leave off. The editor
and `dita-check` share core's rules, so both report a `conkeyref` whose key resolves to a file but whose element id
(`key/id` or `key/topic/id`) is not in it as an `invalid-id-reference` error, a `@longdescref` or
`<longdescref href>` whose file is not there as a `missing-resource` error, and a content reference loop (two
elements that `conref` or `conkeyref` each other, or a chain that leads back to itself, the case `dita-text` warns as
`(cycle)`) as a `conref-cycle` error at each reference that closes it, judged per publication; a loop inside content
a DITAVAL excludes is left out. A map or topic that is not UTF-8 (a GBK or UTF-16 file) is a
`non-utf8-file` warning: a build may read it, but `dita-text`, `dita-search` and `dita-corpus` leave its text out and
`dita-fix` does not rewrite it. It does not fail the run unless `--fail-on warning` is given. A file that is there and
cannot be read (a permission error, say) is a `validation` error, `File could not be read`: nothing in it was checked.
The category of each finding is in square brackets.

Any of these checks can be switched on or off in the [config file](#the-config-file). It checks references and consistency. It does **not** validate against a schema or a DTD: keep DITA-OT or a
RELAX NG validator in the build for that.

After the count, the report says what it looked at, so that `no issues` is not read as more than it is:

```
no issues
checked: 2 DITA files, starting from 1 map
looked for: missing topics and maps, undefined keys, files that are not UTF-8, content reference cycles, images and other files, the spelling and form of references, XML and DITA structure, links to topics in no map, table layout, duplicate topic ids, duplicate keys
not checked: schema validity; topics no map reaches (set "orphans" in dita-check.json)
```

With `"terms"` set, the looked-for line adds `forbidden terms` and the not-checked line adds `terms in map titles`. Blocks with no
`xml:lang` match no rule, and that line says how many there were.

## Several maps

`dita-check a.ditamap b.ditamap` checks both in one run, in one crawl: a topic that `a` links to and only `b`
lists is not reported as "not referenced in any map". **Duplicate ids and keys are judged per publication**, though:
a topic id or key that `a` and `b` define separately is reported only when one root map reaches both, so an English
and a Chinese map of the same project can be checked together without false `duplicate-id` and `duplicate-key`
findings. A content reference loop is judged per publication too: a key that `b` defines differently does not hide
or invent a `conref-cycle` for a topic both maps publish. Maps that use different DITAVAL files cannot share a crawl (a DITAVAL changes what is kept), so each
DITAVAL file gets a run of its own and those maps do not see each other. A finding that two runs report is printed
once.

The maps must be in the same repository, or you must name the root with `--root`. A path that is not a DITA map
makes the whole run exit 2 and names the entry, so one wrong path among several cannot give a green build.
`--ditaval` applies to one map; give several maps each their own in the config file.

## The config file

A project can fix what it checks in `dita-check.json`, which is read from the folder the command runs in, or from the
file `--config` names:

```json
{
  "root": "..",
  "failOn": "warning",
  "baseline": "dita-check-baseline.json",
  "maps": [
    "docs/guide.ditamap",
    { "map": "docs/admin.ditamap", "ditaval": "docs/admin.ditaval" }
  ],
  "checks": { "reportUnreferencedLinks": false, "reportMultipleRefs": true },
  "profiling": { "attributes": { "audience": ["admin", "user"] }, "singleValue": ["platform"] },
  "orphans": { "ignore": ["docs/templates"] },
  "terms": ["terms.json"]
}
```

| Key | Meaning |
| --- | --- |
| `root` | What may be read; see below. |
| `failOn` | `"error"` (default) or `"warning"`. |
| `baseline` | A baseline file; see [The baseline](#the-baseline). |
| `maps` | A path, or an object with a `map` and the `ditaval` that applies to it. |
| `checks` | `true` or `false` per check; what is not named keeps its default. |
| `profiling` | The profiling attributes and values the project allows; used by `reportProfilingPreferences`. See below. |
| `orphans` | `true`, or an object with `ignore`: look for topics no map reaches; see [Topics no map reaches](#topics-no-map-reaches). Off unless set. |
| `terms` | A path, or a list of paths, to term files; see [Terms](#terms). Off unless set. |

Paths are relative to the folder of the config file. The names under `checks` are the ones `@dita-viewer/core` uses: `batchValidate`, `checkNonDita`, `reportOutsideMapFolder`, `reportUnreferencedLinks`,
`reportMultipleRefs`, `checkDuplicateTopicIds`, `reportDuplicateKeys`, `reportUnreferencedKeys`,
`reportUnreferencedReusable`, `reportTableProblems`, `identifyProfilingConflicts`, `reportProfilingPreferences`.
Web links are not tested and nothing reaches the network. Core's switch for that, `includeRemote`, is refused when
it is `true`.

`profiling` says what the project allows, for `reportProfilingPreferences` (off by default; turn it on under
`checks`). `attributes` maps each profiling attribute to the values it may carry — an empty list defines the
attribute without restricting its values — and `singleValue` lists attributes that may carry only one value at a
time. An attribute or a value the lists do not define is a warning, and so is a single-value attribute with several
values; all are category `profiling-preference`. `@rev` is never judged against the lists, and a subject scheme
enumeration takes the place of the list for the attribute it enumerates. With the check on and no attributes
configured, the run reports one info finding saying the preferences are not configured. All tools that read
`dita-check.json` accept `profiling`, so one config file works everywhere; `dita-check` and `dita-mcp` are the ones
that run the check. See [Profiling preferences](../../docs/manual/03-ci-checks.md#profiling-preferences-profiling)
in the manual.

The file is read strictly. A key or a check name it does not know, an empty `maps` or `terms`, or a value of the
wrong type exits with 2 and names the file and the key, because a typo would otherwise leave a check on that you
meant to turn off.

The command line wins over the file, and the file over the defaults: `--fail-on`, `--root` and `--config` override
what the file says, and maps on the command line **replace** the file's list (they are not added to it). A map named
on the command line that the file lists too keeps the `ditaval` the file gives it, so that `dita-check admin.ditamap`
checks what the run of the file checks for that map (the summary says "filtered by DITAVAL"); `--ditaval` gives it
another one. `dita-fix` and `dita-text` do the same.

## Topics no map reaches

The checks start from the maps, so a `.dita` file that no map lists and nothing links to is never looked at: it does
not build, and nobody notices that it went stale. With `"orphans"` in `dita-check.json`, `dita-check` also searches the
root for such files and reports each as a warning, category `unreferenced-file`, on line 1:

```
docs/old/stale.dita:1: warning: File is not reached from the maps that were checked: no map lists it and no reached file links to it [unreferenced-file]
```

`"orphans": true` searches everything under the root. `"orphans": { "ignore": ["docs/templates", "docs/draft.dita"] }`
leaves out files, and folders with everything under them, that are meant to stay out of every map; the paths are
relative to the config file.

A folder under the root that cannot be read (a permission error, say) does not stop the search: the files in the other
folders are still reported, and the folder is a warning of its own, category `orphan-scan-incomplete`, so that a short
list is not taken for the whole one. The summary then says the search was partial. A folder under an ignored path is
not reported. When the root itself cannot be read there is no search, and the run fails with exit code 2.

When a file cannot be read, there is no search at all: the topics only it links to would look unreferenced. The
summary says that they were not looked for.

- A file counts as reached when a map lists it, a reached file links to it or a key definition names it, whether or
  not it is in the build: a topic that a DITAVAL leaves out of one map is not an orphan.
- Only `.dita` files are searched. Folders whose name starts with a dot, `node_modules` and symbolic links are skipped.
- "Reached" means by the maps of this run. With several maps in one run, a file that any of them reaches is reached; a
  file that only a map you did not name uses is reported.

## Terms

With `"terms"` in `dita-check.json`, `dita-check` also checks the prose of the project for forbidden words and
phrases, and reports the replacement to use. It reads the text through `dita-text`, so keys are filled in, reused
content is reported once where it is written, and content a DITAVAL excludes is left out. Each rule has one
language and is matched against blocks of that language. The check is there to fail a build when a writer uses a
term the project has retired; it does not compare a translation with its source.

```json
[
  { "lang": "en", "forbidden": ["click on", "clicks on"], "use": "click" },
  { "lang": "en", "forbidden": ["Javascript"], "use": "JavaScript", "case": true },
  { "lang": "zh", "forbidden": ["登陆"], "use": "登录", "allow": ["登陆舰"], "severity": "error" }
]
```

| Field | Meaning |
| --- | --- |
| `lang` | The language code of the rule. `en` matches blocks whose language is `en`, `en-US` or another `en-*` tag. Blocks with no language are not checked. |
| `forbidden` | A phrase, or a list of phrases: every form the rule forbids. There is no stemming, so a rule lists each form it means. |
| `use` | The phrase to use instead, named in the finding. |
| `case` | `true` matches exactly; the default ignores case. Use `true` for names such as `iOS` or `JavaScript`. |
| `allow` | A phrase or a list of longer phrases that contain the forbidden term and are right; the term is not reported inside one. A phrase that is only the forbidden term is an error, because it would turn that form off. |
| `severity` | `"warning"` (the default) or `"error"`. The default does not fail a build that passed, unless `failOn` is `warning`. |

- **Matching.** Text and terms are NFKC-normalised, so fullwidth and halfwidth forms are one word. Soft hyphens and
  zero-width characters (U+200B to U+200D, U+FEFF) are dropped first. A term written in
  Han characters matches inside a run of characters (Chinese has no spaces between words), which is why `allow`
  exists. Any other term matches only as a whole word; Han neighbours do not count as part of a Latin word.
  `allow` phrases follow the same rule: `to click` does not cover `auto click`, and each form to be allowed, such as a
  plural, has to be listed. A Han edge has no such limit, so an allowed `可点击` also covers the text `许可点击`.
  White space between two Han characters is ignored. Japanese, Korean and Thai are not supported: a term followed by
  a particle or written without spaces is usually missed.
- **What is left out.** Code blocks and the code-like inline elements `codeph`, `filepath`, `cmdname`, `varname`,
  `apiname`, `option`, `parmname`, `userinput` and `systemoutput` are not checked, so a file name, command name or option name is not taken for prose.
  `uicontrol` is checked, so a forbidden term that is also a real UI label is reported where the label is quoted. `allow`
  can exempt a longer phrase that holds it, not the label on its own; if the label cannot change, drop the rule. A replacement that holds a forbidden form (`log in` for `log`) is not reported, and
  overlapping forms count once. URLs in running text are skipped too, including link text without a scheme, such as
  `github.com/dita-ot/ext-plugins`.
- **Repeats and baselines.** A rule that matches several times in one block is one finding, with the count in the
  message only when it is above one. A finding has the category `terminology` and the message `Use "click" instead of
  "click on"`, with no path or line, so the baseline keeps it known when it moves and counts it per line: the same message from two
  blocks on one line is one finding.
- **Map titles.** Map titles (`topicmeta`) are not in the feed and are not checked in this version; the report's
  "not checked" line says `terms in map titles`.
- **No list is built in.** The check ships no default terms: each project brings its own list, because a house style
  that forbids `plug-in` or `via` is a choice, not a rule every project shares.

When `terms` is set, `dita-check` reads the project a second time for the feed. The term file is read before the
check, like the baseline, and is read strictly: a file that is not JSON, a value of
the wrong type, an unknown key or a malformed rule makes the run exit with 2 and names the file and the rule. All
the tools that read `dita-check.json` accept the `terms` key, so the same config works in CI and in `dita-fix`,
`dita-text`, `dita-search` and `dita-mcp`.

## The baseline

A project that already has issues can still use the check from today: record what is there, and fail only on what
is new.

```
dita-check docs/guide.ditamap --baseline dita-check-baseline.json --update-baseline   # once, and commit the file
dita-check docs/guide.ditamap --baseline dita-check-baseline.json                     # in CI, from then on
```

or put `"baseline": "dita-check-baseline.json"` in the config file (relative to it; `--baseline` overrides it).
With a baseline the report lists only the new findings, and says what it left out:

```
docs/new.dita:7: error: Referenced topic not found: gone.dita [missing-reference]
1 new issue: 1 error
note: 41 known issues are in the baseline
```

- **What makes a finding "known":** the same file, the same category and the same message. The line does not count,
  so an old finding that moves because someone edited above it stays old, and neither does the severity. A finding
  that occurs several times in a file is counted: if it occurs more often than the baseline says, the occurrences on
  the later lines are the new ones. An old finding in a file that was renamed is new; run `--update-baseline`
  after a rename.
- **The file:** one entry per line, sorted, with no line numbers, so refreshing it after an unrelated edit changes
  nothing and a real change shows in a review. It is JSON; commit it.
- **Counts in messages:** a terminology message ends in `(N times)` when a rule matches more than once in a block, and
  the message is part of what the baseline knows a finding by. A change of the count, a partial fix included, therefore
  reports the finding as new, so that what is left is looked at again.
- **Clean-up:** when issues are fixed, the baseline still lists them and the report says so (`note: 3 known issues in
  the baseline no longer occur`). `--update-baseline` rewrites the file from the current run, including findings of
  every severity, and exits 0. Do that in the same commit as the fixes.
- **A baseline that is missing is an error** (exit 2), not an empty baseline, so a mistyped path cannot make every old
  issue look new, or a deleted file hide that the baseline is gone.

## Exit code

| Code | Meaning |
| --- | --- |
| 0 | Nothing at or above the failing severity. |
| 1 | The project has issues at or above it. |
| 2 | The tool could not do its job: no such map, a folder given as the map or a file as `--root`, a file given as the map that is not a DITA map, a DITAVAL that is not one, is not well-formed or is outside the root, a config file or a baseline that cannot be read or is wrong, maps in different repositories, no map at all, a wrong option. The reason is on stderr; stdout stays empty. |

`--fail-on error` (the default) fails on errors only; `--fail-on warning` fails on warnings too. Findings of
severity `info` never fail a build.

## Output formats

`--format` chooses how the report is written. `--json` is another name for `--format json`.

| Format | What it is for |
| --- | --- |
| `text` (default) | One line per finding, `file:line: severity: message [category]`, then a count. Editors and most CI systems can link such lines. |
| `json` | The data, as [described below](#--json). |
| `github` | GitHub annotations: one `::error`, `::warning` or `::notice` command per finding, ten of each severity, then the count. GitHub shows no more than ten annotations of a severity in one step, so the findings beyond that follow as text lines, after a note that says why. |
| `gitlab` | GitLab's Code Quality report, a JSON array. |

The text report also says how many findings are references to a file that is not there (categories
`missing-reference`, `missing-resource` and `incorrect-case-reference`), which
[`dita-fix links`](../dita-fix#readme) may be able to repair, and the command that shows what it would change. It
counts by category and reads nothing from `dita-fix`: whether a name can be repaired depends on the files, and
`dita-fix` looks at them again. The other formats do not carry the note.

`--output <file>` writes the report of `json` or `gitlab` to a file and prints the text report to stdout, so a job can
keep the file as an artifact while its log stays readable. The file is written whether or not the build passes: an
empty report is what clears issues that were fixed. The baseline applies to every format.

`github` and `gitlab` give paths relative to the folder the CI system calls the project (`GITHUB_WORKSPACE`,
`CI_PROJECT_DIR`, or the current folder when they are not set), which is not always the root: a root can be a folder of
the repository.

## In CI

These examples use the version of the first release; pin the version you have tested, so that a new release cannot
change a build.

### GitHub

The action runs the command with `--format github`, so findings show as annotations on the pull request, and the step
fails with the exit code of the command. It needs Node 20 or later on the runner, which the GitHub-hosted runners have.

```yaml
name: DITA
on: pull_request
jobs:
  dita-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: aREversez/dita-tools/packages/dita-check@dita-check-0.16.0
        with:
          version: 0.16.0
          maps: |
            docs/guide.ditamap
            docs/admin.ditamap
          baseline: dita-check-baseline.json
```

The action is used by a tag of this repository, `dita-check-<version>`, which is also the tag that publishes that
version to npm. Inputs: `maps` (one per line; leave it out to take them from the config file), `config`, `root`, `ditaval`, `baseline`,
`fail-on`, `working-directory` and `version`. They are passed to the command as arguments, never as script text.
Without the action, `npx dita-check@0.20.0 docs/guide.ditamap --format github` does the same.

### GitLab

```yaml
dita-check:
  image: node:22
  script:
    - npx dita-check@0.20.0 docs/guide.ditamap --format gitlab --output gl-code-quality-report.json
  artifacts:
    when: always
    reports:
      codequality: gl-code-quality-report.json
```

`when: always` uploads the report even when the job fails, which is when it matters. Where GitLab shows a Code Quality
report depends on its version and tier; see GitLab's documentation of Code Quality. A finding keeps its fingerprint
when it only moves to another line, so GitLab does not report it as fixed and new.

### Anywhere else

Run `dita-check <map>` and let a non-zero exit code fail the job: 1 means the project has issues, 2 means the tool
could not do its job. The text report is plain lines, and `--format json` is there for a script that wants the data.

## Upgrading

What `dita-check` reports comes from `@dita-viewer/core`, and a release pins one exact version of it, so what is
found changes only when `dita-check` is released. [CHANGELOG.md](CHANGELOG.md) lists such a change under "Output",
and only in a minor release, never in a patch release. Read that entry before you upgrade. If it says that a check
now reports more (or less), run `--update-baseline` once after the upgrade and review the change to the baseline
file in the same commit as the upgrade, so that the new findings are decided on and not silently absorbed.

## File names

A reference must spell a file name as it is on disk, on every system. Windows and macOS would open `Intro.dita`
for `intro.dita`; `dita-check` reports it there as Linux does, as a missing file and as wrong capitalization, so
that a check or a baseline run on your computer agrees with the one in CI.

## The read root

A map can name a topic with `../../elsewhere/topic.dita`. So that the check never reads, or reports on, files that
are not part of the project, it reads only inside a **root**: the repository the map is in (the nearest folder
above it that holds a `.git`), or the map's own folder when there is none. `--root <dir>` names it instead; the map
and the DITAVAL must be inside it. A symbolic link inside the root that points outside it is refused too.

A file outside the root is treated as missing, so the reference to it is reported as an error at the place that
names it, and the text report adds a note naming the files that were refused. `--json` lists them in `refused`.
If a project legitimately refers outside its repository, widen the root.

Outside a repository the root is only the folder of the first map, which is often narrower than the project (`maps/`
beside `topics/`): the topics are then refused and reported as missing. When that happens, and nothing named the
root, the text report says so; pass `--root` with the folder of the whole project.

Paths in every report are relative to the root and use `/`, on every operating system.

## `--json`

```json
{
  "maps": ["docs/guide.ditamap"],
  "summary": { "total": 1, "severity": { "error": 1, "warning": 0, "info": 0 }, "category": { "missing-reference": 1 } },
  "findings": [
    { "file": "docs/install.dita", "line": 15, "severity": "error", "category": "missing-reference", "message": "Referenced topic not found: troubleshooting.dita" }
  ],
  "refused": []
}
```

A finding about a topic, map or bookmap with a title also carries `topicTitle`, without markup: the title as the
publication of the run shows it, with keys filled in, content references resolved and that run's DITAVAL applied (for a
bookmap, the main book title). When several maps of one run reach the file, the first one given names it. A file the
run has no title for, such as a topic no map reaches, gets the title written in the file. The field is absent when there
is none, and is no part of what the baseline matches.

`summary` counts `findings`: `total`, `severity` (all three, also when zero) and `category` (only those found, sorted by name). A gate can read its verdict there.

`maps` are the maps that were checked, relative to the root. With a baseline, `findings` holds only the new ones, and a `baseline` key with `known` and `stale` counts comes after `maps`. `scope` says how far the run looked: `files` (DITA files read), `filtered` (by a DITAVAL), `orphans` and
`orphansSkipped` (folders that search could not read), `terms` (the terminology check was on) and `termsSkipped`
(blocks with no `xml:lang`, which no rule was matched against). `line` starts at 1. Findings are sorted by file, line and category, comparing character codes, so the order does not depend on the
language of the machine.

## Library: `dita-check/terminology`

The matcher of the terminology check, for a tool that already holds the text. It is the only part of the package that can
be imported, and it reads no file.

```js
const { parseTerms, matchTerms } = require('dita-check/terminology');

const rules = parseTerms('[{ "lang": "en", "forbidden": "click on", "use": "click" }]', 'terms.json');
const findings = matchTerms([{ file: 'a.dita', line: 3, lang: 'en-US', text: 'Click on Save.' }], rules);
// [{ file: 'a.dita', line: 3, severity: 'warning', category: 'terminology', message: 'Use "click" instead of "click on"' }]
```

The second argument of `parseTerms` only names the source in error messages; a wrong file throws `TermsError`. A record is
a block of the [`dita-text`](../dita-text) feed, of which the matcher reads `file`, `line`, `lang` and `text`.

## Troubleshooting

| You see | Why | What to do |
| --- | --- | --- |
| `no repository was found above the map` | Nothing named a root and there is no `.git`, so only the folder of the map is read and references out of it are reported as missing. | Pass `--root` with the folder of the whole project. |
| `is outside the root` | A map, DITAVAL or path is not below the root. | Widen `--root` (or `root` in `dita-check.json`), or name a path inside it. |
| `not a DITAVAL file` | The file given as a DITAVAL has another root element. | Give the `.ditaval` file, whose root element is `<val>`. |
| `--ditaval applies to one map` | Several maps were named. | Give each map its own `ditaval` in `dita-check.json`. |
| `does not match any key definition` | No map that was read defines the key for this use. | Start from the root map that defines the key, and check that no DITAVAL leaves the definition out. |
| `orphan-scan-incomplete` | A folder could not be read, so its topics were not checked for being unreferenced. | Give yourself read access to the folder, or list it in `orphans.ignore`. |
| `is not valid UTF-8` | A map or topic is in another encoding, GBK or UTF-16 for one. | Save the file as UTF-8 and change the `encoding` in its XML declaration to match. |
| `closes a cycle` | A `conref` or `conkeyref` leads back to content that already includes it, so neither reference gets content. | Point one of the references at content that does not refer back. |

## Not in this version

There is no format for CI systems other than GitHub and GitLab; the text and JSON reports are for those.
