# External real-project acceptance — projects and coverage

Phase 1 precheck, 2026-12-26, written against `dev` at `3ace5f9`. Machine-readable manifest:
[projects.json](../../tests/external/projects.json). Process spec:
[external-acceptance-plan.md](../plans/external-acceptance-plan.md).

This document records static facts about pinned checkouts: maps, topics, features, licenses, hazards and the
proposed applicability of each package. Phase 2 results are in
[external-test-results.md](external-test-results.md).

## Method and limits

- Eight local clones under `<suite>/projects/`. All are full clones, clean (`git status --porcelain` empty) and
  pinned to the commit below.
- Counts exclude generated directories (`out`, `temp`, `target`, `dist`, `node_modules`, `build`). DITA source means
  `.dita`, `.ditamap`, `.bookmap`, and `.xml` whose first element is a DITA topic or map type. Where a project tracks
  generated output, that is noted.
- Feature counts are regular-expression counts over DITA source files (`keydef`, `keyref`, `conref`, `conkeyref`,
  `ditavalref`). They show presence and rough size, not correctness or reachability from a map.
- No DITA source file failed strict UTF-8 decoding, no symlink was found and no path exceeded 260 characters in any
  project. Only `BTS-Manual` has non-ASCII file names (9, umlauts in source images and generated output).
- Full inventory per project: `<suite>/results/<id>/2026-12-26/inventory.json` (outside this repository).

## Inventory

| Id | Commit | Branch | License | Source files | Maps | Topics | DITAVAL | keydef / keyref | conref / conkeyref | Bookmap-root maps | Total size |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `BTS-Manual` | `c869a7e` | `master` | none found | 172 | 1 | 171 | 0 | 0 / 0 | 0 / 0 | 0 | 90.8 MB |
| `DITA-Mini-Manual` | `35643ec` | `master` | GPL-3.0 | 88 | 5 | 83 | 0 | 7 / 12 | 13 / 16 | 0 | 37.3 MB |
| `demo-project` | `1557705` | `master` | none found | 471 | 101 | 370 | 22 | 1233 / 752 | 110 / 0 | 0 | 93.9 MB |
| `dita-projects` | `3131386` | `master` | CC BY-NC-SA 4.0 | 93 | 27 | 66 | 3 | 91 / 147 | 8 / 3 | 0 | 3.5 MB |
| `dita-techcomm` | `e4dca2a` | `DITA-2.0` | OASIS IPR | 344 | 73 | 271 | 1 | 332 / 1278 | 5 / 255 | 15 | 3.5 MB |
| `dita-test-cases` | `b4ec0f4` | `master` | Apache-2.0 | 796 | 59 | 737 | 14 | 623 / 1199 | 10 / 9 | 0 | 0.7 MB |
| `docs` | `d3d6f54` | `develop` | Apache-2.0 | 325 | 57 | 268 | 6 | 526 / 1359 | 200 / 361 | 1 | 3.3 MB |
| `userguide` | `fbb948f` | `master` | proprietary (Syncro Soft) | 3317 | 69 | 3248 | 22 | 265 / 6324 | 20 / 5056 | 4 | 74.8 MB |

`docs` is `dita-ot/docs`; `userguide` is `oxygenxml/userguide`.

### Project notes

- **`BTS-Manual`** — root is the repository root, entry map `BTS.ditamap` (155 topicrefs). Plain manual with no keys,
  conref, DITAVAL, bookmap or `xml:lang`. 1066 generated files under `out/` and `temp/` are tracked. No license file
  found.
- **`DITA-Mini-Manual`** — root is the repository root, entry map `map_MiniOwnerManual.ditamap`.
  `map_AustinMini.ditamap` and `map_MorrisMini.ditamap` mapref it and override `keydef brand`; the project also has
  `conkeyref` and `glossref`. 36 conditional attributes but no DITAVAL file ships with it.
- **`demo-project`** — root is a variant directory. Seven variants: `clever-tank` (German), `clever-tank-en` (English
  draft), `clever-tank-en-one`, `clever-tank-en-two`, `clever-tank-en-three`, `clever-tank-en-scopes`,
  `clever-tank-en-redesign`. 368 of 370 topics use the `.xml` extension; 101 maps include keymaps and section maps;
  2521 generated files under each variant's `out/` are tracked. DITAVALs (22) are selected per product and not
  referenced from maps. **Bilingual pair:** `clever-tank` and `clever-tank-en` share 63 identical relative source paths
  (maps `clever-tank/clevertank.ditamap` and `clever-tank-en/clevertank.ditamap`, `de-DE` / `en-US`).
