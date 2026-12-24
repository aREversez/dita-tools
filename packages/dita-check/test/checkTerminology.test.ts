import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { check, type Finding } from '../src/check';
import { formatText, scopeLines } from '../src/format';
import type { TermRule } from '../src/terminology';

const cli = resolve(__dirname, '..', '..', 'dist', 'cli.js');

const RULES: TermRule[] = [
  { lang: 'en', forbidden: ['click on', 'clicking on'], use: 'click', case: false, allow: [], severity: 'warning' },
  { lang: 'en', forbidden: ['Javascript'], use: 'JavaScript', case: true, allow: [], severity: 'error' },
  { lang: 'en', forbidden: ['master'], use: 'main', case: false, allow: ['master list'], severity: 'warning' },
  { lang: 'zh', forbidden: ['登陆'], use: '登录', case: false, allow: ['登陆舰'], severity: 'error' },
];

const MAP =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<map class="- map/map " xml:lang="en-US">\n' +
  '  <title class="- topic/title ">Guide</title>\n' +
  '  <topicref class="- map/topicref " href="en.dita"/>\n' +
  '  <topicref class="- map/topicref " href="zh.dita"/>\n' +
  '</map>\n';

const EN =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<topic class="- topic/topic " id="en" xml:lang="en-US">\n' +
  '<title class="- topic/title ">Clicking on Save</title>\n' +
  '<body class="- topic/body ">\n' +
  '<p class="- topic/p ">Please click on the button.</p>\n' +
  '<p class="- topic/p ">Then <b>click</b> <ph>on</ph> Cancel.</p>\n' +
  '<p class="- topic/p ">Run <codeph>click on</codeph> in a shell.</p>\n' +
  '<p class="- topic/p ">See https://example.com/click-on/guide for details.</p>\n' +
  '<p class="- topic/p ">Click on it, then click on it again.</p>\n' +
  '<p class="- topic/p ">Use Javascript or javascript.</p>\n' +
  '<p class="- topic/p ">Open the master list and the master file.</p>\n' +
  '</body>\n' +
  '</topic>\n';

const ZH =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<topic class="- topic/topic " id="zh" xml:lang="zh-CN">\n' +
  '<title class="- topic/title ">登录</title>\n' +
  '<body class="- topic/body ">\n' +
  '<p class="- topic/p ">请登录后访问登陆舰，不要登陆。</p>\n' +
  '</body>\n' +
  '</topic>\n';

const dirs: string[] = [];
function project(files: Record<string, string>): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dita-terms-')));
  dirs.push(dir);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const term = (f: Finding): string => `${f.file}:${f.line} ${f.severity} ${f.message}`;

describe('the terminology check in a project', () => {
  it('reports each forbidden use where it is written, skips code-like inline text and URLs, and leaves map titles alone', async () => {
    const dir = project({ 'guide.ditamap': MAP, 'en.dita': EN, 'zh.dita': ZH });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir, terms: RULES });
    const found = r.findings.filter((f) => f.category === 'terminology');
    assert.deepStrictEqual(found.map(term), [
      'en.dita:3 warning Use "click" instead of "clicking on"',
      'en.dita:5 warning Use "click" instead of "click on"',
      'en.dita:6 warning Use "click" instead of "click on"',
      'en.dita:9 warning Use "click" instead of "click on" (2 times)',
      'en.dita:10 error Use "JavaScript" instead of "Javascript"',
      'en.dita:11 warning Use "main" instead of "master"',
      'zh.dita:5 error Use "登录" instead of "登陆"',
    ]);
    assert.ok(found.every((f) => f.category === 'terminology'));
    assert.deepStrictEqual(r.scope?.terms, true);
    const lines = formatText(r);
    assert.ok(lines.some((l) => l.startsWith('looked for: ') && l.includes('forbidden terms')));
    assert.ok(lines.some((l) => l.startsWith('not checked: ') && l.includes('terms in map titles')));
  });

  it('does not run, and does not change the report, without terms', async () => {
    const dir = project({ 'guide.ditamap': MAP, 'en.dita': EN, 'zh.dita': ZH });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir });
    assert.ok(!r.findings.some((f) => f.category === 'terminology'));
    assert.ok(!('terms' in (r.scope ?? {})));
    assert.ok(!scopeLines(r).join('\n').includes('forbidden terms'));
  });

  it('reports a warning-only project as warnings, so the build still passes unless fail-on warning', async () => {
    const dir = project({
      'guide.ditamap': MAP,
      'en.dita': EN.replace(/<p[^>]*>Use Javascript.*?<\/p>\n/, '').replace(/<p[^>]*>Open the master.*?<\/p>\n/, ''),
      'zh.dita': ZH.replace(/<p[^>]*>请登录后.*?<\/p>\n/, ''),
    });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir, terms: [RULES[0]] });
    assert.ok(r.findings.some((f) => f.category === 'terminology' && f.severity === 'warning'));
    assert.ok(r.findings.filter((f) => f.category === 'terminology').every((f) => f.severity === 'warning'));
  });
});

