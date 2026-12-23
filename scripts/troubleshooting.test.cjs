'use strict';

// The Troubleshooting table of a README quotes messages so that a reader can search for the one on the screen. A
// reworded message would leave the row pointing at nothing, so every quoted one must still be in the code that the
// package runs: its own sources, those of the workspace packages it depends on, and @dita-viewer/core.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { workspaceDependencyClosure, workspacePackages } = require('./check-pack.cjs');

const root = path.resolve(__dirname, '..');

const sources = (dir, extension) =>
  fs
    .readdirSync(dir, { recursive: true })
    .filter((file) => file.endsWith(extension))
    .map((file) => fs.readFileSync(path.join(dir, file), 'utf8'))
    .join('\n');

/** The messages a table quotes: the first cell of a row, when the whole cell is one code span. */
function quoted(readme) {
  const section = readme.split(/^## Troubleshooting\r?$/m)[1];
  if (section === undefined) return [];
  return [...section.split(/^## /m)[0].matchAll(/^\| `([^`]+)` \|/gm)].map((match) => match[1]);
}

test('every message a Troubleshooting table quotes is in the code of that package', () => {
  const packages = workspacePackages(root);
  const byName = new Map(packages.map((pkg) => [pkg.manifest.name, pkg]));
  const core = sources(path.dirname(require.resolve('@dita-viewer/core', { paths: [root] })), '.js');
  let checked = 0;
  for (const pkg of packages) {
    const messages = quoted(fs.readFileSync(path.join(pkg.dir, 'README.md'), 'utf8'));
    if (messages.length === 0) continue;
    const names = [pkg.manifest.name, ...workspaceDependencyClosure(pkg.manifest.name, byName)];
    const code = [core, ...names.map((name) => sources(path.join(byName.get(name).dir, 'src'), '.ts'))].join('\n');
    for (const message of messages) {
      assert.ok(code.includes(message), `${pkg.manifest.name}: the README quotes "${message}", which the code does not say`);
      checked += 1;
    }
  }
  assert.ok(checked > 0, 'no table was found');
});
