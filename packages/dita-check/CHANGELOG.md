# Changelog

All notable changes to `dita-check`.

Output: what `dita-check` reports comes from the completeness checks of `@dita-viewer/core`, at the exact version
this package depends on. So what is reported changes only when `dita-check` is released: a new core, a check that is
added or removed, a message that is reworded. Such a change is made in a minor release and listed here under "Output",
never in a patch release. A project that keeps a baseline should read that entry before it upgrades, and run
`--update-baseline` once it has.

Until 1.0.0 a minor release may also change the command line or the config file; the entry says so under "Changed".

## 0.21.0 - 2027-01-02

### Output

- The check run is core's `runCheckSet` (`@dita-viewer/core` 1.13.0), the same run the editor uses: grouping by
  DITAVAL, the crawl, the checks and the de-duplication happen in core, and a finding keeps the title of the run
  that first reported it. The findings and their messages are the same as before. With
  `reportProfilingPreferences` on, the report's "looked for" line now says `profiling preferences`.

### Changed

- `dita-check.json` accepts an optional `profiling` key: `attributes` maps each profiling attribute to the values
  it may carry (an empty list defines the attribute without restricting its values), and `singleValue` lists
  attributes that may carry only one value at a time. `reportProfilingPreferences` (off by default) compares
  against them. Read strictly like the rest of the file; `dita-fix`, `dita-text`, `dita-search` and `dita-mcp`
  accept the key too. See the README and the manual's "Profiling preferences" section.
- `dita-project` 0.8.0 and `dita-text` 0.11.0. `dita-project` delegates the shared check layer to core (see its
  changelog); the `rule-parity` fixture now ships with core and is resolved through the pin, not copied into this
  package.

## 0.20.0 - 2027-01-01

### Output

- `@dita-viewer/core` 1.12.0 reports a `keyref` whose element is not in the key's topic as `invalid-id-reference`,
  also when the key's `href` names no topic id; a reference from inside a `conrefend` range back into the range is a
  `conref-cycle` from every member of the range, not only the first; and a glossary entry's findings carry its
  `glossterm` as `topicTitle`. A baseline from an earlier version can gain these findings; review them and run
  `--update-baseline` once.

### Changed

- `dita-project` 0.7.1 and `dita-text` 0.10.0.

## 0.19.0 - 2026-12-31

### Output

- `@dita-viewer/core` 1.11.0 reports the `conkeyref` element address, `@longdescref` targets, content
  reference loops and non-UTF-8 files itself; the findings and their categories and messages are unchanged. With
  `checkNonDita` off, a `conkeyref` address is no longer reported, as a direct `conref` address is not. A UTF-16 file
  with a byte order mark is still decoded by `dita-check` so that it can be checked, and named as `non-utf8-file`.

### Changed

- `dita-project` 0.7.0 and `dita-text` 0.9.3. `checkCrawl` passes the crawl and host to core; the local conkeyref and
  longdescref rules and the `longdescTexts` map are removed.

## 0.18.0 - 2026-12-31

### Output

- A link to a topic that only a DITAVAL-excluded `reltable` row names is still an `unreferenced-link` warning, and its
  message says no map references it instead of that the profiling filters removed it. A baseline that records either
  wording still covers it, so no baseline needs regenerating.

### Changed

- `@dita-viewer/core` 1.10.0, `dita-project` 0.6.1 and `dita-text` 0.9.2. Content reference loops and the other checks
  report the same findings, apart from the message above.

## 0.17.0 - 2026-12-31

### Output

- A link to a topic that the run's DITAVAL removed from the maps is still an `unreferenced-link` warning, and its
  message now says the profiling filters removed it instead of that no map references it. A baseline that records the
  earlier wording still covers it, so no baseline needs regenerating.

### Changed

- `@dita-viewer/core` 1.9.0, `dita-project` 0.6.0 and `dita-text` 0.9.1: content reference loops are reported by
  core's rule (through the host callbacks `dita-project` supplies), with the same `conref-cycle` findings, and the
  filter for the two false findings of core 1.8.0 is gone.

## 0.16.0 - 2026-12-29

### Added

- `dita-check/terminology`, a library entry with `matchTerms` and `parseTerms`, so that a tool can check text it holds
  in memory. It reads no file and imports nothing of Node at run time.
- The `--json` report has a `summary`: `total`, the counts by `severity`, and the counts by `category`. With a
  baseline they count the new findings, as `findings` does.

## 0.15.0 - 2026-12-28

### Output

