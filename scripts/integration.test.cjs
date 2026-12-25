'use strict';

// The tools are separate packages that read one project the same way, and each package tests itself. What none of
// them can test alone is that they agree: the same maps, the same DITAVAL, the same content in or out. They did not
// once (`dita-check <map>` dropped the DITAVAL of the config that the others kept), and the packages' own tests
// stayed green, because each one was right by its own rule.
//
// So this runs the built tools on one project and holds them to each other, through the door a user meets each by:
// the command for dita-check, dita-text, dita-fix, dita-corpus and dita-search, a server over stdio for dita-mcp. It reads what each says it
// saw, not how it says it: whether the content that a DITAVAL leaves out was looked at. It runs after the build,
// as `npm run verify` does, like config-contract.test.cjs.
//
//   1. one map with a DITAVAL in the config, named five ways (not at all, relative, with a dot segment, absolute,
//      and with a DITAVAL of its own): the four tools must agree, and agree with what the config says;
//   2. two maps with different DITAVALs: a map that sees the content does not give it away to one that does not;
//   3. one repair and one rename, applied with dita-fix and with dita-mcp: the same project, byte for byte;
//   4. dita-corpus against dita-text: every block that dita-text prints for a side is either in a pair or in the
//      count of what was not paired, a DITAVAL given for one side is applied to that side only, and the pairs are what
//      the library makes of the two feeds;
//   5. dita-search against dita-text: the command and the library find the same hits, a DITAVAL leaves text out of the
//      index, and a saved index answers as the project does;
//   6. keys under a DITAVAL: two maps that keep different definitions of the same keys give each tool the same text,
//      and search points at the definition that supplied the word it matched.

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

// ---- 4. dita-corpus against dita-text ---------------------------------------------------------------------------

test('a topic that is not UTF-8 keeps its bytes under dita-fix and dita-mcp, and dita-text does not pass it on as text', async () => {
  const files = () => ({
    'guide.ditamap': MAP(REF('intro.dita'), REF('usage.dita'), REF('legacy.dita')),
    'intro.dita': TOPIC('intro', XREF('usage.dita')),
    'usage.dita': TOPIC('usage'),
    'dita-check.json': JSON.stringify({ root: '.', maps: ['guide.ditamap'] }),
  });
  // 测试标题 in GBK, and a reference to the file that is renamed below.
  const legacy = Buffer.concat([
    Buffer.from('<?xml version="1.0" encoding="GBK"?>\n<topic class="- topic/topic " id="legacy"><title class="- topic/title ">'),
    Buffer.from([0xb2, 0xe2, 0xca, 0xd4, 0xb1, 0xea, 0xcc, 0xe2]),
    Buffer.from(`</title><body class="- topic/body "><p class="- topic/p ">${XREF('usage.dita')}</p></body></topic>\n`),
  ]);
  const withLegacy = () => {
    const dir = project(files());
    fs.writeFileSync(path.join(dir, 'legacy.dita'), legacy);
    return dir;
  };
  const byCommand = withLegacy();
  const byServer = withLegacy();

  const found = JSON.parse(run('dita-check', ['guide.ditamap', '--json'], byCommand).stdout).findings.filter((f) => f.category === 'non-utf8-file');
  assert.deepEqual(found.map((f) => `${f.file} ${f.severity}`), ['legacy.dita warning']);
  await withServer(byServer, [], async (call) => {
    const answer = await call('check', { category: 'non-utf8-file' });
    assert.deepEqual(answer.findings.items, found, 'the agent is told what CI is told');
  });

  const feed = run('dita-text', ['--map', 'guide.ditamap'], byCommand);
  assert.equal(feed.status, 1, 'the feed is incomplete, and says so with its exit code');
  assert.match(feed.stderr, /^error: legacy\.dita: is not valid UTF-8/m);
  assert.ok(!feed.stdout.includes('\uFFFD'), 'no replacement character in the feed');

  const r = run('dita-fix', ['rename', 'usage.dita', 'using.dita', '--write'], byCommand);
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  assert.match(r.stdout, /legacy\.dita: is not valid UTF-8/, 'the plan says what it left alone');
  await withServer(byServer, ['--allow-write'], async (call) => {
    const preview = await call('rename_preview', { renames: [{ from: 'usage.dita', to: 'using.dita' }] });
    assert.ok(preview.warnings.some((w) => /^legacy\.dita: is not valid UTF-8/.test(w)), JSON.stringify(preview.warnings));
    await call('rename_apply', { from: 'usage.dita', to: 'using.dita', planDigest: preview.planDigest });
  });

  for (const dir of [byCommand, byServer]) {
    assert.deepEqual(fs.readFileSync(path.join(dir, 'legacy.dita')), legacy, 'the GBK file is as it was, byte for byte');
    assert.ok(fs.readFileSync(path.join(dir, 'intro.dita'), 'utf8').includes('href="using.dita"'), 'the readable files were rewritten');
  }
  const bytes = (dir) => Object.fromEntries(fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f)).toString('hex')]));
  assert.deepEqual(bytes(byServer), bytes(byCommand));
});

