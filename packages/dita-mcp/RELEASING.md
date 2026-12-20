# Releasing dita-mcp

A release is a tag. `.github/workflows/release-dita-mcp.yml` publishes to npm when a tag `dita-mcp-<version>` is
pushed, with npm's OIDC trusted publishing: no npm token is stored anywhere.

`dita-mcp` depends on `dita-project` at an exact version. Release `dita-project` first when the version this package
asks for is not on npm yet (see `packages/dita-project/RELEASING.md`): `npm run check:pack` installs from the
registry and fails until it is.

`dita-mcp` also depends on `dita-refactor`, at an exact version, and `dita-refactor` depends on `dita-project`: release
`dita-project`, then `dita-refactor` (see `packages/dita-refactor/RELEASING.md`), then the tools.

`dita-mcp` also depends on `dita-search` (the `search` tool), at an exact version. That package is private and at
`0.0.0` until its first release, so **`dita-mcp` cannot be released while it is**: `check:pack` installs from the
registry. Release `dita-search` first (its `RELEASING.md` has the one-time setup, since the first version is published
by hand), then set the pin here to the version that is on npm. `dita-search` depends on `dita-text`, which has to be on
npm at the version it pins, and `dita-text` on `dita-project`.

## Every release

1. If core changed, read its CHANGELOG for the tools whose answers change (where-used, unreferenced files, key
   lookup, rename edits and the check) and write it into the "Changed" section of [CHANGELOG.md](CHANGELOG.md).
2. Raise `version` in `package.json`. In `CHANGELOG.md`, rename "Unreleased" to `## <version> - <yyyy-mm-dd>`.
3. `npm run verify` from the repository root, then `npm run check:pack` in this folder (it needs the network). The
   workflow runs both again, and a published version can never be reused.
4. Commit, then tag and push the tag **by name**:

   ```
   git tag dita-mcp-0.1.0
   git push origin dita-mcp-0.1.0       # not --follow-tags: it sends only annotated tags, and this one is lightweight
   ```

The workflow refuses a tag that is not `dita-mcp-` and the version of `package.json`, a changelog with no dated
entry for that version, and a changelog that still has an "Unreleased" section. A rerun for a version that is
already on npm skips the publish and stays green.

## One-time setup: the first release

A trusted publisher can only be attached to a package that exists, so the first version is published by hand, and
the workflow takes over from the second.

```
npm login                               # two-factor authentication is required
npm run verify                          # from the repository root
cd packages/dita-mcp
npm run check:pack                      # packs, installs the tarball into an empty project, calls a tool over stdio
npm publish                             # publishConfig makes it public; prepublishOnly builds first
```

Then, on npmjs.com, open the package `dita-mcp`, then Settings, Trusted Publisher, GitHub Actions, and enter owner
`aREversez`, repository `dita-tools`, workflow filename `release-dita-mcp.yml`. It must match exactly, and the
`repository` field of `package.json` must name the same repository, or npm refuses the provenance.

Then push the tag of that first version as well (for example `dita-mcp-0.1.0`). The workflow finds the version on
the registry and skips the publish.