- A content reference loop is now judged per publication when several maps are checked in one run: if two maps define
  a key differently for a shared topic and only one definition closes a loop, the loop is reported for that
  publication whichever map is listed first. Before, that loop could go unreported when the other map was listed
  first.

### Changed

- `dita-project` 0.5.0 and `dita-text` 0.9.0.

## 0.14.0 - 2026-12-27

### Output

- A content reference loop — two elements that `conref` or `conkeyref` each other, the case `dita-text` warns as
  `(cycle)` — is now a `conref-cycle` error at each reference that closes it, and the `looked for:` line names
  content reference cycles. Before, `dita-check` reported nothing for a loop, so a project whose only fault was one
  passed. A loop inside content a DITAVAL excludes is left out.
- The terms check now reads glossary terms and definitions, parameter-list terms and descriptions, and the parts of
  hazard statements, which `dita-text` now reports as blocks.
- A UTF-16 file with a byte order mark is read and checked. It is named as not UTF-8 (a warning) and no longer also reported as broken XML, which failed the run.
- A file in a folder that may not be opened is reported as unreadable only, no longer also as missing; that holds
  too when the root is reached through a symbolic link (macOS: `/var`).
- A `conkeyref` with a `conrefend` is no longer reported as an `invalid-conref-form` error: DITA 1.3 lets either attribute name the first element of the range.
- A link to a key whose definition has an `href` (a web page or a mail address) is no longer reported as `link-key-without-target`.

### Changed

- The check rules now come from `dita-project`, shared with `dita-mcp`.

## 0.13.0 - 2026-12-25

### Added

- A finding in the `--json` report carries `topicTitle`, the title of its file, when the file has one: as the
  publication of the run shows it (keys filled in, content references resolved, DITAVAL applied), else as written in
  the file. The baseline, the exit code and the other formats do not change.

### Output

- A file that is there and cannot be read is an error, `File could not be read` (category `validation`), as it
  already was for a root map. Before, a referenced topic that could not be opened gave no finding, and the run passed
  without having checked it.
- With `orphans`, there is no search for unreferenced topics when a file could not be read: what it links to is not
  known, so those topics would be reported as unreferenced. The report says so.

### Changed

- `@dita-viewer/core` 1.8.0, `dita-project` 0.3.0 and `dita-text` 0.7.1.

## 0.12.0 - 2026-12-24

### Added

- The JSON report has `scope`, which says how far the run looked: `files`, `filtered`, `orphans`, `orphansSkipped`,
  `terms` and `termsSkipped`.

### Output

- An `allow` entry of a term rule now matches on word edges in Latin text, as a forbidden form does: "to click" no
  longer silences "auto click". Han text is unchanged.
- A forbidden term split by a zero-width character (U+200B, U+200C, U+200D, U+FEFF) is now found.
- `processing-role="resource-only"` on a reference to a map now applies to the whole referenced map (core 1.7.0), so
  links into its topics are reported as `resource-only-target`, and unused elements in them as unreferenced.

### Changed

- `@dita-viewer/core` 1.7.0, `dita-project` 0.2.1 and `dita-text` 0.7.0.

## 0.11.0 - 2026-12-24

### Changed

- A term rule whose `allow` holds one of its own `forbidden` forms is now an error that exits with 2. It loaded before,
  and that form was never reported.

## 0.10.0 - 2026-12-24

### Added

- `"terms"` in `dita-check.json`: a path, or a list of paths, to JSON term files; off when absent, and nothing changes
  in the report without it. Each rule names a language, the forbidden form or forms, the replacement, and optionally
  `case` (exact match), `allow` (longer phrases that are right), and `severity` (`warning` by default, `error` per
  rule). Findings have the category `terminology` and the message `Use "click" instead of "click on"`, with no path
  or line, so the baseline, all four report formats and `--fail-on` work on them as on other findings.
- The check reads the project through `dita-text`, so keys are filled in, reused content is reported once where it is
  written, a DITAVAL is applied, and code blocks and the code-like inline elements `codeph`, `filepath`, `cmdname`,
  `varname`, `apiname`, `option`,
  `parmname`, `userinput` and `systemoutput` are left out. URLs in prose are skipped; `uicontrol` is checked. Text and terms are
  NFKC-normalised; Han terms match as substrings with `allow`, and other terms as whole words. Typographic apostrophes and soft hyphens do not hide a term, and the report counts blocks with no
  `xml:lang`. A replacement that holds a forbidden form is not reported, a form that matches its own replacement is
  an error, and overlapping forms count once. Repeated matches of a
  rule in one block are one finding with the count in the message only when above one. Map titles are not checked and
  the report's not-checked line says so. No default term list is shipped.
