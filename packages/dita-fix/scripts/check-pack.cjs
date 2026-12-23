// Before publishing dita-fix: pack it, check what is in the tarball, install the tarball into an empty project and
// repair a broken reference there, the way a person would.
//
//   npm run check:pack        (from packages/dita-fix)
//
// Not part of `verify`: it installs from the npm registry, since the package depends on @dita-viewer/core, so it
// needs the network. The release workflow runs it before it publishes; run it before a publish by hand, too,
// because a published version can never be reused. CI packs the workspace packages together and sets
// DITA_CHECK_PACK_WITH to their tarballs, so a dependency that is not on npm yet still installs from the workspace.

const { execFileSync, spawnSync } = require('node:child_process');
const { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { delimiter, join, resolve } = require('node:path');
const { problems } = require('./pack-rules.cjs');

const packageDir = resolve(__dirname, '..');
const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'dita-fix-pack-'));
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

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE ';
const write = (root, path, text) => {
  const full = join(root, path);
  execFileSync(process.execPath, ['-e', `require('fs').mkdirSync(require('path').dirname(${JSON.stringify(full)}), { recursive: true })`]);
  writeFileSync(full, text);
};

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
  // `usage.dita` is broken in two places and exists once, in tasks/: one repair per reference, no decision left.
  write(project, 'guide.ditamap', `${HEAD}map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd">\n<map><title>Guide</title><topicref href="topics/intro.dita"/><topicref href="usage.dita"/></map>\n`);
  write(project, 'topics/intro.dita', `${HEAD}topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n<topic id="intro"><title>Intro</title><body><p>See <xref href="usage.dita"/>.</p></body></topic>\n`);
  write(project, 'tasks/usage.dita', `${HEAD}topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n<topic id="usage"><title>Usage</title><body><p>How to.</p></body></topic>\n`);
  const extra = (process.env.DITA_CHECK_PACK_WITH || '').split(delimiter).filter(Boolean);
  npm(['install', '--no-audit', '--no-fund', join(work, packed.filename), ...extra], project);

  const bin = join(project, 'node_modules', 'dita-fix', manifest.bin['dita-fix']);
  const run = (args) => spawnSync(process.execPath, [bin, ...args], { cwd: project, encoding: 'utf8' });
  const read = (path) => readFileSync(join(project, path), 'utf8');

  const version = run(['--version']);
  check(version.status === 0 && version.stdout.trim() === manifest.version, `the installed command says it is ${manifest.version}`);

  const installed = JSON.parse(readFileSync(join(project, 'node_modules', '@dita-viewer', 'core', 'package.json'), 'utf8'));
  check(installed.version === manifest.dependencies['@dita-viewer/core'], `@dita-viewer/core ${manifest.dependencies['@dita-viewer/core']} is what was installed with it (${installed.version})`);

  const before = read('guide.ditamap');
  const dry = run(['links', '--map', 'guide.ditamap']);
  check(dry.status === 0, 'the dry run of links exits 0 when every broken reference can be repaired');
  if (dry.status !== 0) console.log(dry.stderr);
  check(/Would repair 2 missing files, 2 references/.test(dry.stdout), 'it shows the two references it would repair');
  check(read('guide.ditamap') === before, 'the dry run writes nothing');

  const wrote = run(['links', '--map', 'guide.ditamap', '--write']);
  check(wrote.status === 0, 'links --write exits 0');
  if (wrote.status !== 0) console.log(wrote.stderr);
  check(/href="tasks\/usage\.dita"/.test(read('guide.ditamap')), 'the map now points at the file that exists');
  check(/href="\.\.\/tasks\/usage\.dita"/.test(read('topics/intro.dita')), 'the reference inside the topic was rewritten for where it sits');
  check(/Nothing to change/.test(run(['links', '--map', 'guide.ditamap']).stdout), 'a second run has nothing to do');

  const rename = run(['rename', 'tasks/usage.dita', 'topics/usage.dita', '--map', 'guide.ditamap']);
  check(rename.status === 0 && /Would rename file tasks\/usage\.dita -> topics\/usage\.dita/.test(rename.stdout), 'a rename is shown, not made, without --write');
  check(existsSync(join(project, 'tasks', 'usage.dita')) && !existsSync(join(project, 'topics', 'usage.dita')), 'the dry run of rename writes nothing');

  const deep = spawnSync(process.execPath, ['-e', "require('dita-fix/dist/links')"], { cwd: project, encoding: 'utf8' });
  check(deep.status !== 0 && /ERR_PACKAGE_PATH_NOT_EXPORTED/.test(deep.stderr), 'a module inside the package cannot be imported');

  check(existsSync(join(project, 'node_modules', '.bin', process.platform === 'win32' ? 'dita-fix.cmd' : 'dita-fix')), 'npm links the command into node_modules/.bin');
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nthe package is ready to publish');
