// Before publishing dita-search: pack it, check what is in the tarball, install the tarball into an empty project and
// search a small project there, the way a person would.
//
//   npm run check:pack        (from packages/dita-search)
//
// Not part of `verify`: it installs from the npm registry, since the package depends on dita-text (and through it on
// @dita-viewer/core), so it needs the network. The release workflow runs it before it publishes; run it before a
// publish by hand, too, because a published version can never be reused.
//
// While the version of dita-text that this package asks for is not on npm yet, the install fails. To try the package
// before that, pack dita-text as well and name its tarball: DITA_SEARCH_CHECK_PACK_WITH=<path>[<delimiter><path>...]
// (the delimiter is ; on Windows and : elsewhere). CI packs the workspace packages together and sets
// DITA_CHECK_PACK_WITH to their tarballs, so an unreleased pin does not fail it. A release workflow sets neither.

const { execFileSync, spawnSync } = require('node:child_process');
const { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { delimiter, join, resolve } = require('node:path');
const { problems } = require('./pack-rules.cjs');

const packageDir = resolve(__dirname, '..');
const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'dita-search-pack-'));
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
  // A task with a paragraph that another topic reuses by conref, a code block and a Chinese topic.
  write(project, 'guide.ditamap', mapOf('topics/install.dita', 'topics/cn.dita'));
  write(project, 'topics/install.dita', topicOf('install', 'Install the product', '<p id="warn">Back up your files before you install.</p>\n<p>Run the installer, then restart.</p>\n<codeblock>setup --silent</codeblock>'));
  write(project, 'topics/cn.dita', topicOf('cn', '安装产品', '<p conref="install.dita#install/warn"/>\n<p>运行安装程序，然后重新启动。</p>'));

  const extra = (process.env.DITA_SEARCH_CHECK_PACK_WITH || process.env.DITA_CHECK_PACK_WITH || '').split(delimiter).filter(Boolean);
  npm(['install', '--no-audit', '--no-fund', join(work, packed.filename), ...extra], project);

  const bin = join(project, 'node_modules', 'dita-search', manifest.bin['dita-search']);
  const run = (args) => spawnSync(process.execPath, [bin, ...args], { cwd: project, encoding: 'utf8' });
  const hits = (args) => {
    const r = run(args);
    return { status: r.status, lines: r.stdout.split('\n').filter(Boolean), stderr: r.stderr };
  };

  const version = run(['--version']);
  check(version.status === 0 && version.stdout.trim() === manifest.version, `the installed command says it is ${manifest.version}`);

  const installed = JSON.parse(readFileSync(join(project, 'node_modules', 'dita-text', 'package.json'), 'utf8'));
  check(installed.version === manifest.dependencies['dita-text'], `dita-text ${manifest.dependencies['dita-text']} is what was installed with it (${installed.version})`);

  const installer = hits(['query', 'installer', '--map', 'guide.ditamap']);
  check(
    installer.status === 0 &&
      installer.lines.length === 2 &&
      /^topics\/install\.dita:\d+: Run the installer, then restart\.$/.test(installer.lines[0]) &&
      installer.lines[1] === '  Guide > Install the product',
    'a query prints file:line: snippet, then the breadcrumb of its topic',
  );
  check(/^1 hit$/m.test(installer.stderr), 'and the count goes to standard error');

  const reused = hits(['query', 'back up', '--map', 'guide.ditamap', '--in', 'topics/cn']);
  check(
    reused.lines.length === 2 &&
      /^topics\/cn\.dita:\d+: Back up your files before you install\.  \(written at topics\/install\.dita:\d+\)$/.test(reused.lines[0]) &&
      reused.lines[1] === '  Guide > 安装产品',
    'text a conref brings in is found where it appears, says where it is written, and keeps its breadcrumb',
  );

  check(hits(['query', '重新启动', '--map', 'guide.ditamap']).lines.length === 2, 'Chinese text is found by a word of it');
  check(hits(['query', 'silent', '--map', 'guide.ditamap', '--kind', 'code']).lines.length === 2, 'code is searched when asked for');
  check(hits(['query', 'nonexistentword', '--map', 'guide.ditamap']).status === 0, 'a query that finds nothing exits 0');

  const written = run(['index', '--map', 'guide.ditamap', '--out', 'search-index.json']);
  check(written.status === 0 && written.stdout === '', 'index writes the file and prints nothing');
  check(JSON.stringify(hits(['query', 'installer', '--index', 'search-index.json']).lines) === JSON.stringify(installer.lines), 'a saved index gives the hits the project gives');

  // The chunk feed: the format record, then the chunks; the conref is read where it appears; the same bytes twice.
  const chunked = run(['chunks', '--map', 'guide.ditamap']);
  const feed = chunked.stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  check(chunked.status === 0 && feed.length > 1 && feed[0].format === 'dita-chunks' && feed[0].version === 1, 'chunks prints the format record and then the chunks');
  check(feed.slice(1).some((c) => c.file === 'topics/cn.dita' && c.text.includes('Back up your files')), 'a chunk holds the text a conref brings in, in the topic that reuses it');
  check(feed.slice(1).some((c) => c.kind === 'code' || c.text.includes('setup --silent')), 'and the code block');
  check(feed.slice(1).every((c) => /^c-[0-9a-f]+$/.test(c.id) && c.maps.length === 1 && c.maps[0] === 'guide.ditamap'), 'each chunk has an id and the map that publishes it');
  check(run(['chunks', '--map', 'guide.ditamap']).stdout === chunked.stdout, 'and the same bytes the next time');
  const chunksFile = run(['chunks', '--map', 'guide.ditamap', '--out', 'chunks.jsonl']);
  check(chunksFile.status === 0 && chunksFile.stdout === '' && readFileSync(join(project, 'chunks.jsonl'), 'utf8') === chunked.stdout, 'chunks --out writes that file and prints nothing');

  // The library entry: exactly the promised names, and loading it neither prints nor starts the command.
  const entry = spawnSync(process.execPath, ['-e', "const a = require('dita-search'); console.log(JSON.stringify(Object.keys(a).sort().map((k) => k + ':' + typeof a[k])))"], { cwd: project, encoding: 'utf8' });
  check(
    entry.status === 0 && entry.stdout.trim() === JSON.stringify(['CHUNKS_FORMAT:string', 'CHUNKS_VERSION:number', 'DEFAULT_MAX_CHARS:number', 'INDEX_FORMAT:string', 'INDEX_VERSION:number', 'QueryError:function', 'SearchIndex:function', 'buildChunks:function', 'buildSearchIndex:function', 'chunksOf:function', 'serializeChunks:function']) && entry.stderr === '',
    'the installed package exports exactly the names the README promises (the index, the chunker, the format constants and the query error), and loading it prints nothing',
  );
  if (entry.status !== 0) console.log(entry.stderr);

  const deep = spawnSync(process.execPath, ['-e', "require('dita-search/dist/tokenize')"], { cwd: project, encoding: 'utf8' });
  check(deep.status !== 0 && /ERR_PACKAGE_PATH_NOT_EXPORTED/.test(deep.stderr), 'a module inside the package cannot be imported');

  check(existsSync(join(project, 'node_modules', '.bin', process.platform === 'win32' ? 'dita-search.cmd' : 'dita-search')), 'npm links the command into node_modules/.bin');
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nthe package is ready to publish');