test('dita-corpus pairs what dita-text prints for each side: nothing is lost, a DITAVAL belongs to its side, and the pairs are the library\'s', () => {
  const MAP2 = (lang, ...refs) =>
    `<?xml version="1.0" encoding="UTF-8"?>\n<map class="- map/map " xml:lang="${lang}"><title class="- topic/title ">Guide</title>\n${refs.join('\n')}\n</map>\n`;
  const PAGE = (lang, title, ...paras) =>
    `<?xml version="1.0" encoding="UTF-8"?>\n<topic class="- topic/topic " id="a" xml:lang="${lang}"><title class="- topic/title ">${title}</title><body class="- topic/body ">\n${paras.join('\n')}\n</body></topic>\n`;
  const P = (text, attrs = '') => `<p class="- topic/p "${attrs}>${text}</p>`;
  const dir = project({
    'en/guide.ditamap': MAP2('en-US', REF('a.dita')),
    'en/a.dita': PAGE('en-US', 'Install', P('Public.', ' id="pub"'), P('Admin secret.', ' audience="admin"')),
    'en/admin.ditaval': EXCLUDE_ADMIN,
    'zh/guide.ditamap': MAP2('zh-CN', REF('a.dita')),
    'zh/a.dita': PAGE('zh-CN', '安装', P('公开。', ' id="pub"'), P('管理员机密。', ' audience="admin"')),
    'zh/admin.ditaval': EXCLUDE_ADMIN,
  });

  const feedOf = (side, lang, ditaval) => {
    const r = run('dita-text', ['--map', `${side}/guide.ditamap`, '--root', side, '--lang', lang, ...(ditaval ? ['--ditaval', `${side}/admin.ditaval`] : [])], dir);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .slice(1);
  };
  const SIDES = ['--src-map', 'en/guide.ditamap', '--src-root', 'en', '--src-lang', 'en-US', '--tgt-map', 'zh/guide.ditamap', '--tgt-root', 'zh', '--tgt-lang', 'zh-CN'];
  const summary = (stderr) => {
    const m = /^(\d+) pairs? \((\d+) by id, (\d+) by position\); (\d+) blocks? not paired \((\d+) source, (\d+) target\)/m.exec(stderr);
    assert.ok(m, `no summary in: ${stderr}`);
    return { pairs: Number(m[1]), srcLeft: Number(m[5]), tgtLeft: Number(m[6]) };
  };

  // A DITAVAL for the source side only: the English admin paragraph is left out, the Chinese one is not.
  const one = run('dita-corpus', [...SIDES, '--src-ditaval', 'en/admin.ditaval'], dir);
  assert.equal(one.status, 0, one.stderr);
  const [srcFeed, tgtFeed] = [feedOf('en', 'en-US', true), feedOf('zh', 'zh-CN', false)];
  assert.equal(srcFeed.length, 2, 'dita-text leaves the admin paragraph out of the English side');
  assert.equal(tgtFeed.length, 3, 'and keeps it on the Chinese side, which has no DITAVAL');
  const { pairs, srcLeft, tgtLeft } = summary(one.stderr);
  assert.equal(pairs + srcLeft, srcFeed.length, 'every block of the source feed is paired or counted as not paired');
  assert.equal(pairs + tgtLeft, tgtFeed.length, 'so is every block of the target feed');
  assert.equal(tgtLeft, 1, 'the Chinese admin paragraph has nothing to be paired with');

  // The pairs of the command are the pairs of the library over those two feeds.
  const { pairCorpus } = require(path.join(root, 'packages', 'dita-corpus', 'dist', 'index.js'));
  const made = pairCorpus(srcFeed, tgtFeed, { srcLang: 'en-US', tgtLang: 'zh-CN' }).pairs.map((p) => `${p.by} ${p.src.file}:${p.src.line}:${p.src.element} ${p.tgt.file}:${p.tgt.line}:${p.tgt.element}`);
  const printed = one.stdout
    .split('\n')
    .filter(Boolean)
    .slice(1)
    .map((line) => JSON.parse(line))
    .map((p) => `${p.by} ${p.src.file}:${p.src.line}:${p.src.element} ${p.tgt.file}:${p.tgt.line}:${p.tgt.element}`);
  assert.deepEqual(printed, made);

  // A DITAVAL for each side: both admin paragraphs are left out, and nothing is left over.
  const both = run('dita-corpus', [...SIDES, '--src-ditaval', 'en/admin.ditaval', '--tgt-ditaval', 'zh/admin.ditaval'], dir);
  assert.equal(both.status, 0, both.stderr);
  assert.deepEqual(summary(both.stderr), { pairs: 2, srcLeft: 0, tgtLeft: 0 });
});

