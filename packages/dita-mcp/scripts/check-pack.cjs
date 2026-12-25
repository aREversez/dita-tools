// Before publishing dita-mcp: pack it, check what is in the tarball, install the tarball into an empty project
// and talk to the installed server the way a client does.
//
//   npm run check:pack        (from packages/dita-mcp)
//
// Not part of `verify`: it installs from the npm registry, since the package depends on @dita-viewer/core and
// the MCP SDK, so it needs the network. The release workflow runs it before it publishes; run it before a
// publish by hand, too, because a published version can never be reused. CI packs the workspace packages
// together and sets DITA_CHECK_PACK_WITH to their tarballs, so an unreleased pin still installs locally.

const { execFileSync, spawnSync } = require('node:child_process');
const { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { delimiter, join, resolve } = require('node:path');
const { problems } = require('./pack-rules.cjs');

const packageDir = resolve(__dirname, '..');
const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'dita-mcp-pack-'));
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

// A client of the installed server: it lists the tools and asks one question, over stdio, as a real client does.
const CLIENT_SCRIPT = `const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
(async () => {
  const transport = new StdioClientTransport({ command: process.execPath, args: [process.argv[2]], cwd: process.argv[3] });
  const client = new Client({ name: 'pack-check', version: '1.0.0' });
  await client.connect(transport);
  const tools = await client.listTools();
  const answer = await client.callTool({ name: 'check', arguments: { maps: ['guide.ditamap'] } });
  const parsed = JSON.parse(answer.content[0].text);
  console.log(JSON.stringify({ tools: tools.tools.map((t) => t.name).sort(), findings: parsed.findings.total, categories: parsed.findings.items.map((f) => f.category) }));
  await client.close();
})().catch((err) => { console.error(err); process.exit(1); });
`;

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
  writeFileSync(
    join(project, 'guide.ditamap'),
    '<?xml version="1.0" encoding="UTF-8"?>\n<map class="- map/map "><title class="- topic/title ">Guide</title><topicref class="- map/topicref " href="a.dita"/></map>\n',
  );
  writeFileSync(
    join(project, 'a.dita'),
    '<?xml version="1.0" encoding="UTF-8"?>\n<topic class="- topic/topic " id="a"><title class="- topic/title ">A</title><body class="- topic/body "><p class="- topic/p ">See <xref class="- topic/xref " href="missing.dita"/>.</p></body></topic>\n',
  );
  const extra = (process.env.DITA_CHECK_PACK_WITH || '').split(delimiter).filter(Boolean);
  npm(['install', '--no-audit', '--no-fund', join(work, packed.filename), ...extra], project);

  const bin = join(project, 'node_modules', 'dita-mcp', manifest.bin['dita-mcp']);
  const run = (args) => spawnSync(process.execPath, [bin, ...args], { cwd: project, encoding: 'utf8' });

  const version = run(['--version']);
  check(version.status === 0 && version.stdout.trim() === manifest.version, `the installed server says it is ${manifest.version}`);

  for (const name of ['@dita-viewer/core', '@modelcontextprotocol/sdk']) {
    const installed = JSON.parse(readFileSync(join(project, 'node_modules', ...name.split('/'), 'package.json'), 'utf8'));
    check(installed.version === manifest.dependencies[name], `${name} ${manifest.dependencies[name]} is what was installed with it (${installed.version})`);
  }

  writeFileSync(join(project, 'client.cjs'), CLIENT_SCRIPT);
  const talk = spawnSync(process.execPath, [join(project, 'client.cjs'), bin, project], { cwd: project, encoding: 'utf8' });
  check(talk.status === 0, 'a client can connect to the installed server and call a tool');
  if (talk.status !== 0) console.log(talk.stderr);
  else {
    const said = JSON.parse(talk.stdout.trim());
    check(JSON.stringify(said.tools) === JSON.stringify(['check', 'key_lookup', 'links_preview', 'list_keys', 'map_outline', 'project_diagnostics', 'refs_of', 'rename_preview', 'search', 'unreferenced', 'where_used']), `it offers its eleven read-only tools, and no tool that writes (${said.tools.join(', ')})`);
    check(said.categories.includes('missing-reference'), 'the check finds the broken reference of the sample project');
  }

  const deep = spawnSync(process.execPath, ['-e', "require('dita-mcp/dist/check')"], { cwd: project, encoding: 'utf8' });
  check(deep.status !== 0 && /ERR_PACKAGE_PATH_NOT_EXPORTED/.test(deep.stderr), 'a module inside the package cannot be imported');

  check(existsSync(join(project, 'node_modules', '.bin', process.platform === 'win32' ? 'dita-mcp.cmd' : 'dita-mcp')), 'npm links the command into node_modules/.bin');
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nthe package is ready to publish');
