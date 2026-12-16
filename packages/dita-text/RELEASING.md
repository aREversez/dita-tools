# Releasing dita-text

A release is a tag. `.github/workflows/release-dita-text.yml` publishes to npm when a tag `dita-text-<version>` is
pushed, with npm's OIDC trusted publishing: no npm token is stored anywhere.

`dita-text` depends on `dita-project` at an exact version. Release `dita-project` first when the version this package
asks for is not on npm yet (see `packages/dita-project/RELEASING.md`): `npm run check:pack` installs from the
registry and fails until it is.

## Every release

1. If core changed, read its CHANGELOG for the changes the feed depends on (`resolveTopicXml`: which nodes carry
   `reusedAt` and `fromKey`, and the references it lists as unresolved) and write them into the "Changed" section
   of [CHANGELOG.md](CHANGELOG.md).
2. Raise `version` in `package.json`. In `CHANGELOG.md`, rename "Unreleased" to `## <version> - <yyyy-mm-dd>`.
3. `npm run verify` from the repository root, then `npm run check:pack` in this folder (it needs the network). The
   workflow runs both again, and a published version can never be reused.
4. Commit, then tag and push the tag **by name**:

   ```
   git tag dita-text-0.1.0
   git push origin dita-text-0.1.0       # not --follow-tags: it sends only annotated tags, and this one is lightweight
   ```

The workflow refuses a tag that is not `dita-text-` and the version of `package.json`, a changelog with no dated
entry for that version, and a changelog that still has an "Unreleased" section. A rerun for a version that is
already on npm skips the publish and stays green.

## When the trusted publisher is validated

A new trusted publisher shows as pending until the first publish that goes through it succeeds, and npm expires it
if that does not happen within two days (npm's "Trusted publisher configuration expiry"). The publish step skips a
version that is already on the registry, so **pushing the tag of a version published by hand does not validate the
connection**: after a hand publish the tag is checked, the gate and the pack check run, and the publish is skipped.
The connection is validated by the first version the workflow actually publishes, which is normally the next patch.

So a first release that was published by hand leaves the connection pending. Either ship the next patch through
the workflow within the two days, or let the connection expire and create it again at the next release that has
something to publish.


## One-time setup: the first release

A trusted publisher can only be attached to a package that exists, so the first version is published by hand, and
the workflow takes over from the second.

```
npm login                               # two-factor authentication is required
npm run verify                          # from the repository root
cd packages/dita-text
npm run check:pack                      # packs, installs the tarball into an empty project and reads its text there
npm publish                             # publishConfig makes it public; prepublishOnly builds first
```

Then, on npmjs.com, open the package `dita-text`, then Settings, Trusted Publisher, GitHub Actions, and enter owner
`aREversez`, repository `dita-tools`, workflow filename `release-dita-text.yml`. It must match exactly, and the
`repository` field of `package.json` must name the same repository, or npm refuses the provenance.

Then push the tag of that first version as well (for example `dita-text-0.1.0`). The workflow finds the version on
the registry and skips the publish.