describe('the terminology check through dita-check.json', () => {
  const run = (dir: string, ...args: string[]): { code: number | null; stdout: string; stderr: string } => {
    const clean: NodeJS.ProcessEnv = { ...process.env, GITHUB_WORKSPACE: undefined, CI_PROJECT_DIR: undefined };
    const r = spawnSync(process.execPath, [cli, ...args], { cwd: dir, env: clean, encoding: 'utf8' });
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const config = JSON.stringify({ root: '.', maps: ['guide.ditamap'], terms: ['terms.json'] });

  it('reads the term file named by the config and fails on an error rule', () => {
    const dir = project({
      'dita-check.json': config,
      'terms.json': JSON.stringify(RULES),
      'guide.ditamap': MAP,
      'en.dita': EN,
      'zh.dita': ZH,
    });
    const r = run(dir);
    assert.strictEqual(r.code, 1);
    assert.match(r.stdout, /en\.dita:10: error: Use "JavaScript" instead of "Javascript" \[terminology\]/);
    assert.match(r.stdout, /zh\.dita:5: error: Use "登录" instead of "登陆" \[terminology\]/);
  });

  it('names a missing or wrong term file and exits 2 before checking', () => {
    const dir = project({ 'dita-check.json': config, 'guide.ditamap': MAP, 'en.dita': EN, 'zh.dita': ZH });
    const missing = run(dir);
    assert.strictEqual(missing.code, 2);
    assert.match(missing.stderr, /terms\.json/);
    assert.strictEqual(missing.stdout, '');
    writeFileSync(join(dir, 'terms.json'), JSON.stringify([{ lang: 'en', forbidden: ['x'], use: 'y', typo: true }]));
    const wrong = run(dir);
    assert.strictEqual(wrong.code, 2);
    assert.match(wrong.stderr, /terms\.json: rules\[0\]: unknown key "typo"/);
  });
});

describe('invisible characters in a project', () => {
  it('do not hide a forbidden term on the way through the feed', async () => {
    const hidden = ['\u00AD', '\u200B', '\u200C', '\u200D', '\uFEFF'];
    const body = hidden.map((c) => `<p class="- topic/p ">Please cli${c}ck on it.</p>\n`).join('');
    const dir = project({ 'guide.ditamap': MAP, 'en.dita': EN.replace(/<p [\s\S]*(?=<\/body>)/, body), 'zh.dita': ZH });
    const r = await check(join(dir, 'guide.ditamap'), { root: dir, terms: RULES });
    const lines = r.findings.filter((f) => f.category === 'terminology' && f.file === 'en.dita' && f.line > 3).map((f) => f.line);
    assert.deepStrictEqual(lines, [5, 6, 7, 8, 9]);
  });
});
