// Before publishing dita-text: pack it, check what is in the tarball, install the tarball into an empty project and
// read its text there, the way a person would.
//
//   npm run check:pack        (from packages/dita-text)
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
const work = mkdtempSync(join(tmpdir(), 'dita-text-pack-'));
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
  // `intro.dita` reuses a paragraph of `shared.dita` and names a key: the feed must hold the reused text once, in
  // `shared.dita`, and the key's text in `intro.dita`.
  write(project, 'guide.ditamap', `${HEAD}map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd">\n<map xml:lang="en-US"><title>Guide</title><keydef keys="product"><topicmeta><keywords><keyword>Acme Solver</keyword></keywords></topicmeta></keydef><topicref href="topics/intro.dita"/><topicref href="topics/shared.dita"/></map>\n`);
  write(project, 'topics/shared.dita', `${HEAD}topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n<topic id="shared"><title>Shared</title><body><p id="warn">Do not remove the mesh.</p></body></topic>\n`);
  write(project, 'topics/intro.dita', `${HEAD}topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n<topic id="intro"><title>About <ph keyref="product"/></title><body><p conref="shared.dita#shared/warn"/><codeblock>x = 1</codeblock></body></topic>\n`);
  const extra = (process.env.DITA_CHECK_PACK_WITH || '').split(delimiter).filter(Boolean);
  npm(['install', '--no-audit', '--no-fund', join(work, packed.filename), ...extra], project);

  const bin = join(project, 'node_modules', 'dita-text', manifest.bin['dita-text']);
  const run = (args) => spawnSync(process.execPath, [bin, ...args], { cwd: project, encoding: 'utf8' });

  const version = run(['--version']);
  check(version.status === 0 && version.stdout.trim() === manifest.version, `the installed command says it is ${manifest.version}`);

  const installed = JSON.parse(readFileSync(join(project, 'node_modules', '@dita-viewer', 'core', 'package.json'), 'utf8'));
  check(installed.version === manifest.dependencies['@dita-viewer/core'], `@dita-viewer/core ${manifest.dependencies['@dita-viewer/core']} is what was installed with it (${installed.version})`);

  const feed = run(['--map', 'guide.ditamap']);
  check(feed.status === 0, 'dita-text exits 0 when every topic could be read');
  if (feed.status !== 0) console.log(feed.stderr);
  const records = feed.stdout.split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const textsOf = (file) => records.filter((r) => r.file === file).map((r) => `${r.element}: ${r.text}`);
  check(JSON.stringify(textsOf('topics/intro.dita')) === JSON.stringify(['title: About Acme Solver']), 'the key text is in the title, and the reused paragraph and the code block are not in the topic that has them');
  check(textsOf('topics/shared.dita').includes('p: Do not remove the mesh.'), 'the reused paragraph is reported where it is written');
  // The feed opens with its meta record; the blocks follow it.
  check(JSON.stringify(records[0]) === JSON.stringify({ format: 'dita-text', version: 1 }), 'the feed opens with its meta record');
  check(records.length > 1 && records.slice(1).every((r) => r.lang === 'en-US'), 'the language of the map is on every block');
  check(/^3 text blocks from 2 topics$/m.test(feed.stderr), 'the summary says what was read');

  const out = run(['--map', 'guide.ditamap', '--out', 'feed.jsonl']);
  check(out.status === 0 && out.stdout === '' && readFileSync(join(project, 'feed.jsonl'), 'utf8') === feed.stdout, '--out writes the same feed to a file');

  // The library entry: exactly the promised names, and loading it neither prints nor starts the command.
  const entry = spawnSync(process.execPath, ['-e', "const a = require('dita-text'); console.log(JSON.stringify(Object.keys(a).sort().map((k) => k + ':' + typeof a[k])))"], { cwd: project, encoding: 'utf8' });
  check(entry.status === 0 && entry.stdout.trim() === JSON.stringify(['buildBlocks:function', 'buildFeed:function', 'resolveScope:function']) && entry.stderr === '', 'the installed package exports buildBlocks, buildFeed and resolveScope, and loading it prints nothing');
  if (entry.status !== 0) console.log(entry.stderr);

  const deep = spawnSync(process.execPath, ['-e', "require('dita-text/dist/feed')"], { cwd: project, encoding: 'utf8' });
  check(deep.status !== 0 && /ERR_PACKAGE_PATH_NOT_EXPORTED/.test(deep.stderr), 'a module inside the package cannot be imported');

  check(existsSync(join(project, 'node_modules', '.bin', process.platform === 'win32' ? 'dita-text.cmd' : 'dita-text')), 'npm links the command into node_modules/.bin');
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nthe package is ready to publish');
