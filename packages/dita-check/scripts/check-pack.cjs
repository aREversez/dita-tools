// Before publishing dita-check: pack it, check what is in the tarball, install the tarball into an empty project
// and run the installed command the way a user would.
//
//   npm run check:pack        (from packages/dita-check)
//
// Not part of `verify`: it installs from the npm registry, since the package depends on @dita-viewer/core, so it
// needs the network. The release workflow runs it before it publishes; run it before a publish by hand, too,
// because a published version can never be reused. CI packs the workspace packages together and sets
// DITA_CHECK_PACK_WITH to their tarballs, so a dependency that is not on npm yet still installs from the workspace.

const { execFileSync, spawnSync } = require('node:child_process');
const { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { delimiter, dirname, join, resolve } = require('node:path');
const { problems } = require('./pack-rules.cjs');

const packageDir = resolve(__dirname, '..');
const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'dita-check-pack-'));
const failures = [];
const check = (ok, message) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
  if (!ok) failures.push(message);
};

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

try {
  npm(['run', 'build'], packageDir);
  // npm 11 and earlier answer with an array; npm 12 answers with an object keyed by package name.
  const packedJson = JSON.parse(npm(['pack', '--json', '--pack-destination', work], packageDir));
  const packed = Array.isArray(packedJson) ? packedJson[0] : Object.values(packedJson)[0];
  const files = packed.files.map((f) => f.path);
  console.log(`${packed.filename}: ${files.length} files, ${Math.round(packed.size / 1024)} KB packed`);

  const wrong = problems(files, manifest);
  check(wrong.length === 0, 'the tarball holds what it should and nothing else');
  for (const w of wrong) console.log(`     ${w}`);

  const project = join(work, 'project');
  execFileSync(process.execPath, ['-e', `require('fs').mkdirSync(${JSON.stringify(project)})`]);
  writeFileSync(join(project, 'package.json'), '{"name":"consumer","version":"1.0.0","private":true}\n');
  const extra = (process.env.DITA_CHECK_PACK_WITH || '').split(delimiter).filter(Boolean);
  npm(['install', '--no-audit', '--no-fund', join(work, packed.filename), ...extra], project);

  const bin = join(project, 'node_modules', 'dita-check', manifest.bin['dita-check']);
  const run = (args) => spawnSync(process.execPath, [bin, ...args], { cwd: project, encoding: 'utf8' });

  const version = run(['--version']);
  check(version.status === 0 && version.stdout.trim() === manifest.version, `the installed command says it is ${manifest.version}`);

  const core = JSON.parse(readFileSync(join(project, 'node_modules', '@dita-viewer', 'core', 'package.json'), 'utf8'));
  check(core.version === manifest.dependencies['@dita-viewer/core'], `core ${manifest.dependencies['@dita-viewer/core']} is what was installed with it (${core.version})`);

  const sample = join(packageDir, 'fixtures', 'sample');
  const report = run([join(sample, 'guide.ditamap'), '--root', sample]);
  check(report.status === 1 && /missing-reference/.test(report.stdout), 'the installed command finds the broken reference of the sample project and exits 1');

  const clean = join(packageDir, 'fixtures', 'clean');
  const ok = run([join(clean, 'guide.ditamap'), '--root', clean]);
  check(ok.status === 0 && /^no issues$/m.test(ok.stdout), 'it exits 0 on a clean map');

  const deep = spawnSync(process.execPath, ['-e', "require('dita-check/dist/check')"], { cwd: project, encoding: 'utf8' });
  check(deep.status !== 0 && /ERR_PACKAGE_PATH_NOT_EXPORTED/.test(deep.stderr), 'a module inside the package cannot be imported');

  const library = spawnSync(process.execPath, ['-e', "process.exit(typeof require('dita-check/terminology').matchTerms === 'function' ? 0 : 1)"], { cwd: project, encoding: 'utf8' });
  check(library.status === 0, 'matchTerms can be imported from dita-check/terminology');

  check(existsSync(join(project, 'node_modules', '.bin', process.platform === 'win32' ? 'dita-check.cmd' : 'dita-check')), 'npm links the command into node_modules/.bin');
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nthe package is ready to publish');
