# Releasing dita-refactor

A release is a tag. `.github/workflows/release-dita-refactor.yml` publishes to npm when a tag `dita-refactor-<version>`
is pushed, with npm's OIDC trusted publishing: no npm token is stored anywhere.

`dita-refactor` depends on `dita-project` at an exact version. Release `dita-project` first when the version this
package asks for is not on npm yet (see `packages/dita-project/RELEASING.md`): `npm run check:pack` installs from the
registry and fails until it is.

`dita-refactor` is released **before** the tools that ask for the new version. `dita-fix` and `dita-mcp` depend on it
at an exact version, so a tool cannot be packed and installed (`npm run check:pack` there) until the version it asks
for is on npm. The order of a first release is `dita-project`, `dita-refactor`, then the tools.

## Every release

1. Raise `version` in `package.json`. In `CHANGELOG.md`, rename "Unreleased" to `## <version> - <yyyy-mm-dd>`. What
   changes what a tool reports, says or writes goes in a **minor** release, never a patch release.
2. `npm run verify` from the repository root, then `npm run check:pack` in this folder (it needs the network). The
   workflow runs both again, and a published version can never be reused.
3. Commit, then tag and push the tag **by name**:

   ```
   git tag dita-refactor-0.1.0
   git push origin dita-refactor-0.1.0   # not --follow-tags: it sends only annotated tags, and this one is lightweight
   ```
4. Then, in each tool that should take it: raise `dita-refactor` in its `package.json` (and so in the lock file, with
   `npm install` at the repository root), write the change in its CHANGELOG, and release the tool as its own
   RELEASING.md says.

The workflow refuses a tag that is not `dita-refactor-` and the version of `package.json`, a changelog with no dated
entry for that version, and a changelog that still has an "Unreleased" section. A rerun for a version that is
already on npm skips the publish and stays green.

## One-time setup: the first release

A trusted publisher can only be attached to a package that exists, so the first version is published by hand, and
the workflow takes over from the second. This is the maintainer's step; the repository does not do it.

```
npm login                               # two-factor authentication is required
npm run verify                          # from the repository root
cd packages/dita-refactor
npm run check:pack                      # packs, installs the tarball into an empty project and uses it there
npm publish                             # publishConfig makes it public; prepublishOnly builds first
```

Then, on npmjs.com, open the package `dita-refactor`, then Settings, Trusted Publisher, GitHub Actions, and enter
owner `aREversez`, repository `dita-tools`, workflow filename `release-dita-refactor.yml`. It must match exactly, and
the `repository` field of `package.json` must name the same repository, or npm refuses the provenance.

Then push the tag of that first version as well (`dita-refactor-0.1.0`). The workflow finds the version on the
registry and skips the publish. A new trusted publisher shows as pending until a publish that goes through it
succeeds, and npm expires it after two days, so a first release published by hand leaves the connection pending
until the next version is published by the workflow (see `packages/dita-fix/RELEASING.md`).