- **`dita-projects`** — DITA root is `trello/en`, with eight maps from simple to complex (`trello-simple`,
  `trello-simple-reltable`, `trello-submaps`, `trello-conrefs`, `trello-filtering`, `trello-glosskeys`,
  `trello-local-keys`, `trello`). Three DITAVALs in `trello/en/ditavals/` are not referenced from maps. `basex/` is a
  separate BaseX/XQuery sample, not part of the DITA project.
- **`dita-techcomm`** — root is the repository root, main map
  `specification/dita-2.0-technical-content-specification.ditamap` (bookmap) plus 14 `review-*.ditamap` bookmap
  variants. DITAVAL: `specification/resources/DITA2.0-tc-spec.ditaval`. **Submodule `specification/baseSpec`
  (https://github.com/oasis-tcs/dita.git at `1d6a5bc4bb526fc579f96f8dd20e7dc4382591c3`) is declared but not
  initialized**, and the main map maprefs `baseSpec` maps. Phase 2 uses a prepared work copy
  (`work/dita-techcomm/2026-12-26/`) with the submodule checked out at that commit; the read-only checkout stays
  untouched. Build files under `.github/`; eight `catalog.xml` files under `.github/resources/` and `doctypes/`.
- **`dita-test-cases`** — stress test: informal DITA test-case collection; some edge or broken constructs are
  deliberate, so findings must be checked against intent before being called defects. 59 maps in feature directories,
  entry `test-case-catalog.ditamap`; 4 maps use `ditavalref` (18 references).
- **`docs`** — root is the repository root; entry maps `userguide.ditamap`, `userguide-book.ditamap` (bookmap) and
  `site.ditamap`. Six DITAVALs in `resources/`; 13 maps reference DITAVALs via `ditavalref`. Used earlier for the
  terminology check step 0 (`userguide.ditamap`). Build: `build.gradle`, `gradlew`, `DITA-OT_docs.xpr`. The build
  generates topics the maps reference: `topics/error-messages.xml`, `extension-points/all-extension-points.dita`,
  `extension-points/extension-points-in-*.dita`, `parameters/all-parameters.dita` and
  `parameters/parameters-*.dita` (listed in `.gitignore`; recorded from the round-1 results on 2026-12-27).
- **`userguide`** — root is the repository root; main map `DITA/UserManual.ditamap` (bookmap), plus add-ons,
  `DITA-cf/content-fusion.ditamap` (bookmap), its French translation and the styleguide. Nineteen DITAVALs in
  `DITA/ditaval/` are selected per publication and not referenced from maps. **Bilingual pair:** `DITA-cf` (en) and
  `DITA-cf/i18n/fusion-cloud/fr-FR` (fr-FR); 143 of 144 French topic paths match English paths, and the English side
  has 184 topics including shared reusables. 122 generated files tracked under `.contentfusion/templates/Template-12/out`.
  Proprietary license: raw output stays outside the repository.

## Applicability matrix

Package-level applicability; every project runs only the tasks marked `applicable` in
[projects.json](../../tests/external/projects.json).

| Project | dita-project | dita-check | dita-text | dita-search | dita-mcp | dita-fix | dita-refactor | dita-corpus |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `BTS-Manual` | applicable | applicable | applicable | applicable | applicable | applicable | applicable | not-applicable (single language) |
| `DITA-Mini-Manual` | applicable | applicable | applicable | applicable | applicable | applicable | applicable | not-applicable (single language) |
| `demo-project` | applicable | applicable | applicable | applicable | applicable | applicable | applicable | applicable |
| `dita-projects` | applicable | applicable | applicable | applicable | applicable | applicable | applicable | not-applicable (single language) |
| `dita-techcomm` | applicable | applicable | applicable | applicable | applicable | applicable | applicable | not-applicable (single language) |
| `dita-test-cases` | applicable | applicable | applicable | applicable | applicable | applicable | applicable | not-applicable (single language) |
| `docs` | applicable | applicable | applicable | applicable | applicable | applicable | applicable | not-applicable (single language) |
| `userguide` | applicable | applicable | applicable | applicable | applicable | applicable | applicable | applicable |

`dita-project` and `dita-refactor` have no `bin`: they are covered through `dita-check`, `dita-text`, `dita-fix` and
`dita-mcp`. No package column is `unknown`.

### Feature coverage per task

Package applicability is broad, but the features a task can prove are not:

| Feature / task | Projects that can prove it | Not applicable |
| --- | --- | --- |
| Keys and key resolution (`key_lookup`, key checks) | all except `BTS-Manual` | `BTS-Manual` (0 keys) |
| Conref and conkeyref | all except `BTS-Manual` | `BTS-Manual` |
| DITAVAL profiling (`--ditaval`) | `demo-project`, `dita-projects`, `dita-techcomm`, `dita-test-cases`, `docs`, `userguide` | `BTS-Manual`, `DITA-Mini-Manual` (no DITAVAL file) |
| DITAVAL referenced from maps (`ditavalref`) | `dita-test-cases`, `docs` | the other six |
| Bookmap and publication titles (`topicTitle`) | `dita-techcomm`, `docs`, `userguide` | the other five |
| Bilingual pairing (`dita-corpus`) | `demo-project`, `userguide` | the other six |
| Terminology check with the project's own rule list | none | all eight: no project ships a terminology rule file or `dita-check.json` |
| Baseline and orphan checks | none ships `dita-check.json` | a baseline can still be created under `results/` for seeded-defect tests |

## First batch (confirmed 2026-12-26)

The maintainer confirmed batch 1 as `dita-techcomm`, `docs` and `userguide`; these are the entries with `batch: 1` in
[projects.json](../../tests/external/projects.json).

| Project | What it covers | Why in the first batch | Caveat |
| --- | --- | --- | --- |
| `dita-techcomm` | Bookmap + keys + conkeyref + one DITAVAL; OASIS 2.0 specification | Small, real standards project; closes `topicTitle` and key/conkeyref checks | Submodule `specification/baseSpec` must be present; runs from a work copy with the submodule initialized (original checkout untouched) |
| `docs` (`dita-ot/docs`) | Bookmap + keys + conkeyref + `ditavalref` branch filtering + 6 DITAVALs; 268 topics | Medium size, Apache-2.0, published docs and a DITA-OT build; already used for the terminology step 0 | DITAVALs are per map or config, `--ditaval` takes one map |
| `userguide` (`oxygenxml/userguide`) | Scale (3248 topics, 74.8 MB) + bookmap + keys + 22 DITAVALs + conkeyref; bilingual en/fr pair | Largest real project; covers scale, search and `dita-corpus` | Proprietary license; slowest run; DITAVALs not map-referenced |

`demo-project` remains the strongest alternate or fourth project: much smaller than `userguide`, with a clean
German/English pair (63/63 paths), seven variants, keys and DITAVALs. The original proposal named
`axxepta/dita-projects` instead of `dita-ot/docs`; that project has no bookmap but has multiple map complexity levels and
three DITAVALs.

## Starting points for phase 2 (read-only first)

Commands are confirmed against each tool's `--help` in phase 2; `--root` is always passed and all outputs go under
`<suite>/results/`.

| Project | Root | Map | DITAVAL |
| --- | --- | --- | --- |
| `dita-techcomm` | `.` | `specification/dita-2.0-technical-content-specification.ditamap` | `specification/resources/DITA2.0-tc-spec.ditaval` |
| `docs` | `.` | `userguide-book.ditamap` (bookmap) or `userguide.ditamap` | `resources/html.ditaval`, `resources/pdf.ditaval`, ...; maps also use `ditavalref` |
| `userguide` | `.` | `DITA/UserManual.ditamap` (bookmap) | one of `DITA/ditaval/*.ditaval`, chosen per publication |

`dita-techcomm` runs from the prepared work copy `work/dita-techcomm/2026-12-26/` (same commit `e4dca2a`, submodule
`specification/baseSpec` at `1d6a5bc4bb526fc579f96f8dd20e7dc4382591c3`), because the read-only checkout must not be
modified; `docs` and `userguide` run from their read-only checkouts.

## Open items for the maintainer

1. Which project is known well enough to check `project_diagnostics` by hand? Settled on 2026-12-27: the check is
   done by objective cross-checks of the project files and of `dita-check` findings (see
   [external-test-results.md](external-test-results.md)).
2. Decide where process docs live (`docs/testing/` English as written, or `docs/maintainer/` Chinese) and whether to
   link this from the roadmap's `Now` item (plan section 11, items 3 and 4).
