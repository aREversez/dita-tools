# Releasing dita-search

A release is a tag. `.github/workflows/release-dita-search.yml` publishes to npm when a tag `dita-search-<version>` is
pushed, with npm's OIDC trusted publishing: no npm token is stored anywhere.

`dita-search` depends on `dita-text` at an exact version, and on its library entry (`buildBlocks`, `resolveScope`), and on
`@dita-viewer/core` for the config reader. When a release of `dita-search` needs a newer `dita-text`, release `dita-text`
first (see `packages/dita-text/RELEASING.md`), then move the pin here. `npm run check:pack` installs from the registry and
fails until the pinned version of `dita-text` is on npm.

The package is `private` until its first release, so that nothing can publish it by accident.

## Every release

1. Raise `version` in `package.json`, and in `dependencies` set `dita-text` to the version that is on npm and has the
   entry. In `CHANGELOG.md`, rename "Unreleased" to `## <version> - <yyyy-mm-dd>`.
2. `npm run verify` from the repository root, then `npm run check:pack` in this folder (it needs the network). The
   workflow runs both again, and a published version can never be reused.
3. Commit, then tag and push the tag **by name**:

   ```
   git tag dita-search-0.1.0
   git push origin dita-search-0.1.0       # not --follow-tags: it sends only annotated tags, and this one is lightweight
   ```

The workflow refuses a tag that is not `dita-search-` and the version of `package.json`, a changelog with no dated
entry for that version, and a changelog that still has an "Unreleased" section. A rerun for a version that is already
on npm skips the publish and stays green.

**What changes what the command says or writes is a minor release**, and so is a change to the saved index or to the
JSON of a hit that a reader has to know about. The saved index only changes with a new `version` in its format record.

## Trying the package before `dita-text` is on npm

`check:pack` can install a local tarball of `dita-text` beside the one of this package:

```
(cd ../dita-text && npm run build && npm pack --pack-destination /tmp/dita-text-pack)
DITA_SEARCH_CHECK_PACK_WITH=/tmp/dita-text-pack/dita-text-<version>.tgz npm run check:pack
```

The delimiter between several paths is `;` on Windows and `:` elsewhere. The release workflow never sets it, so a
release still needs `dita-text` on the registry.

## One-time setup: the first release

A trusted publisher can only be attached to a package that exists, so the first version is published by hand, and the
workflow takes over from the second. Remove `"private": true` from `package.json` first.

```
npm login                               # two-factor authentication is required
npm run verify                          # from the repository root
cd packages/dita-search
npm run check:pack                      # packs, installs the tarball into an empty project and searches a small project there
npm publish                             # publishConfig makes it public; prepublishOnly builds first
```

Then, on npmjs.com, open the package `dita-search`, then Settings, Trusted Publisher, GitHub Actions, and enter owner
`aREversez`, repository `dita-tools`, workflow filename `release-dita-search.yml`. It must match exactly, and the
`repository` field of `package.json` must name the same repository, or npm refuses the provenance.

Then push the tag of that first version as well (for example `dita-search-0.1.0`). The workflow finds the version on
the registry and skips the publish.

A new trusted publisher shows as pending until the first publish that goes through it succeeds, and npm expires it if
that does not happen within two days. Pushing the tag of a version published by hand does not validate the connection
(the publish is skipped), so ship the next patch through the workflow within the two days, or create the connection
again at the next release that has something to publish.
