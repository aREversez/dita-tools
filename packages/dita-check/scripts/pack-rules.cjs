// What must, and must not, be in the tarball of dita-check. Pure, so that a test can hold the rules to account;
// check-pack.cjs applies them to a real `npm pack`.

const REQUIRED = ['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md'];

// Anything that is for developing the package or for the GitHub Action, not for running the command. The action
// is used from the repository, by a ref, and not from npm.
const FORBIDDEN = [
  /^src\//,
  /^test\//,
  /^fixtures\//,
  /^dist-test\//,
  /^scripts\//,
  /^action\//,
  /^action\.yml$/,
  /\.map$/,
  /^tsconfig/,
  /^\.mocharc/,
];

/** What is wrong with the files of a packed tarball, as sentences; empty when nothing is. */
function problems(files, manifest) {
  const found = [];
  const bins = Object.values(manifest.bin || {}).map((p) => p.replace(/^\.\//, ''));
  for (const required of [...REQUIRED, ...bins]) {
    if (!files.includes(required)) found.push(`${required} is missing from the tarball`);
  }
  for (const file of files) {
    if (FORBIDDEN.some((re) => re.test(file))) found.push(`${file} must not be in the tarball`);
  }
  return found;
}

module.exports = { problems, REQUIRED, FORBIDDEN };
