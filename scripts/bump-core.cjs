#!/usr/bin/env node
'use strict';

// Moves every package of the workspace to one release of @dita-viewer/core.
//
// The packages pin the library to an exact version (no ^ or ~), so that what a package was tested with is what it is
// published with. The price is that a release of core means one edit in each package.json and a lockfile that has to
// follow. This script does those edits and nothing else: the pins stay exact, and the lockfile is brought up to date
// by npm itself (never by hand, because the entry for the library carries a resolved URL and an integrity hash).
//
//   npm run bump-core -- 1.6.0              rewrite the pins, then update package-lock.json
//   npm run bump-core -- 1.6.0 --dry-run    only print what would change
//   npm run bump-core -- 1.6.0 --no-lock    rewrite the pins, leave the lockfile (e.g. when offline)

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CORE = '@dita-viewer/core';
const SECTIONS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];

// An exact release, with an optional pre-release or build part. A range such as ^1.6.0 is refused on purpose.
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

/**
 * Rewrites the pin of core in the text of one package.json.
 * The text is edited, not parsed and printed again, so the formatting of the file stays as it is and the diff is
 * the version and nothing else.
 * Returns the new text and the pins that were found: [{ section, from, to }].
 */
function rewritePins(text, version) {
  const changes = [];
  let section = null;
  const lines = text.split('\n');
  const out = lines.map((line) => {
    // A section starts at a 2-space-indented key whose value is an object, e.g.  "dependencies": {
    const start = /^ {2}"([^"]+)":\s*\{/.exec(line);
    if (start) section = start[1];
    else if (/^ {2}\}/.test(line)) section = null;
    if (!section || !SECTIONS.includes(section)) return line;
    const pin = new RegExp(`^(\\s*"${CORE.replace('/', '\\/')}":\\s*")([^"]*)(")`).exec(line);
    if (!pin) return line;
    const from = pin[2];
    if (from !== version) changes.push({ section, from, to: version });
    return line.replace(pin[0], `${pin[1]}${version}${pin[3]}`);
  });
  return { text: out.join('\n'), changes };
}

/** The package.json files of the workspaces, from the "workspaces" globs of the root (only "dir/*" is supported). */
function workspaceManifests(root) {
  const rootManifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const found = [];
  for (const glob of rootManifest.workspaces || []) {
    if (!glob.endsWith('/*')) throw new Error(`unsupported workspace pattern "${glob}": only "dir/*" is understood`);
    const base = path.join(root, glob.slice(0, -2));
    for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
      const file = path.join(base, entry.name, 'package.json');
      if (entry.isDirectory() && fs.existsSync(file)) found.push(file);
    }
  }
  return found.sort();
}

/**
 * Removes the entries of core from package-lock.json (the hoisted one and any nested under a package).
 * Why: left in place, npm keeps the old placement and, once the versions differ from the lock, writes the new release
 * nested under every package instead of hoisted to the root, which turns a small change into a noisy one and is not
 * what a fresh install would produce. With the entries gone, npm resolves the library as if for the first time (the
 * resolved URL and the integrity hash come from the registry) and every other entry of the lockfile is kept.
 * Returns the keys that were removed. The file is written back as npm writes it: 2 spaces and a final newline.
 */
function dropCoreLockEntries(root) {
  const file = path.join(root, 'package-lock.json');
  if (!fs.existsSync(file)) return [];
  const lock = JSON.parse(fs.readFileSync(file, 'utf8'));
  const removed = Object.keys(lock.packages || {}).filter((key) => key === `node_modules/${CORE}` || key.endsWith(`/node_modules/${CORE}`));
  if (removed.length === 0) return [];
  for (const key of removed) delete lock.packages[key];
  fs.writeFileSync(file, `${JSON.stringify(lock, null, 2)}\n`);
  return removed;
}

/**
 * Applies the version to every workspace. With dryRun nothing is written.
 * Returns [{ file, changes }] for the packages that depend on core, changed or not.
 */
function bump(root, version, { dryRun = false } = {}) {
  if (!EXACT_VERSION.test(version)) {
    throw new Error(`"${version}" is not an exact version (the pins are exact on purpose: give e.g. 1.6.0, not ^1.6.0)`);
  }
  const report = [];
  for (const file of workspaceManifests(root)) {
    const before = fs.readFileSync(file, 'utf8');
    const { text, changes } = rewritePins(before, version);
    const pinned = JSON.parse(before);
    const uses = SECTIONS.some((s) => pinned[s] && pinned[s][CORE] !== undefined);
    if (!uses) continue;
    if (text !== before && !dryRun) fs.writeFileSync(file, text);
    report.push({ file: path.relative(root, file), changes });
  }
  return report;
}

function main(argv) {
  const args = argv.filter((a) => !a.startsWith('--'));
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const unknown = [...flags].filter((f) => !['--dry-run', '--no-lock'].includes(f));
  if (args.length !== 1 || unknown.length) {
    console.error(`usage: npm run bump-core -- <version> [--dry-run] [--no-lock]${unknown.length ? `\nunknown option: ${unknown.join(', ')}` : ''}`);
    return 2;
  }
  const root = path.resolve(__dirname, '..');
  const version = args[0];
  const dryRun = flags.has('--dry-run');

  let report;
  try {
    report = bump(root, version, { dryRun });
  } catch (err) {
    console.error(err.message);
    return 2;
  }

  let changed = 0;
  for (const { file, changes } of report) {
    if (changes.length === 0) console.log(`  ${file}: already ${version}`);
    for (const c of changes) {
      changed++;
      console.log(`  ${file}: ${CORE} ${c.from} -> ${c.to} (${c.section})`);
    }
  }
  console.log(`${dryRun ? 'would change' : 'changed'} ${changed} pin(s) in ${report.length} package(s)`);
  if (dryRun || flags.has('--no-lock')) return 0;

  // The lockfile follows the manifests. The old entries of core are dropped first (see dropCoreLockEntries).
  // --package-lock-only edits just the lockfile (no node_modules are touched),
  // and --ignore-scripts keeps the run to that. npm fetches the metadata of the release, which is how the resolved URL
  // and the integrity hash get into the file; a version that does not exist fails here, before anything is committed.
  dropCoreLockEntries(root);
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const res = spawnSync(npm, ['install', '--package-lock-only', '--ignore-scripts'], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    console.error(`npm could not update package-lock.json (is ${CORE}@${version} published?). The package.json files were already rewritten: git checkout -- packages/*/package.json to undo.`);
    return 1;
  }
  console.log('package-lock.json updated. Next: npm run verify');
  return 0;
}

module.exports = { rewritePins, bump, workspaceManifests, dropCoreLockEntries, EXACT_VERSION };

if (require.main === module) process.exit(main(process.argv.slice(2)));
