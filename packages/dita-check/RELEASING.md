# Releasing dita-check

A release is a tag. `.github/workflows/release-dita-check.yml` publishes to npm when a tag `dita-check-<version>` is
pushed, with npm's OIDC trusted publishing: no npm token is stored anywhere.

`dita-check` depends on `dita-project` at an exact version. Release `dita-project` first when the version this package
asks for is not on npm yet (see `packages/dita-project/RELEASING.md`): `npm run check:pack` installs from the
registry and fails until it is.

## Every release

1. If core changed, read its CHANGELOG, especially "Output", and copy what affects what `dita-check` reports into the
   "Output" section of [CHANGELOG.md](CHANGELOG.md). Anything that changes what is reported goes in a **minor**
   release, never a patch release; the README tells users to read that entry before they upgrade.
2. Raise `version` in `package.json`. In `CHANGELOG.md`, rename "Unreleased" to `## <version> - <yyyy-mm-dd>`.
3. `npm run verify`, then `npm run check:pack` in this folder (it needs the network). The workflow runs both again, and
   a published version can never be reused.
4. Commit, then tag and push the tag **by name**:

   ```
   git tag dita-check-0.1.1
   git push origin dita-check-0.1.1       # not --follow-tags: it sends only annotated tags, and this one is lightweight
   ```

The workflow refuses a tag that is not `dita-check-` and the version of `package.json`, a changelog with no dated entry
for that version, and a changelog that still has an "Unreleased" section. A rerun for a version that is already on npm
skips the publish and stays green.

The tag is also what the GitHub Action is used by: `uses: aREversez/dita-tools/packages/dita-check@dita-check-0.1.1`.

## One-time setup: the first release

A trusted publisher can only be attached to a package that exists, so the first version is published by hand, and the
workflow takes over from the second.

```
npm login                               # two-factor authentication is required
npm run verify                          # from the repository root
cd packages/dita-check
npm run check:pack                      # packs, installs the tarball into an empty project, runs the command
npm publish                             # publishConfig makes it public; prepublishOnly builds first
```

Then, on npmjs.com, open the package `dita-check`, then Settings, Trusted Publisher, GitHub Actions, and enter owner
`aREversez`, repository `dita-tools`, workflow filename `release-dita-check.yml`. It must match exactly, and the
`repository` field of `package.json` must name the same repository, or npm refuses the provenance.

Then push the tag of that first version as well (`dita-check-0.1.0`). The workflow finds the version on the registry
and skips the publish; the tag is what the GitHub Action is referred to by.

## Not done by the workflow

- Updating the README after the first release: it says the package is not published, and that it is.
- Publishing a new version of the Action on its own: there is none; the Action is the files of the tag.
