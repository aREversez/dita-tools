'use strict';

// The tools are separate packages that read one project the same way, and each package tests itself. What none of
// them can test alone is that they agree: the same maps, the same DITAVAL, the same content in or out. They did not
// once (`dita-check <map>` dropped the DITAVAL of the config that the others kept), and the packages' own tests
// stayed green, because each one was right by its own rule.
//
// So this runs the built tools on one project and holds them to each other, through the door a user meets each by:
// the command for dita-check, dita-text and dita-fix, a server over stdio for dita-mcp. It reads what each says it
// saw, not how it says it: whether the content that a DITAVAL leaves out was looked at. It runs after the build,
// as `npm run verify` does, like config-contract.test.cjs.
//
//   1. one map with a DITAVAL in the config, named five ways (not at all, relative, with a dot segment, absolute,
//      and with a DITAVAL of its own): the four tools must agree, and agree with what the config says;
//   2. two maps with different DITAVALs: a map that sees the content does not give it away to one that does not;
//   3. one repair and one rename, applied with dita-fix and with dita-mcp: the same project, byte for byte.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const cliOf = (tool) => {
  const built = path.join(root, 'packages', tool, 'dist', 'cli.js');
  assert.ok(fs.existsSync(built), `${built} is missing: build first (npm run build)`);
  return built;
};
const sdk = (file) => require(require.resolve(`@modelcontextprotocol/sdk/${file}`, { paths: [root] }));

// ---- a project in a folder of its own -------------------------------------------------------------------------

const MAP = (...refs) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<map class="- map/map " xml:lang="en"><title class="- topic/title ">Guide</title>\n${refs.join('\n')}\n</map>\n`;
const REF = (href, attrs = '') => `  <topicref class="- map/topicref " href="${href}"${attrs}/>`;
const TOPIC = (id, body = '') =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<topic class="- topic/topic " id="${id}" xml:lang="en"><title class="- topic/title ">${id}</title><body class="- topic/body "><p class="- topic/p ">${body}</p></body></topic>\n`;
const XREF = (href) => `<xref class="- topic/xref " href="${href}">x</xref>`;
const EXCLUDE_ADMIN = '<?xml version="1.0" encoding="UTF-8"?>\n<val><prop att="audience" val="admin" action="exclude"/></val>\n';
const EXCLUDE_NOTHING = '<?xml version="1.0" encoding="UTF-8"?>\n<val/>\n';

