// What must, and must not, be in the tarball of dita-refactor. Pure, so that a test can hold the rules to account;
// check-pack.cjs applies them to a real `npm pack`.

const REQUIRED = ['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md'];

// Anything that is for developing the package, not for using it. The compiled code and its type declarations are
// what other packages import, so unlike a command's tarball, `dist/*.d.ts` belongs in it.
const FORBIDDEN = [
  /^src\//,
  /^test\//,
  /^fixtures\//,
  /^dist-test\//,
  /^scripts\//,
  /\.map$/,
  /^tsconfig/,
  /^\.mocharc/,
];

/** What is wrong with the files of a packed tarball, as sentences; empty when nothing is. */
function problems(files, manifest) {
  const found = [];
  const entries = [manifest.main, manifest.types].filter(Boolean).map((p) => p.replace(/^\.\//, ''));
  for (const required of [...REQUIRED, ...entries]) {
    if (!files.includes(required)) found.push(`${required} is missing from the tarball`);
  }
  for (const file of files) {
    if (FORBIDDEN.some((re) => re.test(file))) found.push(`${file} must not be in the tarball`);
  }
  return found;
}

module.exports = { problems, REQUIRED, FORBIDDEN };