// ---- 5. dita-search against dita-text ---------------------------------------------------------------------------

test('dita-search finds what dita-text reads: the command and the library agree, a DITAVAL keeps text out, and a saved index answers as the project does', async () => {
  const PAGE = (...paras) =>
    `<?xml version="1.0" encoding="UTF-8"?>\n<topic class="- topic/topic " id="a" xml:lang="en-US"><title class="- topic/title ">Install</title><body class="- topic/body ">\n${paras.join('\n')}\n</body></topic>\n`;
  const P = (text, attrs = '') => `<p class="- topic/p "${attrs}>${text}</p>`;
  const dir = project({
    'guide.ditamap': MAP(REF('a.dita')),
    'a.dita': PAGE(P('Public installer notes.'), P('Admin secret installer notes.', ' audience="admin"')),
    'admin.ditaval': EXCLUDE_ADMIN,
  });
  const hitsOf = (stdout) => stdout.split('\n').filter(Boolean);

  // Without a DITAVAL both paragraphs are found; with one, the excluded paragraph is not in the index at all.
  const plain = run('dita-search', ['query', 'installer', '--map', 'guide.ditamap', '--json'], dir);
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(JSON.parse(plain.stdout).total, 2);
  const filtered = run('dita-search', ['query', 'installer', '--map', 'guide.ditamap', '--ditaval', 'admin.ditaval', '--json'], dir);
  assert.equal(filtered.status, 0, filtered.stderr);
  assert.deepEqual(JSON.parse(filtered.stdout).hits.map((h) => h.snippet), ['Public installer notes.']);
  assert.equal(hitsOf(run('dita-search', ['query', 'secret', '--map', 'guide.ditamap', '--ditaval', 'admin.ditaval'], dir).stdout).length, 0);

  // The blocks of dita-text's feed are the text the index holds: every paragraph the feed prints is found by a word of it.
  const feed = run('dita-text', ['--map', 'guide.ditamap', '--ditaval', 'admin.ditaval'], dir);
  assert.equal(feed.status, 0, feed.stderr);
  const texts = hitsOf(feed.stdout).slice(1).map((l) => JSON.parse(l).text);
  for (const text of texts) {
    const word = text.split(/\W+/).filter(Boolean)[0];
    const found = JSON.parse(run('dita-search', ['query', word, '--map', 'guide.ditamap', '--ditaval', 'admin.ditaval', '--json', '--limit', '100'], dir).stdout);
    assert.ok(found.hits.some((h) => h.snippet.includes(text) || text.includes(h.snippet.replace(/…/g, ''))), `"${text}" is not found by "${word}"`);
  }

  // The command and the library give the same hits.
  const { resolveScope } = require(path.join(root, 'packages', 'dita-text', 'dist', 'index.js'));
  const { buildSearchIndex } = require(path.join(root, 'packages', 'dita-search', 'dist', 'index.js'));
  const scope = resolveScope({ maps: [path.join(dir, 'guide.ditamap')], ditaval: path.join(dir, 'admin.ditaval'), root: dir }, undefined, dir);
  const { index, skipped } = await buildSearchIndex(scope);
  assert.deepEqual(skipped, []);
  assert.deepEqual(index.query('installer'), JSON.parse(filtered.stdout));

  // A saved index answers as the project does.
  const saved = run('dita-search', ['index', '--map', 'guide.ditamap', '--ditaval', 'admin.ditaval', '--out', 'i.json'], dir);
  assert.equal(saved.status, 0, saved.stderr);
  assert.equal(run('dita-search', ['query', 'installer', '--index', 'i.json'], dir).stdout, run('dita-search', ['query', 'installer', '--map', 'guide.ditamap', '--ditaval', 'admin.ditaval'], dir).stdout);
});

