// Before publishing dita-refactor: pack it, check what is in the tarball, install the tarball into an empty project
// and use it there, the way a tool will.
//
//   npm run check:pack        (from packages/dita-refactor)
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
const work = realpathSync(mkdtempSync(join(tmpdir(), 'dita-refactor-pack-')));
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
  mkdirSync(join(project, 'topics'), { recursive: true });
  writeFileSync(join(project, 'package.json'), '{"name":"consumer","version":"1.0.0","private":true}\n');
  writeFileSync(join(project, 'topics', 'a.dita'), '<topic id="a"><title>A</title><body><p><xref href="b.dita"/></p></body></topic>\n');
  writeFileSync(join(project, 'topics', 'b.dita'), '<topic id="b"><title>B</title></topic>\n');
  const extra = (process.env.DITA_CHECK_PACK_WITH || '').split(delimiter).filter(Boolean);
  npm(['install', '--no-audit', '--no-fund', join(work, packed.filename), ...extra], project);

  const use = (code) => spawnSync(process.execPath, ['-e', code], { cwd: project, encoding: 'utf8' });
  const installed = JSON.parse(readFileSync(join(project, 'node_modules', 'dita-refactor', 'package.json'), 'utf8'));
  check(installed.version === manifest.version, `the installed package says it is ${manifest.version}`);

  const core = JSON.parse(readFileSync(join(project, 'node_modules', '@dita-viewer', 'core', 'package.json'), 'utf8'));
  check(core.version === manifest.dependencies['@dita-viewer/core'], `@dita-viewer/core ${manifest.dependencies['@dita-viewer/core']} is what was installed with it (${core.version})`);

  const names = [
    'planLinks', 'planRename', 'loadProject', 'REFERENCE_EXTENSIONS', 'applyEdits', 'describeEdits', 'planEdits',
    'writePlan', 'landsInside', 'MAX_INDEXED_FILES', 'OUTPUT_FOLDERS', 'sameEntry', 'walkFiles', 'conditionalRefs', 'isCaseOnlyRename',
    'unreadableNames', 'unreadableCodes', 'findUnscannedReferences', 'unscannedRenameWarnings', 'baselineWarnings', 'configWarnings',
  ];
  const exported = use(`const m = require('dita-refactor'); console.log(JSON.stringify(Object.keys(m).sort()))`);
  check(exported.status === 0 && exported.stdout.trim() === JSON.stringify([...names].sort()), 'it exports what the tools import, and nothing else');
  if (exported.status !== 0) console.log(exported.stderr);

  // The plan of a rename, made from the texts of two files and written inside the root; then a plan that leaves it.
  const rename = use(`
    const { planEdits, writePlan } = require('dita-refactor');
    const { readFileSync, existsSync } = require('node:fs');
    const root = process.cwd();
    const a = root + '/topics/a.dita', b = root + '/topics/b.dita', moved = root + '/topics/new/b.dita';
    const texts = new Map([[a, { text: readFileSync(a, 'utf8'), bom: false }]]);
    const files = planEdits(texts, [{ oldPath: b, newPath: moved }]);
    console.log(writePlan(root, files, { oldPath: b, newPath: moved }).files);
    console.log(readFileSync(a, 'utf8').includes('href="new/b.dita"') && existsSync(moved) && !existsSync(b));
  `);
  check(rename.status === 0 && rename.stdout.trim() === '1\ntrue', 'a rename is planned from the texts and written: the reference and the file move together');
  if (rename.status !== 0) console.log(rename.stderr);

  const outside = use(`
    const { writePlan } = require('dita-refactor');
    const { existsSync } = require('node:fs');
    const root = process.cwd() + '/topics';
    try {
      writePlan(root, [], { oldPath: root + '/a.dita', newPath: root + '/../escaped.dita' });
      console.log('written');
    } catch (err) {
      console.log(/outside the root/.test(err.message) && !existsSync(process.cwd() + '/escaped.dita'));
    }
  `);
  check(outside.status === 0 && outside.stdout.trim() === 'true', 'a plan that leaves the root is refused before anything is written');

  const deep = use("require('dita-refactor/dist/apply')");
  check(deep.status !== 0 && /ERR_PACKAGE_PATH_NOT_EXPORTED/.test(deep.stderr), 'a module inside the package cannot be imported');

  const types = readFileSync(join(project, 'node_modules', 'dita-refactor', 'dist', 'index.d.ts'), 'utf8');
  check(/writePlan/.test(types) && /RefactorTools/.test(types), 'it ships its type declarations');
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nthe package is ready to publish');
