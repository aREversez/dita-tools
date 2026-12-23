// Before publishing dita-corpus: pack it, check what is in the tarball, install the tarball into an empty project and
// pair the text of two small language versions there, the way a person would.
//
//   npm run check:pack        (from packages/dita-corpus)
//
// Not part of `verify`: it installs from the npm registry, since the package depends on dita-text (and through it on
// @dita-viewer/core), so it needs the network. The release workflow runs it before it publishes; run it before a
// publish by hand, too, because a published version can never be reused.
//
// While the version of dita-text that this package asks for is not on npm yet, the install fails. To try the package
// before that, pack dita-text as well and name its tarball: DITA_CORPUS_CHECK_PACK_WITH=<path>[<delimiter><path>...]
// (the delimiter is ; on Windows and : elsewhere). CI packs the workspace packages together and sets
// DITA_CHECK_PACK_WITH to their tarballs, so an unreleased pin does not fail it. A release workflow sets neither.

const { execFileSync, spawnSync } = require('node:child_process');
const { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { delimiter, join, resolve } = require('node:path');
const { problems } = require('./pack-rules.cjs');

const packageDir = resolve(__dirname, '..');
const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'dita-corpus-pack-'));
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
const mapOf = (...refs) => `${HEAD}map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd">\n<map><title>Guide</title>${refs.map((r) => `<topicref href="${r}"/>`).join('')}</map>\n`;
const topicOf = (id, title, body) => `${HEAD}topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n<topic id="${id}"><title>${title}</title><body>\n${body}\n</body></topic>\n`;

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
  // The English version has a topic that the Chinese one has not; in the topic both have, the paragraph with an id
  // is an anchor and the title and the last paragraph are paired by position around it.
  write(project, 'en/guide.ditamap', mapOf('topics/a.dita', 'topics/b.dita'));
  write(project, 'en/topics/a.dita', topicOf('a', 'Install', '<p id="intro">Run the installer.</p>\n<p>Restart the computer.</p>'));
  write(project, 'en/topics/b.dita', topicOf('b', 'Only in English', '<p>Not translated yet.</p>'));
  write(project, 'zh/guide.ditamap', mapOf('topics/a.dita'));
  write(project, 'zh/topics/a.dita', topicOf('a', '安装', '<p id="intro">运行安装程序。</p>\n<p>重新启动计算机。</p>'));

  const extra = (process.env.DITA_CORPUS_CHECK_PACK_WITH || process.env.DITA_CHECK_PACK_WITH || '').split(delimiter).filter(Boolean);
  npm(['install', '--no-audit', '--no-fund', join(work, packed.filename), ...extra], project);

  const bin = join(project, 'node_modules', 'dita-corpus', manifest.bin['dita-corpus']);
  const run = (args) => spawnSync(process.execPath, [bin, ...args], { cwd: project, encoding: 'utf8' });
  const SIDES = ['--src-map', 'en/guide.ditamap', '--src-root', 'en', '--src-lang', 'en-US', '--tgt-map', 'zh/guide.ditamap', '--tgt-root', 'zh', '--tgt-lang', 'zh-CN'];

  const version = run(['--version']);
  check(version.status === 0 && version.stdout.trim() === manifest.version, `the installed command says it is ${manifest.version}`);

  const installed = JSON.parse(readFileSync(join(project, 'node_modules', 'dita-text', 'package.json'), 'utf8'));
  check(installed.version === manifest.dependencies['dita-text'], `dita-text ${manifest.dependencies['dita-text']} is what was installed with it (${installed.version})`);

  const pairs = run(SIDES);
  check(pairs.status === 0, 'dita-corpus exits 0 when every topic could be read');
  if (pairs.status !== 0) console.log(pairs.stderr);
  const lines = pairs.stdout.split('\n').filter(Boolean).map((line) => JSON.parse(line));
  check(JSON.stringify(lines[0]) === JSON.stringify({ format: 'dita-pairs', version: 1, src: 'en-US', tgt: 'zh-CN' }), 'the pairs feed opens with a format record that names the two languages');
  const made = lines.slice(1).map((p) => `${p.by}: ${p.src.text} | ${p.tgt.text}`);
  check(
    JSON.stringify(made) === JSON.stringify(['position: Install | 安装', 'id: Run the installer. | 运行安装程序。', 'position: Restart the computer. | 重新启动计算机。']),
    'the title and the last paragraph are paired by position and the paragraph with an id by id',
  );
  check(/^3 pairs \(1 by id, 2 by position\); 2 blocks not paired \(2 source, 0 target\) in 1 file$/m.test(pairs.stderr), 'the summary says what was paired and what was not');

  const out = run([...SIDES, '--out', 'pairs.jsonl', '--report', 'unmatched.csv']);
  check(out.status === 0 && out.stdout === '' && readFileSync(join(project, 'pairs.jsonl'), 'utf8') === pairs.stdout, '--out writes the same pairs to a file');
  const report = readFileSync(join(project, 'unmatched.csv'), 'utf8');
  check(report.startsWith('\uFEFFside,file,line,element,code,reason,text\r\n') && /file-only/.test(report) && report.includes('Only in English'), '--report lists the blocks of the file that only the English side has');

  check(run([...SIDES, '--fail-on-unmatched']).status === 3, 'unpaired text fails the run with --fail-on-unmatched, with exit code 3');

  // The library entry: exactly the promised names, and loading it neither prints nor starts the command.
  const entry = spawnSync(process.execPath, ['-e', "const a = require('dita-corpus'); console.log(JSON.stringify(Object.keys(a).sort().map((k) => k + ':' + typeof a[k])))"], { cwd: project, encoding: 'utf8' });
  check(
    entry.status === 0 && entry.stdout.trim() === JSON.stringify(['pairBlocks:function', 'pairCorpus:function', 'pairFiles:function']) && entry.stderr === '',
    'the installed package exports pairBlocks, pairCorpus and pairFiles, and loading it prints nothing',
  );
  if (entry.status !== 0) console.log(entry.stderr);

  const deep = spawnSync(process.execPath, ['-e', "require('dita-corpus/dist/pair')"], { cwd: project, encoding: 'utf8' });
  check(deep.status !== 0 && /ERR_PACKAGE_PATH_NOT_EXPORTED/.test(deep.stderr), 'a module inside the package cannot be imported');

  check(existsSync(join(project, 'node_modules', '.bin', process.platform === 'win32' ? 'dita-corpus.cmd' : 'dita-corpus')), 'npm links the command into node_modules/.bin');
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nthe package is ready to publish');