test('dita-search cuts what dita-text reads into chunks: the command and the library agree, a DITAVAL keeps text out, and every paragraph of the feed is in exactly one chunk', async () => {
  const PAGE = (...paras) =>
    `<?xml version="1.0" encoding="UTF-8"?>\n<topic class="- topic/topic " id="a" xml:lang="en-US"><title class="- topic/title ">Install</title><shortdesc class="- topic/shortdesc ">How to install.</shortdesc><body class="- topic/body ">\n${paras.join('\n')}\n</body></topic>\n`;
  const P = (text, attrs = '') => `<p class="- topic/p "${attrs}>${text}</p>`;
  const dir = project({
    'guide.ditamap': MAP(REF('a.dita')),
    'a.dita': PAGE(P('Public installer notes.'), P('Admin secret installer notes.', ' audience="admin"'), P('Last paragraph.')),
    'admin.ditaval': EXCLUDE_ADMIN,
  });
  const lines = (stdout) => stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l));

  const plain = run('dita-search', ['chunks', '--map', 'guide.ditamap'], dir);
  assert.equal(plain.status, 0, plain.stderr);
  assert.deepEqual(lines(plain.stdout)[0], { format: 'dita-chunks', version: 1 });
  assert.match(plain.stdout, /secret/);
  const filtered = run('dita-search', ['chunks', '--map', 'guide.ditamap', '--ditaval', 'admin.ditaval'], dir);
  assert.equal(filtered.status, 0, filtered.stderr);
  assert.doesNotMatch(filtered.stdout, /secret/);

  // Every paragraph that dita-text's feed has is in exactly one chunk.
  const feed = run('dita-text', ['--map', 'guide.ditamap', '--ditaval', 'admin.ditaval'], dir);
  assert.equal(feed.status, 0, feed.stderr);
  const chunks = lines(filtered.stdout).slice(1);
  for (const { text } of lines(feed.stdout).slice(1)) {
    assert.equal(chunks.filter((c) => c.text.split('\n').includes(text)).length, 1, `"${text}" is not in exactly one chunk`);
  }

  // The command and the library give the same bytes.
  const { resolveScope } = require(path.join(root, 'packages', 'dita-text', 'dist', 'index.js'));
  const { buildChunks, serializeChunks } = require(path.join(root, 'packages', 'dita-search', 'dist', 'index.js'));
  const scope = resolveScope({ maps: [path.join(dir, 'guide.ditamap')], ditaval: path.join(dir, 'admin.ditaval'), root: dir }, undefined, dir);
  const built = await buildChunks(scope);
  assert.deepEqual(built.skipped, []);
  assert.equal(serializeChunks(built.chunks), filtered.stdout);
});

