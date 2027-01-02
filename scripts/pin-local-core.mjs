// Point every package's exact @dita-viewer/core pin at a local tarball, for the cross-repository parity job
// (.github/workflows/parity.yml). An npm `overrides` entry does not do this: the pins are direct dependencies
// of the workspaces, so npm keeps the pinned registry version, or fails with ETARGET when it is not published.
// The job throws its checkout away; do not commit what this writes.
//
// Usage (from the repository root):
//   node scripts/pin-local-core.mjs <path-to-core-tarball>

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const CORE = '@dita-viewer/core';
// The sections in which a package can pin core, as bump-core.cjs counts them.
const SECTIONS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];

const tarball = process.argv[2] === undefined ? undefined : resolve(process.argv[2]);
if (tarball === undefined || !existsSync(tarball)) {
  console.error('usage: node scripts/pin-local-core.mjs <path-to-core-tarball>');
  process.exit(2);
}

let pinned = 0;
for (const name of readdirSync('packages')) {
  const file = join('packages', name, 'package.json');
  if (!existsSync(file)) continue;
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  let changed = false;
  for (const section of SECTIONS) {
    if (manifest[section]?.[CORE] === undefined) continue;
    manifest[section][CORE] = `file:${tarball}`;
    changed = true;
  }
  if (!changed) continue;
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  pinned += 1;
}
if (pinned === 0) {
  console.error('no package depends on @dita-viewer/core: nothing was pinned');
  process.exit(2);
}
console.log(`pinned ${pinned} packages to ${tarball}`);