const folders = [];
function project(files) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dita-integration-')));
  folders.push(dir);
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}
test.after(() => {
  for (const dir of folders) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

/** Every file of a tree with its text, to compare one tree with another. */
function tree(dir, at = '') {
  const out = {};
  for (const entry of fs.readdirSync(path.join(dir, at), { withFileTypes: true })) {
    const rel = at === '' ? entry.name : `${at}/${entry.name}`;
    if (entry.isDirectory()) Object.assign(out, tree(dir, rel));
    else out[rel] = fs.readFileSync(path.join(dir, rel), 'utf8');
  }
  return out;
}

// ---- the four tools, asked what they saw ----------------------------------------------------------------------

function run(tool, args, cwd) {
  const clean = { ...process.env };
  delete clean.GITHUB_WORKSPACE;
  delete clean.CI_PROJECT_DIR;
  const r = spawnSync(process.execPath, [cliOf(tool), ...args], { cwd, encoding: 'utf8', env: clean });
  assert.equal(r.error, undefined, `${tool} did not start`);
  return r;
}

/** `--map a --map b` for the tools that take it so, and the maps alone for dita-check, which takes them as words. */
const mapArgs = (flag, maps) => maps.flatMap((m) => (flag ? ['--map', m] : [m]));

// Each answers one question about a project in which `admin.dita` has a broken reference and a DITAVAL may leave it
// out: did the tool look at admin.dita? A tool that did not has nothing to say about it, which is the point.
const TOOLS = {
  'dita-check': (cwd, { maps, ditaval }) => {
    const r = run('dita-check', [...mapArgs(false, maps), ...(ditaval ? ['--ditaval', ditaval] : []), '--json'], cwd);
    assert.ok(r.status === 0 || r.status === 1, `dita-check exited ${r.status}: ${r.stderr}`);
    return JSON.parse(r.stdout).findings.some((f) => f.file === 'admin.dita');
  },
  'dita-text': (cwd, { maps, ditaval }) => {
    const r = run('dita-text', [...mapArgs(true, maps), ...(ditaval ? ['--ditaval', ditaval] : [])], cwd);
    assert.equal(r.status, 0, `dita-text exited ${r.status}: ${r.stderr}`);
    return r.stdout
      .split('\n')
      .filter((line) => line.startsWith('{'))
      .some((line) => JSON.parse(line).file === 'admin.dita');
  },
  'dita-fix': (cwd, { maps, ditaval }) => {
    const r = run('dita-fix', ['links', ...mapArgs(true, maps), ...(ditaval ? ['--ditaval', ditaval] : [])], cwd);
    assert.ok(r.status === 0 || r.status === 1, `dita-fix exited ${r.status}: ${r.stderr}`);
    return r.stdout.includes('missing.dita');
  },
};

/** One server per project, asked in turn: `call(name, input)` gives the text of the answer. */
async function withServer(cwd, args, body) {
  const { Client } = sdk('client/index.js');
  const { StdioClientTransport } = sdk('client/stdio.js');
  const client = new Client({ name: 'dita-tools-integration', version: '0.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [cliOf('dita-mcp'), ...args], cwd }));
  try {
    return await body(async (name, input) => {
      const answer = await client.callTool({ name, arguments: input });
      assert.notEqual(answer.isError, true, `${name} failed: ${answer.content[0]?.text}`);
      return JSON.parse(answer.content[0].text);
    });
  } finally {
    await client.close();
  }
}

const mcpSees = (call) => async ({ maps, ditaval }) => {
  const answer = await call('check', { ...(maps.length > 0 ? { maps } : {}), ...(ditaval ? { ditaval } : {}) });
  return answer.findings.items.some((f) => f.file === 'admin.dita');
};

// ---- 1. one map, a DITAVAL in the config -----------------------------------------------------------------------

test('a map the config gives a DITAVAL is filtered by every tool, however the map is named, and a DITAVAL of the call wins', async () => {
  const dir = project({
    'guide.ditamap': MAP(REF('a.dita'), REF('admin.dita', ' audience="admin"')),
    'a.dita': TOPIC('a', 'Everyone.'),
    'admin.dita': TOPIC('admin', `Admin only. ${XREF('missing.dita')}`),
    'admin.ditaval': EXCLUDE_ADMIN,
    'none.ditaval': EXCLUDE_NOTHING,
    'dita-check.json': JSON.stringify({ root: '.', maps: [{ map: 'guide.ditamap', ditaval: 'admin.ditaval' }] }),
  });
  // What the config says is the filtered one, so a tool that is told nothing, or is told the map, must not see admin.dita.
  const ways = [
    { name: 'the config alone', maps: [], sees: false },
    { name: 'the map named', maps: ['guide.ditamap'], sees: false },
    { name: 'the map named with a dot segment', maps: ['./sub/../guide.ditamap'], sees: false },
    { name: 'the map named by its absolute path', maps: [path.join(dir, 'guide.ditamap')], sees: false },
    { name: 'the map named, and a DITAVAL of the call that leaves nothing out', maps: ['guide.ditamap'], ditaval: 'none.ditaval', sees: true },
  ];
  await withServer(dir, [], async (call) => {
    const mcp = mcpSees(call);
    for (const way of ways) {
      const saw = { 'dita-mcp': await mcp(way) };
      for (const [tool, sees] of Object.entries(TOOLS)) saw[tool] = sees(dir, way);
      assert.deepEqual(
        saw,
        { 'dita-check': way.sees, 'dita-text': way.sees, 'dita-fix': way.sees, 'dita-mcp': way.sees },
        `${way.name}: which tools looked at the content the DITAVAL leaves out (all or none were expected to: ${way.sees})`,
      );
    }
  });
});

// ---- 2. two maps, two DITAVALs ---------------------------------------------------------------------------------

test('a map with a DITAVAL and one without are two publications: the one that sees the content does not give it to the other', async () => {
  const dir = project({
    'user.ditamap': MAP(REF('a.dita'), REF('admin.dita', ' audience="admin"')),
    'full.ditamap': MAP(REF('a.dita'), REF('admin.dita')),
    'a.dita': TOPIC('a'),
    'admin.dita': TOPIC('admin', `Admin only. ${XREF('missing.dita')}`),
    'admin.ditaval': EXCLUDE_ADMIN,
    'dita-check.json': JSON.stringify({ root: '.', maps: [{ map: 'user.ditamap', ditaval: 'admin.ditaval' }, 'full.ditamap'] }),
  });
  const ways = [
    { name: 'the config alone (both maps)', maps: [], sees: true },
    { name: 'the filtered map only', maps: ['user.ditamap'], sees: false },
    { name: 'the unfiltered map only', maps: ['full.ditamap'], sees: true },
    { name: 'both, filtered first', maps: ['user.ditamap', 'full.ditamap'], sees: true },
    { name: 'both, unfiltered first', maps: ['full.ditamap', 'user.ditamap'], sees: true },
  ];
  await withServer(dir, [], async (call) => {
    const mcp = mcpSees(call);
    for (const way of ways) {
      const saw = { 'dita-mcp': await mcp(way) };
      for (const [tool, sees] of Object.entries(TOOLS)) saw[tool] = sees(dir, way);
      assert.deepEqual(saw, { 'dita-check': way.sees, 'dita-text': way.sees, 'dita-fix': way.sees, 'dita-mcp': way.sees }, way.name);
    }
  });
});

// ---- 3. the same change, written by dita-fix and by dita-mcp ----------------------------------------------------

const BROKEN = () => ({
  'guide.ditamap': MAP(REF('intro.dita'), REF('usage.dita')),
  'intro.dita': TOPIC('intro', XREF('usage.dita')),
  'docs/usage.dita': TOPIC('usage', XREF('../intro.dita')),
  'dita-check.json': JSON.stringify({ root: '.', maps: ['guide.ditamap'] }),
});

test('a repair of broken links written by dita-fix and by dita-mcp is the same project, byte for byte', async () => {
  const byCommand = project(BROKEN());
  const byServer = project(BROKEN());
  const before = tree(byCommand);
  assert.deepEqual(tree(byServer), before);

  const r = run('dita-fix', ['links', '--write'], byCommand);
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  await withServer(byServer, ['--allow-write'], async (call) => {
    const preview = await call('links_preview', {});
    assert.ok(preview.planDigest, 'the preview has a plan to confirm');
    await call('links_apply', { planDigest: preview.planDigest });
  });

  const after = tree(byCommand);
  assert.notDeepEqual(after, before, 'the repair changed nothing, so the comparison below says nothing');
  assert.ok(after['guide.ditamap'].includes('docs/usage.dita') && after['intro.dita'].includes('docs/usage.dita'));
  assert.deepEqual(tree(byServer), after);
});

test('a rename written by dita-fix and by dita-mcp is the same project, byte for byte', async () => {
  const files = () => ({
    'guide.ditamap': MAP(REF('intro.dita'), REF('usage.dita')),
    'intro.dita': TOPIC('intro', XREF('usage.dita')),
    'usage.dita': TOPIC('usage', XREF('intro.dita')),
    'dita-check.json': JSON.stringify({ root: '.', maps: ['guide.ditamap'] }),
  });
  const byCommand = project(files());
  const byServer = project(files());
  const before = tree(byCommand);

  const r = run('dita-fix', ['rename', 'usage.dita', 'sub/start.dita', '--write'], byCommand);
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  await withServer(byServer, ['--allow-write'], async (call) => {
    const preview = await call('rename_preview', { renames: [{ from: 'usage.dita', to: 'sub/start.dita' }] });
    assert.ok(preview.planDigest, 'the preview has a plan to confirm');
    await call('rename_apply', { from: 'usage.dita', to: 'sub/start.dita', planDigest: preview.planDigest });
  });

  const after = tree(byCommand);
  assert.notDeepEqual(after, before, 'the rename changed nothing, so the comparison below says nothing');
  assert.ok('sub/start.dita' in after && !('usage.dita' in after));
  assert.ok(after['sub/start.dita'].includes('../intro.dita'), 'the relative reference inside the moved file was rewritten');
  assert.deepEqual(tree(byServer), after);
});

test('a folder renamed by dita-fix and by dita-mcp is the same project, with the references inside it rewritten', async () => {
  const files = () => ({
    'guide.ditamap': MAP(REF('intro.dita'), REF('chap/a.dita')),
    'intro.dita': TOPIC('intro', XREF('chap/a.dita')),
    'chap/a.dita': TOPIC('a', `${XREF('../intro.dita')} ${XREF('sub/b.dita')}`),
    'chap/sub/b.dita': TOPIC('b', XREF('../../intro.dita')),
    // No map reaches it, and it moves with the folder: its reference out of the folder must follow.
    'chap/unlisted.dita': TOPIC('unlisted', XREF('../intro.dita')),
    'dita-check.json': JSON.stringify({ root: '.', maps: ['guide.ditamap'] }),
  });
  const byCommand = project(files());
  const byServer = project(files());
  const before = tree(byCommand);

  const r = run('dita-fix', ['rename', 'chap', 'part/chap', '--write'], byCommand);
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  await withServer(byServer, ['--allow-write'], async (call) => {
    const preview = await call('rename_preview', { renames: [{ from: 'chap', to: 'part/chap' }] });
    assert.ok(preview.planDigest, 'the preview has a plan to confirm');
    await call('rename_apply', { from: 'chap', to: 'part/chap', planDigest: preview.planDigest });
  });

  const after = tree(byCommand);
  assert.notDeepEqual(after, before);
  // Moved one folder deeper, so a file of the folder reaches the file outside it by one more `../`.
  assert.ok(after['part/chap/a.dita'].includes('../../intro.dita'), 'a reference out of the folder was rewritten');
  assert.ok(after['part/chap/sub/b.dita'].includes('../../../intro.dita'), 'so was one from a folder inside it');
  assert.ok(after['part/chap/unlisted.dita'].includes('../../intro.dita'), 'so was one in a file that no map reaches');
  assert.ok(after['intro.dita'].includes('part/chap/a.dita') && after['guide.ditamap'].includes('part/chap/a.dita'));
  assert.deepEqual(tree(byServer), after);
});