// ---- 6. keys under a DITAVAL ------------------------------------------------------------------------------------

test('each map takes the text of its keys from the definitions its DITAVAL keeps, in every tool, and reuse names that definition', async () => {
  const HEAD = (lang) => `<?xml version="1.0" encoding="UTF-8"?>\n<map class="- map/map " xml:lang="${lang}"><title class="- topic/title ">Guide</title>`;
  // One definition to a line, so that the line `reuse` gives tells which definition it is.
  const KEYDEF = (key, audience, word) =>
    `  <keydef class="+ map/topicref mapgroup-d/keydef " keys="${key}" audience="${audience}" processing-role="resource-only"><topicmeta class="- map/topicmeta "><keywords class="- topic/keywords "><keyword class="- topic/keyword ">${word}</keyword></keywords></topicmeta></keydef>`;
  const PH = (key) => `<ph class="- topic/ph " keyref="${key}"/>`;
  const exclude = (audience) => `<?xml version="1.0" encoding="UTF-8"?>\n<val><prop att="audience" val="${audience}" action="exclude"/></val>\n`;
  // The admin definitions come first: the user map has to pass over the first definition of each key.
  const side = (lang, words, sentence) => ({
    'keys.ditamap': [
      HEAD(lang),
      KEYDEF('product', 'admin', words.admin.product),
      KEYDEF('product', 'user', words.user.product),
      KEYDEF('tool', 'admin', words.admin.tool),
      KEYDEF('tool', 'user', words.user.tool),
      '</map>\n',
    ].join('\n'),
    'user.ditamap': MAP(REF('keys.ditamap', ' format="ditamap"'), REF('a.dita')),
    'admin.ditamap': MAP(REF('keys.ditamap', ' format="ditamap"'), REF('a.dita')),
    'a.dita': TOPIC('a', sentence).replace('xml:lang="en"', `xml:lang="${lang}"`),
    'user.ditaval': exclude('admin'),
    'admin.ditaval': exclude('user'),
    'dita-check.json': JSON.stringify({ root: '.', maps: ['user', 'admin'].map((m) => ({ map: `${m}.ditamap`, ditaval: `${m}.ditaval` })) }),
  });
  const files = {
    en: side('en-US', { user: { product: 'Portal', tool: 'Wizard' }, admin: { product: 'Console', tool: 'Debugger' } }, `Open ${PH('product')} with ${PH('tool')}.`),
    zh: side('zh-CN', { user: { product: '门户', tool: '向导' }, admin: { product: '控制台', tool: '调试器' } }, `用${PH('product')}打开${PH('tool')}。`),
  };
  const dir = project(Object.fromEntries(Object.entries(files).flatMap(([at, inside]) => Object.entries(inside).map(([name, text]) => [`${at}/${name}`, text]))));
  const en = path.join(dir, 'en');

  // Line 1 is the XML declaration and line 2 opens the map, so the four definitions are on lines 3 to 6.
  const EDITIONS = {
    user: { en: 'Open Portal with Wizard.', zh: '用门户打开向导。', words: { product: 'Portal', tool: 'Wizard' }, lines: { product: 4, tool: 6 } },
    admin: { en: 'Open Console with Debugger.', zh: '用控制台打开调试器。', words: { product: 'Console', tool: 'Debugger' }, lines: { product: 3, tool: 5 } },
  };
  const records = (stdout) => stdout.split('\n').filter(Boolean).slice(1).map((line) => JSON.parse(line));

  await withServer(en, [], async (call) => {
    for (const maps of [['user'], ['admin'], ['user', 'admin']]) {
      const named = maps.map((m) => `${m}.ditamap`);
      const expected = maps.map((m) => EDITIONS[m].en).sort();
      const at = `the maps ${maps.join(' and ')}`;

      const text = run('dita-text', mapArgs(true, named), en);
      assert.equal(text.status, 0, `${at}: ${text.stderr}`);
      assert.deepEqual(records(text.stdout).filter((r) => r.element === 'p').map((r) => r.text).sort(), expected, `dita-text, ${at}`);

      // A word of the second key of the paragraph: reuse must follow the word, not the first key.
      for (const edition of maps) {
        const { words, lines, en: sentence } = EDITIONS[edition];
        for (const key of ['product', 'tool']) {
          const command = run('dita-search', ['query', words[key], ...mapArgs(true, named), '--json'], en);
          assert.equal(command.status, 0, `${at}: ${command.stderr}`);
          const server = await call('search', { query: words[key], maps: named });
          for (const [tool, hits] of [['dita-search', JSON.parse(command.stdout).hits], ['dita-mcp', server.hits.items]]) {
            assert.deepEqual(
              hits.map((h) => ({ text: h.snippet, maps: h.maps, reuse: h.reuse })),
              [{ text: sentence, maps: [`${edition}.ditamap`], reuse: { file: 'keys.ditamap', line: lines[key] } }],
              `${tool}, ${at}, searching "${words[key]}"`,
            );
          }
        }
      }
    }
  });

  // dita-corpus reads no config and takes one DITAVAL to a side, so each edition is a run of its own.
  for (const [edition, expected] of Object.entries(EDITIONS)) {
    const of = (prefix, at, lang) => [`--${prefix}-map`, `${at}/${edition}.ditamap`, `--${prefix}-root`, at, `--${prefix}-ditaval`, `${at}/${edition}.ditaval`, `--${prefix}-lang`, lang];
    const corpus = run('dita-corpus', [...of('src', 'en', 'en-US'), ...of('tgt', 'zh', 'zh-CN')], dir);
    assert.equal(corpus.status, 0, corpus.stderr);
    assert.deepEqual(
      records(corpus.stdout).filter((p) => p.src.element === 'p').map((p) => [p.src.text, p.tgt.text]),
      [[expected.en, expected.zh]],
      `dita-corpus, the ${edition} edition`,
    );
  }
});

