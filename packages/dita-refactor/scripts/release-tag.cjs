// What stops "dita-refactor-0.1.1" shipping 0.1.0, or a release with no notes: the release workflow runs this before
// it publishes. `npm run verify` cannot know the tag.
//
//   node scripts/release-tag.cjs [<package folder>]      (the tag is GITHUB_REF_NAME)
//
// The version of package.json must be the one in the tag, and CHANGELOG.md must have a dated entry for it and no
// "Unreleased" section left, whose notes would otherwise be published without a version.

const { readFileSync } = require('node:fs');
const { join, resolve } = require('node:path');

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What is wrong with a release of `version` from the tag `tag`, as sentences; empty when nothing is. */
function problems(tag, version, changelog) {
  const found = [];
  const expected = `dita-refactor-${version}`;
  if (tag !== expected) {
    found.push(`Tag ${tag} does not match the version ${version} in packages/dita-refactor/package.json (expected ${expected})`);
  }
  if (!new RegExp(`^## ${escapeRegExp(version)} - \\d{4}-\\d{2}-\\d{2}$`, 'm').test(changelog)) {
    found.push(`CHANGELOG.md has no entry for ${version} of the form "## ${version} - <yyyy-mm-dd>"`);
  }
  if (/^## Unreleased\b/m.test(changelog)) {
    found.push('CHANGELOG.md still has an "Unreleased" section: move it under the version');
  }
  return found;
}

function main() {
  const dir = resolve(process.argv[2] || join(__dirname, '..'));
  const tag = process.env.GITHUB_REF_NAME;
  if (!tag) {
    console.error('GITHUB_REF_NAME is not set: this runs for a pushed tag');
    return 1;
  }
  const version = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version;
  const found = problems(tag, version, readFileSync(join(dir, 'CHANGELOG.md'), 'utf8'));
  for (const p of found) console.error(p);
  return found.length === 0 ? 0 : 1;
}

if (require.main === module) process.exitCode = main();
module.exports = { problems };