- All five readers of `dita-check.json` accept `terms` and check its shape, so the same config works in CI and in
  `dita-fix`, `dita-text`, `dita-search` and `dita-mcp` (release those readers first or with this package).
- Depends on `dita-text` 0.6.0; the project is read a second time for the feed only when `terms` is set.

## 0.9.0 - 2026-12-23

### Output

- A map or topic that is not valid UTF-8 (a GBK or UTF-16 file) is now a `non-utf8-file` warning. Before, a GBK file
  with an XML declaration passed without a word, although `dita-text` leaves its text out. A run with `--fail-on
  warning` can newly fail; run `dita-check --update-baseline` once if the project keeps a baseline and the file stays.
- The `looked for:` line of the report names "files that are not UTF-8".

## 0.8.0 - 2026-12-22

### Output

- A `conkeyref` that names a key and an element id the key target does not hold (`conkeyref="lib/step"` or
  `conkeyref="lib/topic/step"`) is now reported as an `invalid-id-reference` error at the line of the reference. Before,
  only the file the key names was checked, so a path that was not there passed `dita-check` and was reported only by
  `dita-text` as filled in nothing.
- A `@longdescref` or `<longdescref href>` that names a file which is not there is now a `missing-resource` error, as
  `dita-fix links` already counted it as a broken reference. One that points into the topic itself is not reported.
- `duplicate-id` and `duplicate-key` are now judged per publication: when several root maps are checked in one run, a
  topic id or key that two maps define separately (an English and a Chinese map, say) is reported only when one root
  map reaches both. Before, any two maps of one run were treated as one publication and reported them.

For a project that keeps a baseline: these change what is reported, so run `dita-check --update-baseline` once after
upgrading.

### Fixed

- A `dita-check.json` or a baseline file that starts with a byte order mark (PowerShell 5's `Out-File -Encoding utf8`
  and older editors write one) was refused with "Unexpected token" and a character that cannot be seen. The mark is now
  ignored, in the config of every tool.

### Changed

- `@dita-viewer/core` 1.6.0. What is reported is the same.

## 0.7.1 - 2026-12-21

### Fixed

- A missing file under a root that is reached through a symbolic link (macOS: `/tmp`, `/var`) is a missing file, as it
  is anywhere else, and not one "outside the read root". A broken reference there was read as one that left the
  root. What is reported is otherwise the same: no check, message or exit code changes.

### Changed

- `dita-project` 0.1.1, which the change above comes from.

## 0.7.0 - 2026-12-19

### Output

- A map named on the command line that `dita-check.json` lists with a `ditaval` keeps that DITAVAL, as it does in
  `dita-fix`, `dita-text` and `dita-mcp`. `dita-check admin.ditamap` used to check the map unfiltered while the run of
  the config (no map named) checked it with its DITAVAL, so it reported what the DITAVAL leaves out, which CI did not,
  and a baseline made by the run of the config did not fit it. It now reports what the run of the config reports for
  that map, and the summary says "filtered by DITAVAL". `--ditaval` on the command line still wins. A baseline made by
  a run that named such a map should be made again with `--update-baseline`: it may hold findings in content the
  DITAVAL leaves out. There is no way to ask for the map unfiltered while the config lists a DITAVAL for it.
- With `orphans`, a folder under the root that cannot be read (a permission error, say) no longer fails the run. It
  stopped with exit code 2 and the raw error, and none of the other checks was reported. The folder is now a warning
  of its own, on line 1, in the new category `orphan-scan-incomplete`: "Folder could not be read (EACCES): the .dita
  files in it were not checked for being unreferenced". The other folders are still searched, and the summary says
  the search was partial ("topics no map reaches (partly: 1 folder could not be read)"). The warning follows
  `--fail-on` and can be held by a baseline; a folder under an ignored path is not reported. A root that cannot be
  read is still a failure (exit code 2).

## 0.6.0 - 2026-12-18

### Added

- The text report says how many findings are references to a file that is not there, which `dita-fix links` may be
  able to repair, and prints the command that shows what it would change (with the maps, root, config and DITAVAL of
  the run). It counts by category (`missing-reference`, `missing-resource`, `incorrect-case-reference`) and reads
  nothing from `dita-fix`. The findings, `--json`, `--format github` and `--format gitlab` are as they were.
- When the root is only the folder of the map (no `--root`, no `root` in `dita-check.json`, no repository above the
  map) and files were refused, the report says so and says to pass `--root`. `--json` and the findings are as they
  were.