test('the title of a finding is the same in the JSON of dita-check and in the check tool of dita-mcp', async () => {
  const dir = project({
    'guide.ditamap': MAP(REF('a.dita')),
    'a.dita': TOPIC('安装指南', XREF('gone.dita')),
  });
  const cli = run('dita-check', ['guide.ditamap', '--root', dir, '--json'], dir);
  const fromCli = JSON.parse(cli.stdout).findings;
  const { checkProject } = require(path.join(root, 'packages', 'dita-mcp', 'dist', 'check.js'));
  const fromTool = (await checkProject({ root: dir, maps: ['guide.ditamap'] }, undefined, dir)).findings.items;
  assert.ok(fromCli.length > 0);
  assert.equal(fromCli[0].topicTitle, '安装指南');
  assert.deepEqual(fromTool, fromCli);
});

test('the title of a publication is the same in the JSON of dita-check and in the check tool of dita-mcp', async () => {
  const PRODUCT = '<ph class="- topic/ph " keyref="product"/>';
  const dir = project({
    'guide.ditamap': MAP(
      '<keydef class="+ map/topicref mapgroup-d/keydef " keys="product"><topicmeta class="- map/topicmeta "><keywords class="- topic/keywords ">' +
        '<keyword class="- topic/keyword ">云博</keyword></keywords></topicmeta></keydef>' +
        REF('a.dita'),
    ),
    'a.dita': TOPIC('a', XREF('gone.dita')).replace('>a</title>', `>安装 ${PRODUCT}</title>`),
  });
  const cli = run('dita-check', ['guide.ditamap', '--root', dir, '--json'], dir);
  const fromCli = JSON.parse(cli.stdout).findings;
  const { checkProject } = require(path.join(root, 'packages', 'dita-mcp', 'dist', 'check.js'));
  const fromTool = (await checkProject({ root: dir, maps: ['guide.ditamap'] }, undefined, dir)).findings.items;
  assert.equal(fromCli[0].topicTitle, '安装 云博');
  assert.deepEqual(fromTool, fromCli);
});
