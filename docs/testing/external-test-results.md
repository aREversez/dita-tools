# External real-project acceptance — test results

Dated record of the runs described in [external-acceptance-plan.md](../plans/external-acceptance-plan.md). Phase 1
facts are in [external-projects.md](external-projects.md); the manifest is
[projects.json](../../tests/external/projects.json) ([how to read it](../../tests/external/README.md)).

## Round 1 — read-only tasks, batch 1 (2026-12-26)

Status: read-only tasks of plan section 7, in order — `dita-check`, `dita-text`, `dita-search`, `dita-mcp` — on the
three batch-1 projects. Write tasks (`dita-fix` links and rename on clones), seeded defects (misses and baselines;
run later, on 2026-12-27, see [Seeded defects](#seeded-defects-2026-12-27)) and `dita-corpus` pairs were not run in
this round. `docs` was run twice: on its read-only checkout, then on a built work copy where the build-time topics
exist (separate records, see below).

**Closed on 2026-12-27 by the evidence checks** for `project_diagnostics` and `topicTitle`, with the limits in
[Evidence checks](#evidence-checks-2026-12-27) below; no sign-off is required. The per-case Status column and the raw
records still show `NEEDS REVIEW` and empty `reviewedBy` / `reviewedAt`, the status written on 2026-12-26 under the
sign-off process that was retired on 2026-12-27 (plan section 6). Seeded defects were run on 2026-12-27 and
`dita-check` missed every planted `conref` loop (since fixed; see `CHECK-CONREF-LOOP-1`). Write tasks were run later,
in [Round 2](#round-2--write-tasks-batch-1-2026-12-27); `dita-corpus` pairs are not covered.

### Pinned sides

| Side | Value |
| --- | --- |
| dita-tools | workspace build at `165fcedf989679abe48c697abb09d21910524191` |
| Packages | `dita-check` 0.13.0, `dita-text` 0.7.1, `dita-search` 0.4.1, `dita-mcp` 0.11.0 |
| `@dita-viewer/core` | 1.8.0 (resolved from the workspace `node_modules`) |
| Environment | Node v26.10.0, win32 |
| `dita-techcomm` | `e4dca2a40ba6e91744c9330f060cfd4640ca0e0e`; work copy `work/dita-techcomm/2026-12-26` with submodule `specification/baseSpec` at `1d6a5bc4bb526fc579f96f8dd20e7dc4382591c3` |
| `docs` | `d3d6f54ab4b7c1755a6d67bbaf1692826d59fc0d`; read-only checkout `projects/docs`, built work copy `work/docs/2026-12-26` |
| `userguide` | `fbb948f56348e4ba23fc3b20e9641684984c4751` (read-only checkout) |

### Method

- Records live outside the repository under `<suite>/results/<id>/<run-id>/`: one `<task>-<case>.json` per task and
  case (plan section 6), raw stdout/stderr beside it, `inventory.json` from phase 1 (in `2026-12-26`) and `notes.md`
  with the review notes. The run ids are `2026-12-26` for the pinned checkouts and `2026-12-26-built` for the built
  `docs` work copy. In records the tool path is written `{tools}`; `--out` arguments and the `root` values in raw
  MCP answers keep the absolute paths the tools printed, and `cwd` and `artifacts` are relative to the suite root.
- Every CLI command ran with `--root .` from the project root (or the work copy); every `--out` was an absolute path
  under `results/`.
- `dita-mcp` ran as `dita-mcp --root . --map <map>` over stdio without `--allow-write`; the tool arguments are in the
  record's `call` field. For the round-1 tables, only `project_diagnostics`, `map_outline` and `key_lookup` were
  called; `refs_of` and `where_used` were added for the `topicTitle` comparison.
- After each project, `git status --porcelain --ignored` printed nothing in the `dita-techcomm` work copy and in both
  read-only checkouts; the built `docs` work copy has no tracked changes (its generated topics and `out/` are
  ignored).
- File counts from `project_diagnostics` and `dita-check` exclude hidden files and folders (verified: `docs`
  443 − 21 = 422, `userguide` 7433 − 175 = 7258, `dita-techcomm` 1495 − 36 = 1459).

### Expected results (written before the runs)

Each case had an expected outcome in its result record (`expected` field) before the output was read. In summary:

- `dita-techcomm`: the main bookmap resolves through the `baseSpec` submodule with no refusal; findings are the
  specification source's own (keys, conrefs, ids, links); the DITAVAL removes excluded product/platform content.
  `text-main` is a block feed with resolved keys and pulled conkeyref content; `query-strict-task` finds "Strict
  task" in `specification/archSpec/technicalContent/dita-task-topic.dita`; `chunks-main` has a format record and
  chunks with file, line and breadcrumb; MCP returns the outline, key `reuse-note` and a diagnostics summary.
- `docs` (pre-build and built): `userguide.ditamap` and `userguide-book.ditamap` resolve; findings reflect the source
  and its branch filtering; `html.ditaval` removes `deliveryTarget=pdf` content. `text-userguide-book` has blocks
  with keys, key `release` resolving to 4.4, and conref/conkeyref text filled; the two queries find "Building output
  using Ant" and "Configuring proxies" with breadcrumbs; chunks have file, line and breadcrumb; MCP returns the
  outline, key `release` and diagnostics.
- `userguide`: `DITA/UserManual.ditamap` resolves across thousands of topics with keys, keyrefs and conkeyrefs;
  `editor-sa.ditaval` keeps only `product=editor` content and collapses the `product` key to "Oxygen XML Editor";
  the three queries find the expected titles/phrases and breadcrumbs; the feed has blocks, key records and filled
  keyrefs/conkeyrefs; chunks have file, line and breadcrumb; MCP returns the outline, key `product` (with and
  without the DITAVAL) and diagnostics.

### Results

#### `dita-techcomm`

Root `.`, map `specification/dita-2.0-technical-content-specification.ditamap`, DITAVAL
`specification/resources/DITA2.0-tc-spec.ditaval`.

| Task / case | Command (after `node {tools}/packages/<package>/dist/cli.js`) | Exit | Status | Observed |
| --- | --- | ---: | --- | --- |
| `check-main` | `dita-check <map> --root . --json` | 1 | NEEDS REVIEW | 90 findings in 389 files (331 topics + 58 maps), refused `[]`: 8 `duplicate-id`, 22 `undefined-key`, 4 `duplicate-key`, 39 `resource-only-target`, 17 `unreferenced-link` |
| `check-main-ditaval` | `dita-check <map> --root . --ditaval <ditaval> --json` | 1 | NEEDS REVIEW | 51 findings, `filtered: true`: 8 `duplicate-id`, 22 `undefined-key`, 4 `duplicate-key`, 17 `unreferenced-link`; the 39 `resource-only-target` warnings disappear because `platform="lwdita"` content is excluded |
| `text-main` | `dita-text --map <map> --root . --out {suite}/results/dita-techcomm/2026-12-26/text-main.jsonl` | 0 | NEEDS REVIEW | 5578 blocks from 331 topics; 1 record with keys (`oasis-cover.dita:64`, `stage-date`, `stage`); 22 keyrefs filled in nothing (`undefinedKey`) |
| `text-main-ditaval` | `dita-text --map <map> --root . --ditaval <ditaval> --out .../text-main-ditaval.jsonl` | 0 | NEEDS REVIEW | 5424 blocks from 331 topics (154 fewer); 22 keyrefs filled in nothing (`undefinedKey`) |
| `query-strict-task` | `dita-search query "strict task" --map <map> --root . --json` | 0 | NEEDS REVIEW | 17 hits; top hit title "Strict task" at `specification/archSpec/technicalContent/dita-task-topic.dita:4` with a breadcrumb through the bookmap |
| `chunks-main` | `dita-search chunks --map <map> --root . --out .../chunks-main.jsonl` | 0 | NEEDS REVIEW | 1220 chunks (270 topic, 941 section, 9 code) from 270 published topics + format record; 61 reachable topics are reuse-only and left out |
| `mcp-project_diagnostics` | `project_diagnostics {root: "."}` | 0 | NEEDS REVIEW | 198 maps discovered (main + baseSpec), 4 DITAVAL files, 402 reachable files (331 topics, 58 maps, 13 resources), 90 findings matching `check-main`, 1053 unreferenced |
| `mcp-map_outline` | `map_outline {root: ".", limit: 100}` | 0 | NEEDS REVIEW | 100 of 636 entries, `hasMore: true`; first entries are the maprefs at main map lines 34–35 |
| `mcp-key_lookup` | `key_lookup {key: "reuse-note", map: <map>, root: "."}` | 0 | NEEDS REVIEW | defined, 2 definitions to `reuse-note.dita` (matches `duplicate-key`), no text, 1 use (`glossUsage.dita:27` conkeyref), `undefinedUses: 0` |

#### `docs` (`dita-ot/docs`) — read-only checkout, pre-build (`results/docs/2026-12-26/`)

Root `.`. The checkout is **pre-build**: the maps reference topics generated at build time (see below).

| Task / case | Command | Exit | Status | Observed |
| --- | --- | ---: | --- | --- |
| `check-userguide` | `dita-check userguide.ditamap --root . --json` | 1 | NEEDS REVIEW | 409 findings in 277 files: 342 `missing-reference` (149 distinct target strings in 17 files, all build-generated), 59 `duplicate-id`, 6 `missing-navtitle`, 2 `filtered-reference` |
| `check-userguide-book` | `dita-check userguide-book.ditamap --root . --json` | 1 | NEEDS REVIEW | 409 findings in 276 files, same counts and categories |
| `check-userguide-book-html` | `dita-check userguide-book.ditamap --root . --ditaval resources/html.ditaval --json` | 1 | NEEDS REVIEW | 409 findings, `filtered: true`, same counts and categories |
| `text-userguide-book` | `dita-text --map userguide-book.ditamap --root . --out .../text-userguide-book.jsonl` | 0 | NEEDS REVIEW | 3968 blocks from 223 topics; 148 key records (e.g. `index.dita:5` title "DITA Open Toolkit 4.4", key `release`); 271 refs filled in nothing (263 `notFound`, 8 `undefinedKey`) |
| `text-userguide-book-html` | `dita-text --map userguide-book.ditamap --root . --ditaval resources/html.ditaval --out .../text-userguide-book-html.jsonl` | 0 | NEEDS REVIEW | 3966 blocks (2 fewer); 148 key records; 271 refs filled in nothing |
| `query-building-output-using-ant` | `dita-search query "Building output using Ant" --map userguide-book.ditamap --root . --json` | 0 | NEEDS REVIEW | 3 hits; title hits in `topics/building-with-ant.dita:5` and `topics/publishing-with-ant.dita:5` (both titled that in source); breadcrumb root resolves `release` to 4.4 |
| `query-configuring-proxies` | `dita-search query "Configuring proxies" --map userguide-book.ditamap --root . --json` | 0 | NEEDS REVIEW | 1 hit: title at `topics/configuring-proxies.dita:5`; breadcrumb `DITA Open Toolkit Release 4.4 > Error messages and troubleshooting > Troubleshooting > Configuring proxies` |
| `chunks-userguide-book` | `dita-search chunks --map userguide-book.ditamap --root . --out .../chunks-userguide-book.jsonl` | 0 | NEEDS REVIEW | 776 chunks (208 topic, 564 section, 2 code, 2 group) from 217 published files; 6 reachable files reuse-only; 13 files (glossary entries) have only section chunks |
| `mcp-project_diagnostics` | `project_diagnostics {root: "."}` | 0 | NEEDS REVIEW | 57 maps discovered, 6 DITAVAL files, 422 files (267 dita, 57 maps), 223 reachable topics, 409 findings matching `check-userguide-book`, 123 unreferenced |
| `mcp-map_outline` | `map_outline {root: ".", limit: 100}` | 0 | NEEDS REVIEW | 100 of 1331 entries; first entries frontmatter/toc/part at `userguide-book.ditamap` lines 14, 16, 19 |
| `mcp-key_lookup` | `key_lookup {key: "release", map: "userguide-book.ditamap", root: "."}` | 0 | NEEDS REVIEW | defined, 1 definition `resources/key-definitions.ditamap:12` text "4.4", 23 uses, `undefinedUses: 0` |

#### `docs` (`dita-ot/docs`) — built work copy (`results/docs/2026-12-26-built/`)

The work copy `work/docs/2026-12-26` is a clone of `projects/docs` at the same commit (`core.autocrlf=false`,
`core.longpaths=true`). It was built before the re-run:

- Built with the project's own Gradle build: Gradle 9.9.4 and DITA-OT 4.4.2 (`-PditaHome`, CI also uses 4.4.2 for
  `ditaHome` and a develop build for `ditaHomeSrc`). `gradle.bat -PditaHome=<dita-ot> autoGenerate` succeeded in
  36 s; `gradle.bat -PditaHome=<dita-ot> html` succeeded in 41 s (DITA-OT html5 transformation SUCCESS, 32.0 s,
  244 files in `out/`, 2 warnings for a `.md` link in `resources/source-files.ditamap:250`).
- Generated in the copy (all ignored by `.gitignore`): `topics/error-messages.xml`,
  `parameters/all-parameters.dita` + 25 `parameters-<transtype>.dita`, `extension-points/all-extension-points.dita`
  + 29 `extension-points-in-*.dita`, `samples/properties/template.properties`, `platform.ditaval`; plus Gradle's
  `.gradle/` and `build/` and the HTML output in `out/`.
- An earlier pass used a Saxon-HE 12.9 + DITA-OT 4.4.0 workaround while the downloads were unavailable; it gave
  identical findings, counts and stderr, and the records now describe the Gradle + 4.4.2 build.

| Task / case | Exit | Status | Observed |
| --- | ---: | --- | --- |
| `check-userguide` | 1 | NEEDS REVIEW | 75 findings in 294 files (pre-build: 409 in 277); 0 `missing-reference` (pre-build: 342); 67 `duplicate-id` in 56 files; 2 `filtered-reference`; 6 `missing-navtitle` |
| `check-userguide-book` | 1 | NEEDS REVIEW | 75 findings in 293 files, same counts and categories |
| `check-userguide-book-html` | 1 | NEEDS REVIEW | 75 findings, `filtered: true`, same counts and categories |
| `text-userguide-book` | 0 | NEEDS REVIEW | 4773 blocks from 240 topics (pre-build: 3968/223); 145 key records; 8 refs filled in nothing (pre-build: 271), all `undefinedKey` on keyrefs of the form `key/elementid` |
| `text-userguide-book-html` | 0 | NEEDS REVIEW | 4771 blocks from 240 topics; 145 key records; same 8 unresolved keyrefs |
| `query-building-output-using-ant` | 0 | NEEDS REVIEW | 3 hits, same as the pre-build run; stderr lists the 8 unresolved keyrefs |
| `query-configuring-proxies` | 0 | NEEDS REVIEW | 1 hit, same as the pre-build run; stderr lists the 8 unresolved keyrefs |
| `chunks-userguide-book` | 0 | NEEDS REVIEW | 846 chunks (225 topic, 617 section, 2 code, 2 group) from published files (pre-build: 776 chunks / 217 files); stderr lists the 8 unresolved keyrefs |
| `mcp-project_diagnostics` | 0 | NEEDS REVIEW | 57 maps discovered, 7 DITAVAL files (adds generated `platform.ditaval`), 461 files (303 dita, 57 maps), 240 reachable topics, 75 findings matching the check, 144 unreferenced |
| `mcp-map_outline` | 0 | NEEDS REVIEW | 100 of 1331 entries, unchanged |
| `mcp-key_lookup` | 0 | NEEDS REVIEW | `release`: defined, 1 definition `resources/key-definitions.ditamap:12` text "4.4", 23 uses, `undefinedUses: 0` |
| `mcp-key_lookup-parameters-base` | 0 | NEEDS REVIEW | probe: `parameters-base` defined at `resources/source-files.ditamap:231`, 24 uses, `undefinedUses: 0` |
| `mcp-key_lookup-parameters-base_args.input` | 0 | NEEDS REVIEW | probe: `parameters-base/args.input` defined false, 0 uses |
| `mcp-key_lookup-plugin-messages` | 0 | NEEDS REVIEW | probe: `plugin-messages` defined at `resources/source-files.ditamap:161`, 5 uses, `undefinedUses: 0` |

The build removes all 342 `missing-reference` findings and 263 of the 271 unresolved text references. Scope grows
from 277 to 294 files. `duplicate-id` grows from 59 to 67: the generated `parameters-<transtype>.dita` topics use the
transtype name as topic id and collide with nested ids in `ant-parameters-details.dita` and
`extension-points-details.dita` (`base`, `xhtml`, `html5`, `eclipsehelp`, `htmlhelp`, `pdf`, `base-html`). The 8
remaining unresolved keyrefs are recorded as `DOCS-KEYREF-1`.

#### `userguide` (`oxygenxml/userguide`)

Root `.`, map `DITA/UserManual.ditamap`, DITAVAL `DITA/ditaval/editor-sa.ditaval`.

| Task / case | Command | Exit | Status | Observed |
| --- | --- | ---: | --- | --- |
| `check-main` | `dita-check DITA/UserManual.ditamap --root . --json` | 0 | NEEDS REVIEW | 97 findings in 2633 files, all `duplicate-key` warnings (0 errors) on 25 keys, definitions in product-conditional maps or elements |
| `check-main-editor-sa` | `dita-check DITA/UserManual.ditamap --root . --ditaval DITA/ditaval/editor-sa.ditaval --json` | 0 | NEEDS REVIEW | 0 findings in 2154 files (`filtered: true`, 479 fewer files); conditional keydefs collapse to one per key |
| `text-main` | `dita-text --map DITA/UserManual.ditamap --root . --out .../text-main.jsonl` | 0 | NEEDS REVIEW | 49570 blocks from 2576 topics; 3210 key records; 138 keyrefs filled in nothing (`noText`) on 12 `glossentry-*` keys |
| `text-main-editor-sa` | `dita-text --map DITA/UserManual.ditamap --root . --ditaval DITA/ditaval/editor-sa.ditaval --out .../text-main-editor-sa.jsonl` | 0 | NEEDS REVIEW | 38073 blocks from 2118 topics (458 fewer); 2352 key records; 98 refs filled in nothing (`noText`) on 4 keys |
| `query-accessibility-support` | `dita-search query "Accessibility Support in Oxygen" --map DITA/UserManual.ditamap --root . --json` | 0 | NEEDS REVIEW | 6 hits; top hit title at `DITA/topics/accessibility.dita:4`; unfiltered breadcrumb root concatenates conditional title branches |
| `query-section-508` | `dita-search query "Section 508" --map DITA/UserManual.ditamap --root . --json` | 0 | NEEDS REVIEW | 275 hits; top hit title "Revised Section 508 Report" at `DITA/topics/vpat.dita:1796` |
| `query-product-editor-sa` | `dita-search query "\"Oxygen XML Editor\"" --map DITA/UserManual.ditamap --root . --ditaval DITA/ditaval/editor-sa.ditaval --json` | 0 | NEEDS REVIEW | 2400 hits; top hit `DITA/topics/configure-application.dita:5` title "Configuring Oxygen XML Editor", key `product` at `DITA/maps/keydefs.ditamap:16`, breadcrumb root "Oxygen XML Editor 29.0" |
| `chunks-main` | `dita-search chunks --map DITA/UserManual.ditamap --root . --out .../chunks-main.jsonl` | 0 | NEEDS REVIEW | 11493 chunks (2530 topic, 8838 section, 76 group, 49 code) from 2539 published files; 37 reachable files reuse-only; 51 glossary files have no topic-level chunk |
| `mcp-project_diagnostics` | `project_diagnostics {root: "."}` | 0 | NEEDS REVIEW | 69 maps discovered, 22 DITAVAL files, 7258 files (3248 dita, 69 maps), 2576 reachable topics, 97 `duplicate-key` matching `check-main`, 2738 unreferenced |
| `mcp-map_outline` | `map_outline {root: ".", limit: 100}` | 0 | NEEDS REVIEW | 100 of 3409 entries; first entries frontmatter at `DITA/UserManual.ditamap:31` and maprefs at lines 32–33 |
| `mcp-key_lookup` | `key_lookup {key: "product", map: "DITA/UserManual.ditamap", root: "."}` | 0 | NEEDS REVIEW | defined, 18 definitions (only the effective definition has text "Oxygen XML Editor", documented in `keys.ts`), 2885 uses, `undefinedUses: 0` |
| `mcp-key_lookup-product-editor-sa` | `key_lookup {key: "product", map: "DITA/UserManual.ditamap", root: ".", ditaval: "DITA/ditaval/editor-sa.ditaval"}` | 0 | NEEDS REVIEW | defined, 1 definition `DITA/maps/keydefs.ditamap:16` text "Oxygen XML Editor", 2456 uses, `undefinedUses: 0` |

### Findings and observations

No case crashed, refused a file or produced output that contradicted its own counts. The observations below were
resolved with the evidence checks of 2026-12-27; none is recorded as a tool defect.

1. **`docs` needs its build-generated topics; the pre-build findings are environmental (not a tool defect).** The
   `README` says the maps reference topics created at build time from the toolkit's plug-in configuration, and
   `.gitignore` lists them: `error-messages.xml`, `extension-points/all-extension-points.dita`,
   `extension-points/extension-points-in-*.dita`, `parameters/all-parameters.dita`, `parameters/parameters-*.dita`.
   All 149 distinct missing targets behind the 342 `missing-reference` findings (17 distinct generated files) match
   those patterns and are absent from the clean checkout; the same gap causes the 271 unresolved references in
   `dita-text` and `dita-search`.
   After the built work copy (see above) the 342 `missing-reference` findings and 263 of the 271 unresolved
   references are gone. The phase 1 inventory did not record these generated files; the `docs` row in
   [external-projects.md](external-projects.md) should be read with this note.
2. **`dita-techcomm` key space is incomplete for the main map (project issue).** Of the 7 keys behind the 22
   `undefined-key` findings, six (`elements-fn`, `branch-filter-metadata-element-processing`, `accessibility-tables`,
   `cascading-attributes-in-map`, `impose-role-overview`, `xmllang-overview`) are defined in baseSpec key-definition
   maps (`archSpec/key-definitions-archspec-topics.ditamap`,
   `langRef/key-definitions-body-elements.ditamap` via `key-definitions-base-elements.ditamap`) that the main map
   does not include; the main map includes only a subset of baseSpec key-definition maps. `elements-notices` (15
   uses) has no definition anywhere in the checkout; only `elements-elements-notices` exists. The tool's finding is
   correct for the publication as mapped.
3. **`dita-techcomm` other findings are real source properties.** The 8 `duplicate-id` findings are four pairs of
   files sharing a topic id (`task`, `conref-examples`, `reuse_file`, `elements`); the 4 `duplicate-key` findings are
   `reuse-note` and `attributes-groups` defined twice; the 39 `resource-only-target` warnings are xrefs from
   `lwdita-attributes.dita` (`platform="lwdita"`) to a resource-only topic and disappear with the project DITAVAL.
4. **`docs` other findings are real source properties.** The 59 pre-build `duplicate-id` findings are 33 topics
   that carry the literal placeholder topic id `ID` (the source also references `#ID/...`), 10 topics sharing
   `dita_ot_day_videos_intro`, 12 findings for six nested-topic ids shared by `extension-points-details.dita` and
   `ant-parameters-details.dita`, and two further pairs (`custom-html-plugin-webfont`, `plugin-xsltparams`). The
   built run adds 8 more collisions from the generated `parameters-<transtype>.dita` topics (67 in 56 files). The 6
   `missing-navtitle` findings are external map links with `linktext` but no `navtitle`. The 2 `filtered-reference`
   findings point at ids inside `<pd conaction="pushreplace">` content in `ant-parameters-details.dita` (lines 830
   and 843); the source confirms the target sits in an element a conref replaces.
5. **`userguide` conditional key definitions behave as expected.** Without a DITAVAL, 97 `duplicate-key` warnings
   across 25 keys; the duplicate `keys` definitions are on `keydef` or `topicref` elements in product-conditional
   maps or elements (e.g. `standalone-preferences.ditamap` with `product="author developer editor json"` and
   `svn-preferences.ditamap` with `product="svnClient"` both define `options_global`); with `editor-sa.ditaval` the
   count is 0. The unfiltered bookmap title concatenates its conditional product branches in breadcrumbs; with the
   DITAVAL it is "Oxygen XML Editor 29.0".
6. **Keyrefs to glossary entries fill in nothing (`noText`), on `<term>` and `<abbreviated-form>`.** `userguide`
   has 138 such keyrefs unfiltered (93 `term`, 45 `abbreviated-form`) and 98 with `editor-sa` (77 and 21), on 12 / 4
   glossary-entry keys (`glossentry-*`, `glossentry_*`), e.g.
   `DITA/reusables/topics/reusables-transforming-documents.dita:716` `<abbreviated-form keyref="glossentry-dita-ot"/>`.
   The `glossref` in `DITA/maps/glossary.ditamap` carries no keyword text and core's `resolveTopic` reports
   `noText`; `dita-text` leaves the reference empty and warns. Recorded as `UG-ABBREV-1` in the result records.
   Decision (2026-12-26): treated as a core gap, not an accepted limitation; added to the roadmap's Later list, where
   the fix belongs in core after a synthetic reproduction. The warning stays as the visible sign of the gap.
7. **`docs` built run: keyrefs with an element-id suffix are reported as `undefinedKey` (`DOCS-KEYREF-1`).** The 8
   remaining unresolved refs in the built `docs` run are `keyref="parameters-base/<element>"` (7) and
   `keyref="plugin-messages/step_create-message-xml"` (1). Both keys are defined in
   `resources/source-files.ditamap` (`key_lookup` records: `parameters-base` 24 uses, `plugin-messages` 5 uses,
   `undefinedUses: 0`) and `dita-check` reports no `undefined-key` for them. The text feed's key map looks up the
   whole value, so the `key/elementid` form is reported as undefined and left empty. Recorded as finding
   `DOCS-KEYREF-1` in the built result records. Decision (2026-12-26): treated as a `dita-text` gap; added to the
   roadmap's Later list to reproduce in a synthetic fixture before fixing.

8. **Many empty `<xref>` elements have no text in the feed, mostly without a warning (documented limit).** The
   `dita-text` README ("Limits") says the title an empty link takes from its target is not reported. Counted on core's
   resolved trees for the files of the unfiltered feeds, `<xref>` elements left with no text: `dita-techcomm` 1079 of
   2340, `docs` (pre-build) 139 of 526, `userguide` 1063 of 10955. Sentences such as "For more information, see ."
   reach the feed and the search chunks. The only warnings among them are for undefined keys. Not a defect against the
   documented behaviour; it stays a documented limit (2026-12-27).
9. **Correction to observation 7 (review, 2026-12-26).** The whole-value lookup is in core's `resolveTopicXml`, not
   only in `dita-text`, so the lookup fix belongs in core. In a synthetic fixture, `keyref="key/nope"` with a defined
   key and no such element id gives no `dita-check` finding, while `href="file.dita#topic/nope"` gives
   `invalid-id-reference`.

### `topicTitle` comparison — userguide with `editor-sa.ditaval` (2026-12-26)

Published output: Syncro Soft SRL, *Oxygen XML Editor 29.0 User Manual*, <https://www.oxygenxml.com/doc/versions/29.0/ug-editor/>,
fetched 2026-12-26. The checkout `fbb948f` carries version keys 29.0 (e.g. `OXYGEN_MINOR` = `29.0`) but has no 29.0
tag, so the published site is the same version, not proven to be the same commit.

Titles reported by the tools for `DITA/UserManual.ditamap` with `DITA/ditaval/editor-sa.ditaval`, compared with the
title of the published page (`refs_of` and `where_used` were called over MCP with the DITAVAL; the query was run with
`--ditaval`; raw answers are in `results/userguide/2026-12-26/mcp-refs_of-bookmap-editor-sa.stdout.json`,
`mcp-where_used-*-editor-sa.stdout.json` and `query-product-editor-sa.stdout.json`):

| Topic file | Tool title (source) | Published page title | Match |
| --- | --- | --- | --- |
| `DITA/topics/accessibility.dita` | Accessibility Support in Oxygen (`dita-search query`) | Accessibility Support in Oxygen | yes |
| `DITA/topics/configure-application.dita` | Configuring Oxygen XML Editor (`dita-search query`) | Configuring Oxygen XML Editor | yes |
| `DITA/topics/vpat.dita` | Oxygen XML Editor VPAT Accessibility Conformance Report (`where_used`) | Oxygen XML Editor VPAT Accessibility Conformance Report | yes |
| `DITA/topics/videos-other-resources.dita` | Resources to Help You Get Started Using Oxygen XML Editor (`where_used`) | Resources to Help You Get Started Using Oxygen XML Editor | yes |
| `DITA/topics/copyright.dita` | Copyright (`refs_of` on the bookmap) | Copyright | yes |
| `DITA/topics/add-ons-overview.dita` | Add-ons (`refs_of` on the bookmap) | Add-ons | yes |

The titles that use `keyref="product"` resolve to "Oxygen XML Editor" with `editor-sa.ditaval`. `refs_of` on the
bookmap also reported map-level titles, e.g. "A Glossary of Terms used in Oxygen XML Editor" and "Extending Oxygen With
the SDK"; these were not compared with published pages. 6 of 6 compared titles match.

What these six rows cover: the two `dita-search query` rows are search titles, not the `topicTitle` field, and
"Copyright" and "Add-ons" are plain source text that no key or DITAVAL can change. Only the `vpat.dita` and
`videos-other-resources.dita` rows test a `topicTitle` that depends on a key.

Titles that depend on the DITAVAL (added in review): `refs_of` walked over the maps with `editor-sa.ditaval`, at the
same commits, against the child topic titles of the published
[Perspectives](https://www.oxygenxml.com/doc/versions/29.0/ug-editor/topics/editing-perspectives.html) page. Each
source title holds one branch per product.

| Topic file | `topicTitle` | Published title | Match |
| --- | --- | --- | --- |
| `DITA/topics/editor-perspective.dita` | Editor Perspective | Editor Perspective | yes |
| `DITA/topics/xslt-debugger-perspective.dita` | XSLT Debugger Perspective | XSLT Debugger Perspective | yes |
| `DITA/topics/xquery-debugger-perspective.dita` | XQuery Debugger Perspective | XQuery Debugger Perspective | yes |
| `DITA/topics/database-perspective.dita` | Database Perspective | Database Perspective | yes |

### Key-based title follow-up (2026-12-27)

Review called the title evidence thin because few of the compared titles depend on a key. Added on 2026-12-27:
published pages were fetched again and their `<h1>` headings compared with the tool titles. Raw comparisons are in
`results/userguide/2026-12-26/title-compare-key-based.json` and `results/docs/2026-12-26/title-compare-key-based.json`.

**userguide MCP `topicTitle`** — `refs_of` was called over MCP on seven chapter maps with `editor-sa.ditaval` (new
records `mcp-refs_of-chapter-*-editor-sa.json`). The 16 topics below are a sample across seven chapter maps whose
source title has `<ph keyref="product"/>`; all 16 MCP `topicTitle` values equal the published Oxygen XML Editor 29.0
page heading. Two other candidates (`oxygen-text-view`, `oxygen-browser-view`) returned 404 on the published site
and were not compared.

| Topic file | Map | MCP `topicTitle` | Published page heading | Match |
| --- | --- | --- | --- | --- |
| `DITA/topics/what-is-oxygen.dita` | `chapter-getting-started` | What is Oxygen XML Editor | What is Oxygen XML Editor | yes |
| `DITA/topics/configure-application.dita` | `chapter-configure-application` | Configuring Oxygen XML Editor | Configuring Oxygen XML Editor | yes |
| `DITA/topics/set-parameter-in-startup-script.dita` | `chapter-configure-application` | Setting a Java Virtual Machine Parameter when Launching Oxygen XML Editor | Setting a Java Virtual Machine Parameter when Launching Oxygen XML Editor | yes |
| `DITA/topics/cannot-unistall.dita` | `chapter-common-problems` | Cannot Uninstall Oxygen XML Editor in Windows | Cannot Uninstall Oxygen XML Editor in Windows | yes |
| `DITA/topics/slow-performance-rdp.dita` | `chapter-common-problems` | Performance Issues when Using Oxygen XML Editor with Remote Desktop | Performance Issues when Using Oxygen XML Editor with Remote Desktop | yes |
| `DITA/topics/eppo-installation-windows.dita` | `chapter-installation` | Installing Oxygen XML Editor on Windows | Installing Oxygen XML Editor on Windows | yes |
| `DITA/topics/eppo-installation-osx.dita` | `chapter-installation` | Installing Oxygen XML Editor on macOS | Installing Oxygen XML Editor on macOS | yes |
| `DITA/topics/eppo-installation-linux.dita` | `chapter-installation` | Installing Oxygen XML Editor on Linux | Installing Oxygen XML Editor on Linux | yes |
| `DITA/topics/upgrading-standalone-application.dita` | `chapter-installation` | Upgrading Oxygen XML Editor on Windows/Linux | Upgrading Oxygen XML Editor on Windows/Linux | yes |
| `DITA/topics/upgrading-mac.dita` | `chapter-installation` | Upgrading Oxygen XML Editor on macOS | Upgrading Oxygen XML Editor on macOS | yes |
| `DITA/topics/extend-oxygen-with-plugins.dita` | `chapter-extending-oxygen` | Extending Oxygen XML Editor with Plugins | Extending Oxygen XML Editor with Plugins | yes |
| `DITA/topics/oxygen-plugin.dita` | `chapter-extending-oxygen` | General Configuration of an Oxygen XML Editor Plugin | General Configuration of an Oxygen XML Editor Plugin | yes |
| `DITA/topics/howto-install-plugins.dita` | `chapter-extending-oxygen` | Installing an Oxygen XML Editor Plugin | Installing an Oxygen XML Editor Plugin | yes |
| `DITA/topics/adding-oxygen-custom-view.dita` | `chapter-extending-oxygen` | Example: Adding a Custom View in Oxygen XML Editor | Example: Adding a Custom View in Oxygen XML Editor | yes |
| `DITA/topics/use-new-dita-ot.dita` | `chapter-author-dita` | Using an External DITA Open Toolkit in Oxygen XML Editor | Using an External DITA Open Toolkit in Oxygen XML Editor | yes |
| `DITA/topics/marklogic-development.dita` | `chapter-working-with-databases` | MarkLogic Development in Oxygen XML Editor | MarkLogic Development in Oxygen XML Editor | yes |

Map names are under `DITA/maps/`; published pages are
`https://www.oxygenxml.com/doc/versions/29.0/ug-editor/topics/<topic file without .dita>.html`.

**What the 16 rows above do not test** (added in re-check, 2026-12-27): the same 16 `topicTitle` values come back
with no DITAVAL, because the first `product` definition is already the Editor one. The rows show that the key
resolves, not that the DITAVAL was applied.

**userguide MCP `topicTitle` under `author-sa.ditaval`** — `refs_of` over the same seven chapter maps returns 15 of
the 16 topics, each with "Oxygen XML Editor" replaced by "Oxygen XML Author". All 15 equal the heading of the
published page `https://www.oxygenxml.com/doc/versions/29.0/ug-author/topics/<topic file without .dita>.html`.
The 16th, `marklogic-development`, is excluded by its `product` attribute in
`DITA/maps/chapter-working-with-databases.ditamap`. These titles change with the DITAVAL.

**docs `dita-check --json` `topicTitle`** — from `check-userguide-book-html` (`html.ditaval`), 65 distinct
`topicTitle` values. One comes from a title with a `keyref` and matches the published DITA-OT 4.4 heading. The key
`release` does not depend on the DITAVAL.

| Topic file | Source title | Report `topicTitle` | Published page heading | Match |
| --- | --- | --- | --- | --- |
| `release-notes/index.dita` | `<title>DITA Open Toolkit <keyword keyref="release"/> Release Notes</title>` | DITA Open Toolkit 4.4 Release Notes | DITA Open Toolkit 4.4 Release Notes (<https://www.dita-ot.org/4.4/release-notes/>) | yes |

Limits: the published Oxygen site is version 29.0 but not proven to be the same commit; the published DITA-OT site
is 4.4 and its filter settings are unknown. The filtered `userguide` `dita-check --json` run has no findings to carry
a `topicTitle`, so the report surface is compared on `docs`. This evidence passed the checks of 2026-12-27 (see
[Evidence checks](#evidence-checks-2026-12-27)); the raw records keep `NEEDS REVIEW`.

**userguide `dita-check --json` `topicTitle` with a seeded defect** (re-check, 2026-12-27). The unchanged project has
no findings under the publication DITAVALs, so no title to compare. On a scratch clone at `fbb948f`, one
`<ph keyref="zz-review-missing"/>` was added to the first paragraph of each of the 15 topics that both publications
share in the tables above. `dita-check DITA/UserManual.ditamap --root . --ditaval <file> --json` then gave 15
`undefined-key` findings, one per topic:

- `author-sa.ditaval`: all 15 `topicTitle` values equal the published Author 29.0 headings.
- `editor-sa.ditaval`: all 15 equal the Editor titles in the table above.

The read-only checkout was not changed. This is a planted defect on a copy, used only to make the report carry titles;
it is not a seeded-defect (misses) run.

### What was reviewed

- **False positives:** every finding was checked when its category had 20 or fewer findings; for larger categories
  20 findings spread across files were checked against the source line:
  - `dita-techcomm`: all categories in full except `undefined-key` (20 of 22 across 5 files) and
    `resource-only-target` (20 of 39 across 1 file); all 20 sampled lines reference the reported key or target (some
    attributes wrap to the next line).
  - `docs` pre-build: `missing-reference` 20 of 342 across 20 files (all targets match the generated-file patterns;
    all 149 distinct target strings / 17 distinct files were checked against `.gitignore`); `duplicate-id` 20 of 59 across
    20 files (all carry the reported id); other categories in full. Built run: `duplicate-id` 20 of 67 across 20
    files (all carry the reported id, including the generated `parameters-<transtype>.dita` topics); other
    categories in full.
  - `userguide`: `duplicate-key` 20 of 97 across 8 files / 9 keys; all are duplicate `keys` definitions on `keydef`
    or `topicref` in product-conditional maps or elements; the other categories have 0 findings.
  - 0 sampled findings were wrong.
- **Known phrases and keys:** `"strict task"`, `"Building output using Ant"`, `"Configuring proxies"`,
  `"Accessibility Support in Oxygen"`, `"Section 508"`, `"Oxygen XML Editor"` (with DITAVAL); key lookups
  `reuse-note`, `release`, `product` (with and without DITAVAL).
- **Feeds:** block counts, key records, unresolved-reference warnings and the topic-versus-chunk difference
  (reuse-only topics excluded) were checked for all three projects; 20 of the 138 / 98 glossary `noText` refs were
  checked in source (all are `<term>` or `<abbreviated-form>` keyrefs to `glossref` keys without keyword text).
- **`topicTitle`:** six titles of `userguide` under `editor-sa.ditaval` compared with the published Oxygen XML
  Editor 29.0 User Manual, plus the four DITAVAL-dependent titles above; 16 key-based MCP `topicTitle` values from
  seven chapter maps under `editor-sa.ditaval`; 15 of the 16 again under `author-sa.ditaval`; and 1
  key-based title from the `docs` `dita-check --json` report under `html.ditaval`; all match the published headings
  (the follow-up was fetched 2026-12-27).
- **Not run in this round:** write tasks on clones; `dita-corpus` pairs. Seeded defects were run afterwards (below).

### Independent re-check (2026-12-27)

Run by an AI agent (Claude) at the maintainer's request. It is part of the evidence checked on 2026-12-27 (see
[Evidence checks](#evidence-checks-2026-12-27)).

- **Sides:** `dita-tools` `165fced` built with `npm ci` and `npm run build`, `@dita-viewer/core` 1.8.0, the three
  pinned project commits (`dita-techcomm` from a work copy with `baseSpec`), Linux, Node 22.24.0
  (round 1 used win32, Node 26.10.0).
- **Repeated:** the read-only CLI cases on the pinned checkouts, and `project_diagnostics`, `map_outline` and
  `key_lookup` over MCP. The finding counts, feed block counts, chunk counts, search totals and key lookup results
  compared matched the tables above. The three read-only checkouts stayed clean.
- **Findings, unfiltered runs, all instead of a sample:** the reported id, key or link target was found at the
  reported line for `duplicate-id`, `undefined-key`, `duplicate-key`, `unreferenced-link` and `filtered-reference`;
  `missing-navtitle` lines have `linktext` and no `navtitle`; the `resource-only-target` topic is reached only through
  a `keydef`; every `missing-reference` target file is absent and matches a generated-file pattern. No wrong finding
  was found.
- **Correction:** the pre-build `missing-reference` findings point at 149 distinct target strings across 17
  generated files, not 31 files; the 31 counted different relative spellings of the same files. The `observed`
  field of `results/docs/2026-12-26/check-userguide.json` still says "33 distinct targets"; `notes.md` in that
  folder and this document carry the corrected figures.
- **Observation 9:** reproduced with a synthetic fixture: `keyref="key/real"` naming an existing element is left empty
  with `undefinedKey`, `keyref="key/nope"` gives no `dita-check` finding, and a wrong element id in `href` gives
  `invalid-id-reference`.
- **`dita-check --json` `topicTitle`:** from the pre-build `userguide-book.ditamap` run with `html.ditaval`, the
  key-based title "DITA Open Toolkit 4.4 Release Notes" matches the heading of
  <https://www.dita-ot.org/4.4/release-notes/>. The static titles checked under Reference and Extending also match.
  The published site is not proven to be the same commit, and its filter settings are unknown.
- **Not repeated:** the built `docs` run (the Gradle plugin repository was not reachable), the counts of observation
  8, the raw records and `expected` texts (kept outside the repository), seeded defects, write tasks and
  `dita-corpus`.

### `project_diagnostics` overview for the evidence checks (2026-12-27)

The four MCP `project_diagnostics` answers below are summarised so the maps, counts and findings can be compared
with the project's files and with `dita-check`. Raw answers are `mcp-project_diagnostics.stdout.json` in each run
folder.

| Run | Configured map | Discovered maps | Filters | Project files (DITA / maps / other) | Reachable files (topics / maps / resources) | Unreferenced | Findings |
| --- | --- | ---: | ---: | --- | --- | ---: | --- |
| `docs` pre-build | `userguide-book.ditamap` | 57 | 6 | 422 (267 / 57 / 98) | 295 (223 / 53 / 19) | 123 | 409 (401 error, 8 warning): 342 `missing-reference`, 59 `duplicate-id`, 6 `missing-navtitle`, 2 `filtered-reference` |
| `docs` built | `userguide-book.ditamap` | 57 | 7 | 461 (303 / 57 / 101) | 312 (240 / 53 / 19) | 144 | 75 (67 error, 8 warning): 67 `duplicate-id`, 6 `missing-navtitle`, 2 `filtered-reference` |
| `dita-techcomm` | `specification/dita-2.0-technical-content-specification.ditamap` | 198 | 4 | 1459 (930 / 198 / 331) | 402 (331 / 58 / 13) | 1053 | 90 (30 error, 60 warning): 22 `undefined-key`, 8 `duplicate-id`, 39 `resource-only-target`, 17 `unreferenced-link`, 4 `duplicate-key` |
| `userguide` | `DITA/UserManual.ditamap` | 69 | 22 | 7258 (3248 / 69 / 3941) | 4495 (2576 / 57 / 1862) | 2738 | 97 (0 error, 97 warning): 97 `duplicate-key` |

All four answers report `config-absent` (no `dita-check.json`), terminology not checked, and `complete: true`
with no unreadable folders or refused maps. The `docs` built run adds the generated `platform.ditaval` (6 → 7
filters) and generated topics; the `docs` findings match the `dita-check` tables above. No reviewer's own knowledge
of the project is required; the figures and findings are checked as described under
[Evidence checks](#evidence-checks-2026-12-27).

### Decisions taken (2026-12-27)

1. The `topicTitle` comparison above is sufficient for the MCP and `dita-check --json` sides, with the limits stated
   (the published sites are 29.0 / 4.4, not proven to be the same commits; the DITA-OT filter settings are unknown;
   the report titles that depend on a DITAVAL come from a planted defect on a clone). `docs/status.json`, the
   roadmap's Now item and `06-testing-and-evidence.md` are updated in the same commit.
2. The `docs` generated-file list is added to the phase 1 inventory notes in
   [external-projects.md](external-projects.md) in the same commit.

### Evidence checks (2026-12-27)

Round 1 is closed for `project_diagnostics` and `topicTitle` on 2026-12-27 by the evidence checks below; no sign-off
is required (the process was simplified on 2026-12-27, see the plan's sections 2 and 6). The checks ran on the raw
records and checkouts on 2026-12-27; the figure recomputation and the file walk were run by an AI agent session
(TraeCode):

- Every figure in the tables above was recomputed from the raw records and matches: finding counts, categories and
  scope files; feed block, key-record and unresolved-reference counts; chunk counts and kinds; query totals and top
  hits; `map_outline` and `key_lookup` answers; `project_diagnostics` maps, filters, inventory, reachable,
  unreferenced and findings. One record field is stale (`check-userguide.json` `observed`, see the correction under
  Independent re-check); this document and `notes.md` agree with the recomputation.
- The checkouts were at the pinned commits and clean: `projects/docs` `d3d6f54`, `projects/userguide` `fbb948f`,
  `work/dita-techcomm/2026-12-26` `e4dca2a` with `baseSpec` at `1d6a5bc`; `work/docs/2026-12-26` had no tracked
  changes (its generated files and build output are ignored).
- An independent file walk reproduced the `project_diagnostics` inventory counts: `docs` 422 files (267 DITA,
  57 maps, 98 other) and 6 DITAVAL files; `userguide` 7258 (3248, 69, 3941) and 22; the `dita-techcomm` work copy
  1459 (930, 198, 331) and 4; built `docs` 461 (303, 57, 101) and 7. The MCP findings equal the `dita-check`
  findings for the same map and DITAVAL in all four runs. Reachable plus unreferenced equals the project files
  minus the `.ditaval` and `.xpr` files the `unreferenced` list excludes (4 in `docs`, 25 in `userguide`, 4 in
  `dita-techcomm`).

Recorded limits:

- `project_diagnostics` was checked by these objective cross-checks, not against a project someone knows; the
  original "checked against a project you know" condition is replaced by them.
- `topicTitle` was compared with the published Oxygen XML Editor 29.0 and DITA-OT 4.4 pages; the published sites
  are the same versions, not proven to be the same commits, and the DITA-OT filter settings are unknown.
- Observation 8 (empty `<xref>` elements without text, mostly without a warning) stays a documented limit.
- The round covers the read-only tasks and the seeded defects below. Write tasks on clones and `dita-corpus` pairs
  were not run and remain open for a later round.
- The `project_diagnostics` cross-check against `dita-check` shows that the two agree, not that either is right: they
  report the same core checks. No independent check of which files are reachable was made.
- The raw records of the 2026-12-26 runs have no operator field and do not name the agent session that produced
  them; the checks of 2026-12-27 name their runners (the independent re-check and seeded defects: an AI agent
  (Claude); the figure recomputation and file walk: an AI agent session (TraeCode)).

### Seeded defects (2026-12-27)

Run by an AI agent (Claude), `dita-tools` `165fced` (no package changes up to `4676de6`), core 1.8.0, Linux, Node
22.24.0. **`dita-check` caught 24 of 33 planted defects; all 9 misses are `conref` loops.**

Method: each project was copied to a scratch folder, a baseline was written with `--update-baseline`, the defects
were planted, and `dita-check <map> --root .` was run again, without a DITAVAL. A plant counts as caught when a new
finding names it (for a loop, any new finding in either of its two files). Each gate run with `--baseline` exited 1.
The source checkouts were not changed. Maps: the `dita-techcomm` main map, `userguide-book.ditamap` (pre-build `docs`)
and `DITA/UserManual.ditamap`. Scripts and raw output were not kept in the maintainer's suite folder.

| Planted defect | `dita-techcomm` | `docs` | `userguide` | Result |
| --- | ---: | ---: | ---: | --- |
| `conref` element id that does not exist | 2 of 2 | 1 of 1 | 3 of 3 | `invalid-id-reference` |
| Key definition removed | 3 of 3 | 3 of 3 | 3 of 3 | `undefined-key` |
| Referenced topic file renamed | 3 of 3 | 3 of 3 | 3 of 3 | `missing-reference` |
| `conref` loop between two topics | 0 of 3 | 0 of 3 | 0 of 3 | no `dita-check` finding |

Fewer than three `conref` id plants in two projects: no more suitable sites were found.

Plants (ids get the suffix `_zzplant`, removed keys `_zzgone`, renamed files `_zzmoved`):

- `dita-techcomm`: ids `height-width-units`, `dirvalues`; keys `elements-glossSymbol`, `elements-abbreviated-form`,
  `elements-choicetable`; files `shortcut.dita`, `sep.dita`, `screen.dita`; loops `reuse-image`/`reuse-keydef`,
  `reuse-keytext`/`reuse-li`, `reuse-linktext`/`reuse-map`.
- `docs`: id `args.copycss.details`; keys `license-apache-2`, `plugin-coding-conventions`, `release`; files
  `plugin-javalib.dita`, `plugin-dependencies.dita`, `plugin-configfile.dita`; loops
  `html5-processing`/`htmlhelp-processing`, `implementation-dependent-features`/`java-api`,
  `map-first-preprocessing`/`pdf-transform`.
- `userguide`: ids `ph_amc_sjv_s2c`, `xquery-saxon-ee-advanced-options-end-`, `note_it1_4fp_xfc`; keys
  `pdf-html5-transformation`, `currentJavaVersion`, `glossentry_ditamap`; files `wa-hide-attributes.dita`,
  `wa-gitlab-slow-for-folders-with-many-files.dita`, `wa-git-large-file-storage.dita`; loops (`ch_graphics_…` topics)
  `setting_image_width_and_height`/`supported_colors`, `supported_image_types`/`svg`, `svg_templates`/`videos`.

**Finding `CHECK-CONREF-LOOP-1`.** `dita-text` warns `(cycle)` for both sides of each of the 9 loops, so the plants
are real loops in the publication. `dita-check` reported nothing for them; a two-topic synthetic fixture gave the
same result. A project whose only defect is a `conref` loop passed the gate. Per plan section 6 this was a miss
(`FAIL` for the loop case of `check-main`). Decided on 2026-12-27: a tool defect, not a scope limit. `dita-check` and
`dita-mcp` now report a loop as a `conref-cycle` error at each reference that closes it. Verified on 2026-12-27 by an
AI agent session (TraeCode) with unit tests and with one loop planted on a fresh copy of each of the three projects:
each copy gave 2 `conref-cycle` errors at the planted lines and exit 1 (raw output not kept). The 9 original loop
plants were not repeated.

Notes: a first `dita-techcomm` key plant (`impose-role-overview`) was invalid, because that key was already undefined
before planting; it was replaced and all three projects were run again. The `dita-techcomm` run also had 2 new
`resource-only-target` warnings for `abbreviated-form.dita` that were not traced to a plant.

## Round 2 — write tasks, batch 1 (2026-12-27)

Status: recorded. Write tasks of plan section 7 — `dita-fix links` and `rename`, and MCP `links_preview` /
`links_apply` and `rename_preview` / `rename_apply` — on clones of the three batch-1 projects, run by one AI agent
session (Claude Sonnet 5.6). Both findings below were fixed after the run. Under the simplified plan (2026-12-27) no
second-agent check is required; the record stands as written, with the limits below.

| Side | Value |
| --- | --- |
| Tools | installed from npm: `dita-check` 0.14.0, `dita-fix` 0.7.0, `dita-mcp` 0.12.0 (tags at `1bf1b3c`) |
| Dependencies | installed from npm with the tools: `dita-project` 0.4.0, `dita-refactor` 0.7.0, `dita-text` 0.8.0, `dita-search` 0.5.0 |
| `@dita-viewer/core` | 1.8.0 |
| Environment | Node 22.24.0, Linux |
| Projects | `dita-techcomm` `e4dca2a` (`baseSpec` `1d6a5bc`), `docs` `d3d6f54` (pre-build), `userguide` `fbb948f` |

### Method

Expected changed files, lines and resulting bytes were computed by a separate reference parser (not core) and saved
before each tool run. Every file was hashed before and after. Findings are from `dita-check <main map> --root . --json`
without a DITAVAL. Each write case ran through the command line and through MCP on the same starting state; the two
results were byte-identical in every case. Previews wrote nothing. Records and scripts are kept outside the repository.

### `links`

The projects have no repairable broken link, so each clone got planted ones: a topic moved to another folder, one with
two files of its name, one changed only in the case of its name, one deleted, and in `dita-techcomm` one moved out of
the `baseSpec` submodule's path.

| Project | Broken references (pristine → planted) | Files / references rewritten | With `--accept-case` |
| --- | --- | --- | --- |
| `dita-techcomm` | 0 → 23 | 11 / 11 | 15 / 15 |
| `docs` | 156 → 161 | 2 / 2 | 2 / 3 |
| `userguide` | 3 → 127 | 24 / 42 | 42 / 73 |

Only the expected files changed, with the expected bytes. The ambiguous, deleted and submodule targets were listed and
not repaired, the case target only with `--accept-case`. Compared with the planted state, repair removed only findings
about repaired targets and added only findings the moved file had in the pristine run. In `docs`, the moved
`resources/conref-task.dita` brings back its two pristine findings: its `duplicate-id` of `ID` (the topic count in
that message returns from 32 to 33) and its `missing-reference` to `../parameters/parameters-base.dita`.

The table was measured with the released 0.7.0, in which the three pristine `userguide` references are false
positives (finding 2 below). With the fix after the round the pristine baseline of `userguide` is 0 instead of 3.

### `rename`

| Project | Case | Entries moved | References / files rewritten | Unreached references (warned, not rewritten) |
| --- | --- | ---: | --- | ---: |
| `dita-techcomm` | file into a new folder | 1 | 5 / 4 | 0 |
| `dita-techcomm` | folder `specification/langRef/containers` | 25 | 23 / 23 | 2 |
| `docs` | file into a new folder | 1 | 90 / 4 | 0 |
| `docs` | folder `resources` | 51 | 33 / 19 | 11 |
| `userguide` | file into a new folder | 1 | 240 / 81 | 0 |
| `userguide` | folder `DITA/glossary` | 50 | 56 / 7 | 0 |

All six matched byte for byte with no new and no lost finding. "No new finding" covers the run's map only: the
unreached files named in the warnings are left with broken references, as the README says. The warning is in the CLI
write output and in the MCP `rename_preview` answer; the MCP `rename_apply` answer carries only `dita-check.json`
warnings.

### Refusals

34 cases per project, 102 in all (the same 34 cases on each project), every one refused with the tree unchanged:
5 MCP `rename` stale-plan cases (referring file changed, moved file changed, file added to or changed in a renamed
folder, made-up digest) and 3 MCP `links` stale-plan cases (referring file changed, a second file of the name
appeared, target removed); 14 MCP `rename` path cases (to and from, relative, deep `../`, absolute, and through a
symbolic link — 7 cases each as preview and as apply); 4 wider-`root` calls (`rename_apply` and `links_preview` with
`root` at `..` and at `/`); 6 CLI `rename --write` refusals (the same path kinds and an existing target); 1 MCP server
without `--allow-write` (no apply tools listed); 1 `--allow-write` without `--root` (refuses to start). The command
line has no preview digest; the writer's own stale and outside-root checks were called directly from the installed
`dita-refactor` 0.7.0 (3 of 3 refused).

### Wrong expectations (the tool was right)

The first expectations were wrong and were corrected after reading the output, so the corrected cases are weaker
evidence than a blind prediction. Both versions are kept.

- `links` findings: `dita-check` also reports a missing topic at each `keyref` that resolves to it.
- `docs` `rename`: the parser skipped references to build-generated files that do not exist yet, missed `../resources/`
  paths written inside `resources/`, counted `coderef` targets as reached, and dropped a `./` prefix that the tool keeps.

### Findings (not fixed in the released packages)

1. **`rename` says nothing about a reference in a file it cannot read through a symbolic link** (synthetic fixture). A
   map reaches `link/e.dita`, where `link` leads out of the root and `e.dita` refers to the renamed topic. Nothing
   outside the root is written, but `rename` gives no warning. `dita-check` notes that the file was not read, and
   suggests `dita-fix links`, which finds nothing to change. **Fixed after the round:** `loadProject` now warns when
   the maps name files outside the root that were not read, so `rename` and `links` name the file; the plan still
   leaves it alone.
2. **`links` and `dita-check` disagree on `conrefend` beside `conkeyref`** (`userguide`, pristine). Three elements have
   `conkeyref` and a `conrefend` whose path names `author-actions.dita`, which does not exist. `links` lists three
   broken references; `dita-check` reports nothing (reproduced in a synthetic fixture). DITA 1.3 says the file and
   topic part of `conrefend` is replaced by the topic the key addresses, leaving only the end element id (present in
   `reusables-author-actions.dita`), so `dita-check` is right and `links` reports a false positive. **Fixed after the
   round:** in `dita-refactor`, `planLinks` no longer counts a `conrefend` beside a `conkeyref` (with no `conref`
   fallback) as a reference of its own; a preview on the pinned `userguide` clone now reports 0 broken references
   (was 3).

## Multi-publication conref-cycle recheck (2026-12-27)

Status: recorded. After `conrefCycleIssues` was made per publication (`1083714`), the local `dita-check` build was run
on the read-only checkouts and on a scratch copy of `DITA-Mini-Manual` (`35643ec`) with one planted loop. The original
checkouts stayed clean. Run by one AI agent session (TraeCode), Node on Windows.

- Unplanted multi-map runs, matching the single-map findings and 0 `conref-cycle` in both map orders: `docs`
  `userguide.ditamap` + `userguide-book.ditamap` (409 findings), `userguide` `DITA/UserManual.ditamap` with
  `chapter-getting-started` and `chapter-introduction` (97), `DITA-Mini-Manual` `map_AustinMini.ditamap` +
  `map_MorrisMini.ditamap` (10; each map alone 9).
- Scratch plant on `DITA-Mini-Manual`: `concept/MorrisMiniMinor.dita` has a `conkeyref` to `brand`;
  `conref_source_morris.dita` has a `conref` back to it; `map_AustinMini.ditamap`'s `brand` keydef sits before its
  submap, so the two root maps define `brand` to `conref_source_austin.dita` and `conref_source_morris.dita`. Results:
  Austin alone 0 cycles (9 findings); Morris alone 2 cycles at `MorrisMiniMinor.dita:22` and
  `conref_source_morris.dita:26` (11 findings); both maps 2 cycles in either order (12 findings). A pre-fix build was
  not run on the copy: core's crawl on it resolved the shared topic's `conkeyref` to the first map's target
  (`conref_source_austin.dita` when Austin is listed first), which is the path the pre-fix unit test showed reports no
  cycle.
- No new defect found in the unplanted runs; the DITA-Mini-Manual plant is only a real-project copy of the fixture.

## Bilingual corpus pairs — `dita-corpus` (2026-12-28)

Status: recorded. The `pairs` task of plan section 7 was run on the two projects with bilingual pairs. Run by one AI
agent session, Node v26.13.1 on Windows.

| Side | Value |
| --- | --- |
| dita-tools | workspace build at `7ddef06c8ad738fb3f0ceaeef492dc71be199d17` (`dev`) |
| Packages | workspace at that commit, numbered `dita-corpus` 0.3.0 and `dita-text` 0.8.0; the fixes below are released in `dita-corpus` 0.4.0 and `dita-text` 0.9.0 |
| `@dita-viewer/core` | 1.8.0 |
| Environment | Node v26.13.1, win32 |
| `demo-project` | `1557705b18531d2251dbf0ae9e6a9aaaefca1f9e` (clean checkout) |
| `userguide` | `fbb948f56348e4ba23fc3b20e9641684984c4751` (clean checkout; DITAVAL cases on `work/userguide/2026-12-28`) |

### Method

- Commands were run from the project root with `node {tools}/packages/dita-corpus/dist/cli.js`; outputs are under
  `<suite>/results/<id>/2026-12-28/` (`pairs.jsonl`, `unmatched.csv`, per-side `dita-text` feeds, and the after-fix
  files). The pinned checkouts stayed clean.
- `demo-project`: source `clever-tank-en/clevertank.ditamap` (root `clever-tank-en`, `en-US`), target
  `clever-tank/clevertank.ditamap` (root `clever-tank`, `de-DE`).
- `userguide`: source `DITA-cf/content-fusion.ditamap` (root `DITA-cf`, `en-US`), target
  `DITA-cf/i18n/fusion-cloud/fr-FR/content-fusion.ditamap` (root `DITA-cf/i18n/fusion-cloud/fr-FR`, `fr-FR`).
- The project DITAVALs were applied per side: `CT1500.ditaval` against `CT10000.ditaval` on `demo-project`, and
  `content-fusion.ditaval` against `content-fusion-cloud.ditaval` on `userguide`. `userguide`'s shared DITAVALs are
  above the French root, so those runs used the work copy with the two files copied into the French root.
- Counts were read from the feed and the CSV report, then checked against the source topics and maps. Position pairs
  were sampled across files in both projects; no wrong pair was found. `--fail-on-unmatched` on `demo-project`
  exited 3 and still wrote the 280-pair feed.

### Results

| Project / case | Exit | Pairs (id / position) | Unmatched (src / tgt) | Flags | Observed |
| --- | ---: | --- | --- | ---: | --- |
| `demo-project`, no DITAVAL, before fix | 0 | 241 (0 / 241) | 458 (229 / 229) in 5 files | 0 | 3 files `ambiguous-file` (false, finding 1); 2 files `language` on source / `run-differs` on target |
| `demo-project`, no DITAVAL, after fix | 0 | 280 (0 / 280) | 380 (190 / 190) in 2 files | 0 | 3 files pair by position; 227 pairs have the same text (the English variant is a partial draft); max length ratio 1.93 |
| `demo-project`, mismatched DITAVALs, before fix | 0 | 166 (0 / 166) | 581 (279 / 302) in 11 files | 7 | wrong product-variant pairs flagged `numbers-differ` |
| `demo-project`, mismatched DITAVALs, after fix | 0 | 184 (0 / 184) | 545 (261 / 284) in 10 files | 10 | all 10 flags are product-variant pairs (`CleverTank 1500` vs `10000`, `T1` vs `T2`, `Tank1` vs `Tank2`) |
| `userguide`, no DITAVAL, before fix | 0 | 3650 (971 / 2679) | 677 (675 / 2) in 43 files | 6 | 671 `file-only` (41 source files), 6 `run-differs`; 6 `numbers-differ` false flags (finding 2) |
| `userguide`, no DITAVAL, after fix | 0 | 3650 (971 / 2679) | 677 (675 / 2) in 43 files | 0 | pairs unchanged; the 6 flags are gone |
| `userguide`, `content-fusion-cloud.ditaval` both sides, after fix | 0 | 3572 (943 / 2629) | 6 (4 / 2) in 2 files | 0 | `file-only` gone; the same reuse difference remains |
| `userguide`, mismatched DITAVALs, after fix | 0 | 2838 (798 / 2040) | 1577 (841 / 736) in 82 files | 1 | `file-only` 671 source / 574 target; the one flag is a wrong `keys-differ` pair (`Internet Connection` vs `Connexion Internet`) |

### Findings

1. **`ambiguous-file` refused files whose two blocks merely share a line** (`demo-project`, synthetic reproduction).
   In `source/geraetebeschreibung/c_geraetebeschreibung.xml` (13 blocks per side),
   `source/installationsanleitung/t_erstinbetriebnahme.xml` (18) and `source/installationsanleitung/t_montage-f.xml`
   (8), two different paragraphs are written on one line and one of them uses a keyref; the old check grouped by line,
   element and id and refused the whole file, although the README says blocks that share a line are paired in order.
   **Fixed after the round, and completed after review:** `dita-text` now marks a block kept from a second or later
   reading of its topic with `copy: true` (an optional feed field; version stays 1), and `dita-corpus` refuses a file
   only when such a copy of an earlier block comes from a key; same-line blocks are paired in order even at the end of
   a file. Tests in `packages/dita-text/test/feed.test.ts` and `packages/dita-corpus/test/pair.test.ts`; the
   `demo-project` re-run makes 280 pairs (was 241) and leaves only the two language-mismatched files.
2. **`numbers-differ` flagged French number formatting** (`userguide`). Six pairs were flagged for `1 000`/`5 000`/
   `10 000` (space thousands), `1,5`/`0,2` (decimal comma) and `10k` against `10 000`. **Fixed after the round:** a
   space thousands separator, a decimal comma and a `k` suffix are read as the same number as the digits on the other
   side, the `k` suffix by shifting the decimal point (`1.001K` and `1 001` are the same); tests in
   `packages/dita-corpus/test/pair.test.ts`; the `userguide` re-run has 0 flags with the same 3650 pairs.

A later review of the second fix found that it merged separate numbers (`7 2019`), read German `10.000` as ten and
`1.10` as `1.1`, and took `300 K` for thousands. Each side is now read by its language. All five cases of the table
were re-run on `d926b4a`: the pairs files are byte-identical to those of `baaff36` (280, 184, 3650, 3572 and 2838
pairs; flags 0, 10, 0, 0 and 1). The two no-DITAVAL cases were run on Linux (Node 22.24.0); the three DITAVAL cases
on Windows (Node v26.13.1) against the same work copy.

The fixes were released on 2026-12-28. The five cases of the table were run again with the packages installed from npm
(`dita-corpus` 0.4.0, which brings `dita-text` 0.9.0 and `dita-project` 0.5.0; Linux, Node 22.24.0): the pair,
unmatched and flag counts of the after-fix rows are unchanged.

### Limits and observations

- **A shared DITAVAL above a side's root is refused.** On `userguide`, `--tgt-ditaval
  DITA-cf/ditaval/content-fusion-cloud.ditaval` exits 2 because the file is outside `--tgt-root
  DITA-cf/i18n/fusion-cloud/fr-FR`. This is the existing read boundary of `resolveScope`; the DITAVAL cases used a
  work copy with the files copied under the French root. Copy the DITAVAL into the side's root, or choose roots that
  contain it.
- **Mismatched DITAVALs can pair different content.** When the two sides filter different products, structurally
  identical runs can still pair by position; the flags caught the wrong pairs that carried different numbers or keys,
  but a wrong pair with neither is not flagged. Apply equivalent filters to both sides; the same
  `content-fusion-cloud.ditaval` on both sides removes all 41 English-only files and leaves 6 unmatched blocks in 2
  files.
- `userguide`: 143 of the 144 French topic paths match an English path, as in
  [external-projects.md](external-projects.md); `topics/cf-task-ai-positron.dita` is referenced only by itself and is
  not reached by the French map, so it is not in the feed. The 6 `run-differs` are the reuse restructure: three
  `Clear Index` paragraphs are written in `reusables/topics/reusables-cf.dita` on the English side and inline in
  `topics/cf-reviews-search-tab.dita` in French; the report lists both sides. 281 pairs have identical text on both
  sides (product names, code, untranslated strings), which no flag covers.
- `demo-project`: 0 pairs by id because the only inner ids are on a `table` and in the reuse pool, not on blocks;
  by-id pairing is covered by `userguide` (971 pairs, all on the same element and id; no moved anchor in this data,
  unit tests cover one). The two `r_membr-*.xml` files in `clever-tank-en` are untranslated German copies with
  `xml:lang="de-DE"`; the 95 blocks of each are listed `language` on source and `run-differs` on target, which is the
  documented behaviour, not a pairing defect. `run-differs` reasons on the target say `0 blocks on the source side, 95
  on the target side`.
- The known limit of position pairing remains: two paragraphs swapped in translation with no number or key in them
  are not flagged. No such pair was found in the samples; sampling is not exhaustive.

## dita-mcp search without the project's DITAVAL (2026-12-28, fixed 2026-12-29)

Observed on a private multi-variant corpus: a server started outside the project, without `--config`, indexed content
the publications filter out, while `dita-search` run in the project folder did not. The cause was that the config was
looked for only at startup. Fixed by looking in the project of each call. The fix is covered by synthetic fixtures
(`packages/dita-mcp/test/discovery.test.ts`); it has not been re-run on that corpus.

## Core 1.9.0 regression on three real projects (2026-12-31)

Status: recorded. After the move of the `conref-cycle` and submodule rules to `@dita-viewer/core` 1.9.0 and the
2026-12-31 release, the local `dita-check` 0.17.0 build was run again on the pinned read-only checkouts (core 1.9.0,
Node v26.10.0 on Windows). The checkouts stayed clean; baseline files were written to a temporary folder outside the
projects. Run by one AI agent session.

- `docs` (`d3d6f54`): `userguide.ditamap` gives 409 findings (342 `missing-reference`, 59 `duplicate-id`, 6
  `missing-navtitle`, 2 `filtered-reference`); `userguide.ditamap` + `userguide-book.ditamap` gives the same 409, and
  `userguide-book.ditamap` with `resources/html.ditaval` gives 409 with the same categories. 0 `conref-cycle`.
- `userguide` (`fbb948f`): `DITA/UserManual.ditamap` gives 97 findings, all `duplicate-key` (exit 0); with
  `chapter-getting-started` and `chapter-introduction` the same 97. 0 `conref-cycle`.
- `DITA-Mini-Manual` (`35643ec`): `map_AustinMini.ditamap` 9 findings, `map_MorrisMini.ditamap` 9, both 10
  (`duplicate-id`, `duplicate-key`, `validation`). 0 `conref-cycle`.
- All counts and categories match the 2026-12-26 and 2026-12-27 records above.
- Baseline round-trip: `--update-baseline` then `--baseline` reported 0 findings and exit 0 on `docs`
  `userguide.ditamap` (409 findings in 250 entries), `userguide` `DITA/UserManual.ditamap` (97 in 42) and
  `DITA-Mini-Manual` both maps (10 in 10). None of the runs has an `unreferenced-link` finding, so the new wording for
  a target a DITAVAL removes did not occur here; a baseline recorded with the earlier wording is covered by the unit
  test in `packages/dita-check`.
- No new defect found.

## Core 1.12.0 pre-release smoke run (2027-01-01)

Status: recorded. Before tagging `@dita-viewer/core` 1.12.0, the unreleased core was built in `vs-code-dita-viewer`
(`npm run build:core`), its `dist` and `package.json` copied over `dita-tools/node_modules/@dita-viewer/core`, and
dita-tools built and verified against it (`npm run verify` green; core's own tests 1567 passing). The tools were then
run on the pinned batch-1 projects with that build (Node v22.23.4 on Windows). `npm ci` restored the published core
afterwards. Read-only tasks only; the checkouts stayed clean; outputs are under
`results/<id>/2027-01-01-unreleased-core/` outside this repository. Run by one AI agent session. This is a smoke run,
not a full acceptance round.

- `userguide` (`fbb948f`), `dita-text --map DITA/UserManual.ditamap`: 49570 blocks from 2576 topics, **0** `noText`
  (round 1: 138 on 12 `glossentry-*` keys). With `DITA/ditaval/editor-sa.ditaval`: 38073 blocks from 2118 topics,
  **0** `noText` (round 1: 98 on 4 keys). Block counts unchanged; the glossary text is filled in (e.g.
  `reusables-transforming-documents.dita:715` now reads the `glossentry-dita-ot` term). `UG-ABBREV-1` is closed.
- `docs` built work copy (`d3d6f54`), `dita-text --map userguide-book.ditamap`: 4773 blocks from 240 topics, **0**
  `undefinedKey` (round 1: 8 on `key/elementid` keyrefs). Block counts unchanged. `DOCS-KEYREF-1` is closed.
- `userguide`, `dita-check DITA/maps/glossary.ditamap`: findings inside `glossentry` topics now carry the entry's
  `glossterm` as `topicTitle` (e.g. `root-map_glossentry.dita` → "Root Map", `glossentry-wh-publishing-template.dita`
  → "Oxygen Publishing Template"); round 1 gave none. (The standalone glossary map also reports many `undefined-key`
  / `unreferenced-link` findings because it lacks the product key space and the full map context; that is expected
  for this probe, not a defect.)
- No regression in the check counts: `docs` built `userguide-book.ditamap` 75 findings (67 `duplicate-id`, 2
  `filtered-reference`, 6 `missing-navtitle`); `dita-techcomm` work copy main map + DITAVAL 51 (8 `duplicate-id`, 22
  `undefined-key`, 4 `duplicate-key`, 17 `unreferenced-link`); `userguide` `DITA/UserManual.ditamap` 97, all
  `duplicate-key` warnings (exit 0). All match the 2026-12-26 records. `dita-search chunks` on the built `docs`
  gives the same 846 chunks (225 topic, 617 section, 2 code, 2 group).
- The `conrefend` range loop has no real-project case among these projects; it is covered by core's synthetic
  fixtures (`packages/core/test`). No unexpected `conref-cycle` appeared in any real run.
- No new defect found.

## Translation QA chain on a real zh/en pair (2027-01-01)

Status: recorded. This is the real zh/en trial the exit test of phase 3 (Translation QA) in the
[architecture review](../plans/architecture-review-2026-12-31.md) asks for: "Unmatched and term findings reviewed on a
real zh/en pair, limits recorded." The chain had run on a synthetic en/zh pair (trial 1) and on the real de/en
`clever-tank` pair (trial 2) before; this is the first real zh/en pair. Run by one AI agent session, Node v22.23.4 on
Windows. No tool defect was found; no code changed.

| Side | Value |
| --- | --- |
| dita-tools | workspace build at `a523433447c9e9ba82b5cf0f2ce403dbeb267421` (`dev`, clean tree); the packages carry their released versions |
| Packages | `dita-check` 0.20.0, `dita-corpus` 0.5.0, `dita-text` 0.10.0, run from each package's `dist/cli.js` |
| `@dita-viewer/core` | 1.12.0 |
| `laelaps` | `ed66227` (0.1.0); `biconvert` from the repository `.venv` (Python 3.12.10) |
| Environment | Node v22.23.4, npm 10.9.9, win32 |
| English source | `docs` (`d3d6f54ab4b7c1755a6d67bbaf1692826d59fc0d`, DITA-OT documentation, Apache-2.0); the checkout stayed clean |

### How the pair was built

No maintained zh/en bilingual DITA project was available on this machine, so the zh side was made by translating part
of the DITA-OT documentation:

- The **Installing chapter** (`topics/installing.ditamap`) and its reuse closure: 11 topics reached by the map,
  282 text blocks per side.
- The en side copies the source topics verbatim. The zh side translates the prose and keeps the XML structure,
  attributes, `@id`s, `conref`/`conkeyref`/`keyref`/`href` references and code-like inline elements unchanged.
- The zh feed matches the en feed block for block in element and id sequence (0 mismatches, 282 = 282); every zh block
  is `zh-CN`. Line numbers differ with the Chinese text; pairing uses ids and positions, not lines.
- Subset adaptations, noted in the files: a subset root map `guide.ditamap` per side; `resources/source-files.ditamap`
  trimmed to the keys the subset uses (the full map defines about 230 topic keys), plus the
  `build-using-dita-command` keydef the full project defines in `publishing.ditamap`; the trailing mapref to
  `dita-ot-day-video-keys.ditamap` removed from `resources/external-links.ditamap`; the coderef target
  `samples/properties/docs-build-html5.properties` copied; `xml:lang="en"` changed to `zh-CN` on the two zh topics that
  declare it (otherwise their blocks are excluded by language); two linktexts that reach the prose translated
  (`semver`, `PATH`).
- `dita-command-arguments` is pulled in `resource-only`: in the full project the Parameters chapter reaches it, and
  `conref-task.dita` conkeyrefs its parml. Without it the reused text has nowhere to be reported (see limits).

### Structural baseline

`dita-check` reports the same 35 structural findings on both sides: 18 `missing-reference` errors (10 point at
`parameters-base.dita`, which is missing in the upstream repository — the same pre-existing defect the 2026-12-26
`docs` record shows; 8 are cross-chapter xref targets the subset cuts off: `using-project-files`,
`configuring-proxies`, `pdf-themes`, `extending`, 2 each), 3 `duplicate-id` errors (three topics share the topic id
`ID`, an upstream pattern) and 14 `resource-only-target` warnings. Re-verified on the self-contained copies below
(35 = 35, exit 1 before baselining). They were baselined with `--update-baseline` (24 entries per side) so the term
findings alone decide the exit code. One usage note: `--update-baseline` also reads the `dita-check.json` of the
working directory, so the baseline was recorded with a terms-free structural config; with the terms config in place
the term findings would have been baselined too.

### Results

| Step | Exit | Observed |
| --- | ---: | --- |
| `dita-check` terms, en, baselined | 0 | 46 `terminology` warnings, all `plug-in`/`plug-ins` → `plugin` (a real inconsistency of the source text); the `click on` rule has 0 hits; warnings do not block (`failOn=error`) |
| `dita-check` terms, zh, baselined | 1 | 1 `terminology` error, `缺省` → `默认` at `resources/conref-task.dita:77` — a planted probe; the rest of the translation uses `默认`; the `登陆` rule has 0 hits |
| `dita-corpus --report --fail-on-unmatched`, faithful translation | 0 | 282 pairs (21 by id, 261 by position), 0 unmatched, 0 flags; `unmatched.csv` is header only; 6 stderr warnings (3 per side) for the `parameters-base` conkeyrefs that fill in nothing, identical on both sides |
| `dita-corpus --report --fail-on-unmatched`, probe: one extra zh paragraph | 3 | 17 unmatched rows (8 source, 9 target), all `run-differs` before the anchor `dita-in-path`; the run is listed whole, the pairs after the anchor do not shift; the file was restored afterwards |
| `laelaps biconvert pairs.jsonl --to tmx --to csv --qa` | 0 | 339 units (335 HIGH, 4 MEDIUM), mean EN/ZH length ratio 2.173; TMX `srclang="en-US"`, `segtype="sentence"`, per-unit `x-dita-source`/`x-dita-target`/`x-dita-by` provenance; CSV carries the QA columns |

The pairs feed starts `{"format":"dita-pairs","version":1,"src":"en-US","tgt":"zh-CN"}`. The 282 pairs become 339 units
through sentence splitting inside each pair (never across pairs).

### Findings reviewed

- The 46 en warnings are the source documentation's own `plug-in`/`plugin` inconsistency (prose uses `plug-in`, the
  registry and commands use `plugin`). The upstream checkout is read-only here; unifying it is an upstream decision,
  not a tool fix.
- The zh error is the planted probe: a zh term rule fires on real Chinese content and blocks with exit 1.
- The 4 MEDIUM QA units are all correct translations, reviewed one by one:
  - Unit 70 (`PUNCTUATION_UNBALANCED` + `WIDTH_MIXING`): full-width Chinese quotation marks and parentheses wrap
    half-width inline code (`;`, `:`), which must stay half-width. Correct technical typography; the sentence-level
    heuristic misreads it.
  - Units 174, 178 and 299 (`TARGET_CONFLICT`): "install the plug-in" (twice in `conref-task.dita`) and "install
    plug-ins" (`plugins-installing.dita`) translate to the same Chinese `插件`. Chinese does not mark plural, so the
    identical target is correct; the conflict rule reads "slightly different sources, one target" as a conflict.
- No tool defect; no code change and no new test was needed.

### Limits and observations

- **The zh side is a fresh translation, not an independently maintained language version.** The en side is verbatim
  upstream text; this satisfies the chain trial, but pairing, terms and QA behaviour should be confirmed again on a
  project whose two languages are maintained apart.
- **Chapter subset, not full-project scale.** The 8 cross-chapter xref misses are the cut; a zh/en pair over the full
  DITA-OT docs was not run. The packages were run from the workspace build, not re-run from npm-installed tarballs.
- **A conref source must be reached by a map.** `dita-text` drops reused text silently when its source topic is not
  reached by any map — on both sides at once, so no unmatched row appears. The subset must pull
  `dita-command-arguments` in `resource-only` to keep its parml. A hidden content-loss point when cutting a chapter.
- **Empty xref link text is not in the feed** (generated text, as the manual says); with the upstream target missing
  the link text is empty anyway. Both sides agree, so pairing is unaffected, but the corpus has holes there.
- **`xml:lang` must be updated with the translation**, or the blocks are excluded by language (the manual's `language`
  rule).
- **Position pairing trust**: 261 of 282 pairs are by position; the two sides are block-for-block identical here, so
  it is safe. Reordered paragraphs without ids or numbers could still pair wrong without a flag (the known limit).
- **QA heuristics on en→zh**: `TARGET_CONFLICT` fires on plural/article neutralisation, and
  `WIDTH_MIXING`/`PUNCTUATION_UNBALANCED` on full-width punctuation around half-width inline code. Both are candidates
  for relaxed rules on technical content; nothing was changed.
- Not run: full-docs scale, `dita-mcp`, the extension side, macOS. Windows, CLI + laelaps only.

### Evidence

Outputs are outside this repository under `H:/AI/real-dita-projects/results/zh-en-ditaot-2027-01-01/`: `report.md`
(the full record, in Chinese), `artifacts/` (feeds, pairs, reports, term findings, baselines, configs, TMX/CSV, stdout
and stderr of every step) and self-contained copies `project-en/` and `project-zh/` (26 files each). The work copy is
`H:/AI/real-dita-projects/work/zh-en-ditaot-2027-01-01/`. The probe paragraph was removed after its run; the pinned
`docs` checkout stayed clean.

## Editor integration phase 4 exit test in a real VS Code window (2027-01-02)

Status: recorded. This is the exit test of phase 4 (Editor integration) in the
[architecture review](../plans/architecture-review-2026-12-31.md): "CI findings open at the right line in VS Code",
including that VS Code lists and starts the `dita-mcp` server. Run by one AI agent session on Windows, in a real
VS Code 1.151.1 window with the extension under development and the workspace-built tools. No tool or extension
defect was found; no code changed.

| Side | Value |
| --- | --- |
| Extension | VS-Code-DITA-Viewer `dev` at `c714dcd0` (1.1.0), built into `dist/`; no repository files changed |
| Packages | `dita-tools` workspace build at `06fb6ef` (`dev`): `dita-check` 0.20.0 and `dita-mcp` 0.18.0 run from each package's `dist/cli.js`, with workspace `@dita-viewer/core` 1.13.0 |
| VS Code | 1.151.1 win32-x64 (cached in `.vscode-test`), fresh profile, launched with `--disable-workspace-trust` (`workspace.isTrusted` was `true`) |
| Node.js | v26.10.0 (`C:\Program Files\nodejs\node.exe`, found on PATH by the extension) |
| Project | `H:/AI/real-dita-projects/results/zh-en-ditaot-2027-01-01/project-en`: the English side of the real zh/en pair (26 files, DITA-OT Installing chapter), with `dita-check.json` (`maps: ["guide.ditamap"]`, `terms: ["terms.en.json"]`); no `.git` above it, so the root is the project folder; unchanged by the run |

### How it was run

A temporary mocha probe inside the real VS Code extension host, the same method as the architecture review's GBK
probe; no repository files were changed. It activated the extension, set `dita-viewer.ditaCheck.path` and
`dita-viewer.ditaMcp.path` to the two package folders, executed `ditaViewer.runDitaCheck`, read the Problems
diagnostics with `vscode.languages.getDiagnostics()`, opened one finding, and compared every diagnostic with the
report of `dita-check --json --config <config> --root <project-en>` run directly. For MCP it waited for VS Code's
registry to create the server entry, started only that server through VS Code's own `workbench.mcp.startServer`
(server id `areversez.dita-viewer/dita-mcp`, `waitForLiveTools: true`), read `vscode.lm.tools`, invoked
`mcp_dita-mcp_project_diagnostics` through `vscode.lm.invokeTool`, and inspected the VS Code server log and the
spawned process.

### Results

- **Run dita-check.** The command finished in 0.56 s and put 81 diagnostics in 7 files in the Problems panel: 21
  errors, 60 warnings, 0 info (3 `duplicate-id`, 18 `missing-reference`, 14 `resource-only-target`, 46 `terminology`).
  The 81 (file, 1-based line, severity, category, message) tuples equal the CLI's `--json` report exactly
  (`match: true`; the CLI exited 1 for findings, which the command accepted as a report). Their source label was
  `dita-check 0.20.0, 11:21 AM`. The opened finding at `parameters/dita-command-arguments.dita:156` is the
  `missing-reference` error for `../parameters/parameters-base.dita`, and the line text at that line is
  `<xref keyref="parameters-base/args.input"/>.</pd>`.
- **MCP listed and started.** Before any start command, VS Code created the server's log
  `mcpServer.areversez.dita-viewerdita-mcp.log` in the window log folder, showing the extension's definition in its
  server list. Starting it through `workbench.mcp.startServer` succeeded; the log then read `Starting server dita-mcp`,
  `Connection state: Running` and `Discovered 11 tools`. `vscode.lm.tools` then contained the 11 read-only
  `mcp_dita-mcp_*` tools (`check`, `project_diagnostics`, `where_used`, `refs_of`, `unreferenced`, `map_outline`,
  `key_lookup`, `list_keys`, `rename_preview`, `links_preview`, `search`; no `rename_apply` or `links_apply`). The
  process VS Code spawned was
  `"C:\Program Files\nodejs\node.exe" H:\AI\dita-tools\packages\dita-mcp\dist\cli.js --root <project-en> --config <project-en>\dita-check.json`
  with no `--allow-write`, and the `mcp_dita-mcp_project_diagnostics` call succeeded. Only the extension's server
  (`areversez.dita-viewer/dita-mcp`) was started; the built-in `rea` server was left stopped.

### Limits and observations

- The run was driven by an extension-host probe, not by clicking the Problems panel or the MCP view; it read the
  diagnostics VS Code holds and used VS Code's own MCP registry, start command and tool list.
- Workspace trust was disabled at launch (`--disable-workspace-trust`), so `workspace.isTrusted` was true; the
  untrusted refusal paths of **Run dita-check** and the MCP provider were not exercised in this window (unit tests
  cover them).
- The tools were the workspace build, selected through `dita-viewer.ditaCheck.path` and `dita-viewer.ditaMcp.path`,
  not a package installed in the project. The global PATH copies are older (`dita-check` 0.15.0, `dita-mcp` 0.13.0)
  and were not used.
- Only the phase 4 exit criterion was re-exercised on the real project: CI findings in the Problems panel and
  offering/starting `dita-mcp`. The config DITAVAL fallback in Check for Completeness and the trust gates remain
  covered by the extension's unit tests, not re-run in this window.
- The project is the self-contained English side of the DITA-OT Installing-chapter pair, not a full upstream
  checkout. The extension work is still unreleased on the extension's `dev` branch, and no durable e2e test was added
  to the extension repository for this run.

### Evidence

Probe outputs are outside this repository under
`H:/AI/real-dita-projects/results/zh-en-ditaot-2027-01-01/editor-exit-2027-01-02/`: `summary.json` (settings,
diagnostic count, CLI comparison, tool list, process list, log excerpt), `diagnostics.json`, `cli.json`,
`mcp-server.log`, `probe-index.js` and `probe-runner.cjs`. The working copies in `project-en/` and `project-zh/` and
the temporary probe files elsewhere were left as found.
