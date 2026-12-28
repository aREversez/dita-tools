// Before publishing dita-project: pack it, check what is in the tarball, install the tarball into an empty project
// and use it there, the way a tool will.
//
//   npm run check:pack        (from packages/dita-project)
//
// Not part of `verify`: it installs from the npm registry, since the package depends on @dita-viewer/core, so it
// needs the network. The release workflow runs it before it publishes; run it before a publish by hand, too,
// because a published version can never be reused. CI packs the workspace packages together and sets
// DITA_CHECK_PACK_WITH to their tarballs, so a dependency that is not on npm yet still installs from the workspace.

const { execFileSync, spawnSync } = require('node:child_process');
const { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { delimiter, join, resolve } = require('node:path');
const { problems } = require('./pack-rules.cjs');

const packageDir = resolve(__dirname, '..');
const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
const work = realpathSync(mkdtempSync(join(tmpdir(), 'dita-project-pack-')));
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
  mkdirSync(join(project, 'repo', 'maps'), { recursive: true });
  mkdirSync(join(project, 'repo', '.git'));
  writeFileSync(join(project, 'package.json'), '{"name":"consumer","version":"1.0.0","private":true}\n');
  writeFileSync(join(project, 'repo', 'maps', 'guide.ditamap'), '<map/>\n');
  const extra = (process.env.DITA_CHECK_PACK_WITH || '').split(delimiter).filter(Boolean);
  npm(['install', '--no-audit', '--no-fund', join(work, packed.filename), ...extra], project);

  const use = (code) => spawnSync(process.execPath, ['-e', code], { cwd: project, encoding: 'utf8' });
  const installed = JSON.parse(readFileSync(join(project, 'node_modules', 'dita-project', 'package.json'), 'utf8'));
  check(installed.version === manifest.version, `the installed package says it is ${manifest.version}`);

  const core = JSON.parse(readFileSync(join(project, 'node_modules', '@dita-viewer', 'core', 'package.json'), 'utf8'));
  check(core.version === manifest.dependencies['@dita-viewer/core'], `@dita-viewer/core ${manifest.dependencies['@dita-viewer/core']} is what was installed with it (${core.version})`);

  const names = [
    'findRoot', 'enforceRoots', 'readCrawlFilter', 'reportPath', 'insideRoot', 'samePath',
    'asOnDisk', 'exactCase', 'exactExists', 'spellingOnDisk', 'rootNote', 'fitRoot', 'decodedWithoutLoss', 'titleAdder', 'topicTitle',
    'assertDitaMaps', 'CHECK_FLAGS', 'CHECK_OPTIONS', 'checkCrawl', 'completenessOptions', 'isCheckFlag', 'notingReader',
    'ENCODING_CATEGORY', 'ENCODING_MESSAGE', 'CONREF_CYCLE_CATEGORY', 'normPath',
  ];
  const exported = use(`const m = require('dita-project'); console.log(JSON.stringify(Object.keys(m).sort()))`);
  check(exported.status === 0 && exported.stdout.trim() === JSON.stringify([...names].sort()), 'it exports what the tools import, and nothing else');
  if (exported.status !== 0) console.log(exported.stderr);

  const root = use(`const { findRoot, reportPath } = require('dita-project'); const r = findRoot('repo/maps/guide.ditamap'); console.log(reportPath(r, r + '/maps/guide.ditamap'))`);
  check(root.status === 0 && root.stdout.trim() === 'maps/guide.ditamap', 'findRoot finds the repository above a map, and reportPath writes a path relative to it');

  const deep = use("require('dita-project/dist/root')");
  check(deep.status !== 0 && /ERR_PACKAGE_PATH_NOT_EXPORTED/.test(deep.stderr), 'a module inside the package cannot be imported');

  const types = readFileSync(join(project, 'node_modules', 'dita-project', 'dist', 'index.d.ts'), 'utf8');
  check(/fitRoot/.test(types) && /rootNote/.test(types), 'it ships its type declarations');
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nthe package is ready to publish');