### Changed

- Project loading (the root, the read boundary, DITAVAL, paths and file-name case) comes from the new package
  `dita-project`, which `dita-check` shares with the other tools, in place of a copy kept in step by hand. What it does
  and what it reports are as they were.

## 0.5.0 - 2026-12-15

### Changed

- `@dita-viewer/core` 1.5.0. What `dita-check` reports is as it was: the changes of that release are to how a topic is
  rendered and how reused content is resolved, which the checks do not use, and a project with a start tag or a
  DOCTYPE that spans lines is reported at the same lines.

### Output

- `@dita-viewer/core` 1.4.0. A finding in a start tag that spans lines is reported at the line the tag begins on
  (the `<`), not at the line of its closing `>`. Only the line changes: a baseline holds no line numbers and is not
  affected, and the counts and exit codes are as they were.

## 0.4.0 - 2026-12-14

### Changed

- The text report, and the text that follows the GitHub annotations, ends with three lines that say what was
  checked: how many DITA files were read, what was looked for and what was not, so that "no issues" is not read
  as "nothing is wrong". Findings, counts, exit codes and the JSON and GitLab reports are as they were.
- `checks.includeRemote` is no longer a setting. It never did anything: web links were not tested with it on. A
  `dita-check.json` that sets it to `true` now exits with 2 and says to remove the line; `false` is still
  accepted.

## 0.3.0 - 2026-12-13

### Fixed

- On Windows and macOS, a reference whose capitalization differs from the file on disk opened the file, so the run
  reported less than on Linux. File names below the root are now compared exactly on every system, and a map or
  DITAVAL named in another case is refused.

### Output

- Windows and macOS only: a wrong-case reference is now also reported as missing (`missing-reference` or
  `missing-resource`), what only the wrongly named file would have supplied (its keys, its references) is no longer
  seen, and with `"orphans"` the file is reported as `unreferenced-file`. Linux reports what it did. A baseline
  written on Windows or macOS should be updated once.

## 0.2.0 - 2026-12-13

### Added

- `"orphans"` in `dita-check.json`: reports the `.dita` files under the root that no map reaches, as `unreferenced-file`
  warnings, with an `ignore` list for files and folders that are meant to stay unlisted. Off unless the file asks.

### Fixed

- In the GitHub and GitLab reports, a root inside a folder whose name starts with two dots (`..docs`) was taken for a
  root outside the workspace, so its findings got paths relative to the root and the annotations missed their files.

### Output

- A new category, `unreferenced-file`, appears only when `"orphans"` is set; nothing else that is reported changes.
- `@dita-viewer/core` 1.3.0. New findings: an `<xref>` or `<link>` to a topic id the target file lacks, or whose href is
  only a fragment that does not resolve, is `invalid-ref-topic-id` or `invalid-id-reference`; so is an element path into
  a topic that writes no element ids. Findings that go away: `format-mismatch` on `<ditavalref>`, `<schemeref>`,
  `<learningObjectMapRef>` and `<learningGroupMapRef>`, the missing-title warning on a `<glossentry>` with a
  `<glossterm>`, and the root warning on a ditabase `<dita>` file. A project with a baseline should run
  `--update-baseline` once after upgrading.

## 0.1.0 - 2026-12-12

### Added

- `dita-check <map>...`: checks DITA maps and every map and topic they reach with the completeness checks of
  `@dita-viewer/core` 1.2.0 (broken references, undefined keys, missing images, links to topics no map reaches and so
  on), plus duplicate topic ids and duplicate keys. Exit code 0 when nothing is at or above the failing severity, 1
  when something is, 2 when the tool could not do its job. `--fail-on error|warning` sets the severity.
- The read root: the analysis reads only inside the repository the maps are in, or `--root`. A reference that leaves it
  is reported as an error at the place that names it, and the files that were refused are listed.
- Several maps in one run, crawled together except under different DITAVAL files, and `--ditaval`.
- `dita-check.json`: `root`, `failOn`, `baseline`, `maps` (each with a DITAVAL of its own if it needs one) and
  `checks`, which switch the checks of core on or off. It is read strictly.
- Baselines: `--baseline <file>` fails only on findings that are not in it, and `--update-baseline` writes it.
- `--format text|json|github|gitlab` and `--output <file>`: GitHub annotations (ten per severity, the rest as text)
  and GitLab Code Quality reports.
- A GitHub Action, `packages/dita-check/action.yml` in the repository.

### Output

- The first release: everything above is new.
