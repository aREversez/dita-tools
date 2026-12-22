// Packs every workspace package together and runs each package's check:pack against those tarballs, so that a pin
// to a version that is not on npm yet is installed from the workspace instead of failing the check.
//
//   npm run check:pack        (from the repository root)
//
// CI runs this before a tag is pushed; the release workflows still run check:pack of a single package against the
// registry, which is what a user gets after a publish.

'use strict';

const { execFileSync, spawnSync } = require('node:child_process');
const { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { delimiter, join, resolve } = require('node:path');

const root = resolve(__dirname, '..');

/** Every package of the workspace, in order of its name. */
function workspacePackages(rootDir = root) {
  const dir = join(rootDir, 'packages');
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, 'package.json')))
    .map((entry) => ({ dir: join(dir, entry.name), manifest: JSON.parse(readFileSync(join(dir, entry.name, 'package.json'), 'utf8')) }))
    .sort((a, b) => (a.manifest.name < b.manifest.name ? -1 : a.manifest.name > b.manifest.name ? 1 : 0));
}

const DEPENDENCY_FIELDS = ['dependencies', 'optionalDependencies', 'peerDependencies'];

/** The other workspace packages this one depends on, directly or through another workspace package. */
function workspaceDependencyClosure(name, byName) {
  const found = new Set();
  const visit = (current) => {
    const manifest = byName.get(current).manifest;
    for (const field of DEPENDENCY_FIELDS) {
      for (const dependency of Object.keys(manifest[field] ?? {})) {
        if (dependency === name || found.has(dependency) || !byName.has(dependency)) continue;
        found.add(dependency);
        visit(dependency);
      }
    }
  };
  visit(name);
  return [...found].sort();
}

/**
 * Fails when a workspace package pins another workspace package at a version that is not what the workspace has.
 * npm would then install the pinned copy from the registry beside the workspace tarball, and the check would pass
 * while testing the published code instead of this workspace. Does not carry a version range: the manifests pin one.
 */
function checkWorkspacePins(byName) {
  const wrong = [];
  for (const pkg of byName.values()) {
    for (const field of DEPENDENCY_FIELDS) {
      for (const [dependency, pin] of Object.entries(pkg.manifest[field] ?? {})) {
        const workspace = byName.get(dependency);
        if (workspace === undefined || dependency === pkg.manifest.name) continue;
        if (pin !== workspace.manifest.version) {
          wrong.push(`${pkg.manifest.name} pins ${dependency} at ${pin}, but the workspace has ${workspace.manifest.version}`);
        }
      }
    }
  }
  if (wrong.length > 0) {
    throw new Error(`cannot pack the workspace together while a workspace pin differs from the workspace version:\n  ${wrong.join('\n  ')}`);
  }
}

// `npm run` exports every npm config as an npm_config_* variable, and a nested npm reads those as flags; a
// user-level allow-scripts then fails the install of the throwaway project. It is its own project: drop them.
const env = { ...process.env };
for (const key of Object.keys(env)) {
  if (/^npm_config_(allow_scripts|dangerously_allow_all_scripts)$/i.test(key)) delete env[key];
}
// npm is a .cmd shim on Windows; when started by `npm run`, npm says where its own script is.
const npm = (args, cwd) =>
  process.env.npm_execpath && process.env.npm_execpath.endsWith('.js')
    ? execFileSync(process.execPath, [process.env.npm_execpath, ...args], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    : execFileSync('npm', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });

function main() {
  const packages = workspacePackages();
  const byName = new Map(packages.map((pkg) => [pkg.manifest.name, pkg]));
  try {
    checkWorkspacePins(byName);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
  const work = mkdtempSync(join(tmpdir(), 'dita-workspace-packs-'));
  const failed = [];
  try {
    npm(['run', 'build'], root);
    const tarballs = new Map();
    for (const pkg of packages) {
      // npm 11 and earlier answer with an array; npm 12 answers with an object keyed by package name.
      const packedJson = JSON.parse(npm(['pack', '--json', '--pack-destination', work], pkg.dir));
      const packed = Array.isArray(packedJson) ? packedJson[0] : Object.values(packedJson)[0];
      tarballs.set(pkg.manifest.name, join(work, packed.filename));
      console.log(`${pkg.manifest.name}: ${packed.filename}, ${packed.files.length} files, ${Math.round(packed.size / 1024)} KB packed`);
    }
    for (const pkg of packages) {
      const dependencyTarballs = workspaceDependencyClosure(pkg.manifest.name, byName).map((name) => tarballs.get(name));
      const childEnv = { ...env, DITA_CHECK_PACK_WITH: dependencyTarballs.join(delimiter) };
      const script = join(pkg.dir, 'scripts', 'check-pack.cjs');
      console.log(`\n== ${pkg.manifest.name}: check:pack with ${dependencyTarballs.length === 0 ? 'the registry dependencies' : `workspace tarballs of ${workspaceDependencyClosure(pkg.manifest.name, byName).join(', ')}`}`);
      const check = spawnSync(process.execPath, [script], { cwd: pkg.dir, env: childEnv, stdio: 'inherit' });
      if (check.status !== 0) failed.push(pkg.manifest.name);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  if (failed.length > 0) {
    console.error(`\n${failed.length} package(s) failed their pack check: ${failed.join(', ')}`);
    process.exit(1);
  }
  console.log('\nall workspace packages pass their pack check from the workspace tarballs');
}

if (require.main === module) main();

module.exports = { checkWorkspacePins, workspaceDependencyClosure, workspacePackages };
