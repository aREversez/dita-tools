import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { IssueCategory } from '@dita-viewer/core';
import { checkMaps, checkProject } from '../src/check';
import type { Config } from '../src/config';
import { fixture, projectConfig, projectDir } from './fixtures';

describe('the check tool', () => {
  it('reports the broken reference of the project, with the file and line that hold it', async () => {
    const result = await checkProject({}, projectConfig(), projectDir);
    assert.deepStrictEqual(result.maps, ['guide.ditamap']);
    const missing = result.findings.items.find((f) => f.category === 'missing-reference');
    assert.ok(missing);
    assert.strictEqual(missing.file, 'install.dita');
    assert.strictEqual(missing.line, 9);
    assert.strictEqual(missing.severity, 'error');
    assert.match(missing.message, /missing\.dita/);
  });

  it('takes the switches of dita-check.json, so that it reports what CI reports', async () => {
    const config: Config = { ...projectConfig(), checks: { reportUnreferencedLinks: false } };
    const result = await checkProject({}, config, projectDir);
    assert.ok(result.findings.total > 0);
    assert.deepStrictEqual(result.findings.items.filter((f) => f.category === 'unreferenced-link'), []);
  });

  it('pages the findings and says where the next page starts', async () => {
    const all = await checkProject({}, projectConfig(), projectDir);
    const first = await checkProject({ limit: 1 }, projectConfig(), projectDir);
    assert.strictEqual(first.findings.items.length, 1);
    assert.strictEqual(first.findings.total, all.findings.total);
    assert.strictEqual(first.findings.hasMore, true);
    assert.strictEqual(first.findings.nextOffset, 1);
  });

  it('lists no refused file when every reference stays inside the root', async () => {
    const result = await checkProject({}, projectConfig(), projectDir);
    assert.deepStrictEqual(result.refused, []);
  });

  it('names a file it could not read, so that no findings is not taken for a clean file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dita-check-unreadable-'));
    try {
      writeFileSync(
        join(dir, 'g.ditamap'),
        '<map class="- map/map "><topicref class="- map/topicref " href="bad.dita"/></map>',
      );
      mkdirSync(join(dir, 'bad.dita'));
      const result = await checkProject({ root: dir, maps: ['g.ditamap'] }, undefined, dir);
      assert.deepStrictEqual(result.unreadable, ['bad.dita']);
      assert.ok(result.warnings?.some((w) => /could not be read/.test(w)));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps the analysis inside the root: a reference that leaves it is an error where it is written', async () => {
    const repo = fixture('outside-root', 'repo');
    const result = await checkMaps([{ map: join(repo, 'docs', 'guide.ditamap') }], { root: repo });
    assert.ok(result.findings.some((f) => f.category === 'missing-reference' && f.file === 'docs/guide.ditamap' && f.line === 4));
    assert.deepStrictEqual(result.refused, ['../secret.dita']);
  });

  it('reports a conref loop between two topics as a conref-cycle error', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dita-mcp-loop-'));
    try {
      writeFileSync(
        join(dir, 'g.ditamap'),
        '<map class="- map/map "><topicref class="- map/topicref " href="a.dita"/><topicref class="- map/topicref " href="b.dita"/></map>',
      );
      writeFileSync(
        join(dir, 'a.dita'),
        '<topic class="- topic/topic " id="a"><title class="- topic/title ">A</title><body class="- topic/body "><p class="- topic/p " id="pa" conref="b.dita#b/pb"/></body></topic>',
      );
      writeFileSync(
        join(dir, 'b.dita'),
        '<topic class="- topic/topic " id="b"><title class="- topic/title ">B</title><body class="- topic/body "><p class="- topic/p " id="pb" conref="a.dita#a/pa"/></body></topic>',
      );
      const result = await checkMaps([{ map: join(dir, 'g.ditamap') }], { root: dir });
      assert.deepStrictEqual(
        result.findings.filter((f) => f.category === 'conref-cycle').map((f) => `${f.file}:${f.line} ${f.severity}`),
        ['a.dita:1 error', 'b.dita:1 error'],
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses a map that is not there, naming it', async () => {
    await assert.rejects(checkProject({ maps: ['nope.ditamap'] }, undefined, projectDir), /nope\.ditamap: no such file/);
  });

  it('refuses a root that is not a folder', async () => {
    await assert.rejects(checkProject({ root: join(projectDir, 'guide.ditamap') }, undefined, projectDir), /not a folder/);
  });

  describe('filters', () => {
    it('keeps findings at least as severe as asked, so that "errors" needs one call', async () => {
      const errors = await checkProject({ severity: 'error' }, projectConfig(), projectDir);
      assert.deepStrictEqual(errors.findings.items.map((f) => f.severity), ['error']);
      const warnings = await checkProject({ severity: 'warning' }, projectConfig(), projectDir);
      assert.deepStrictEqual(warnings.findings.items.map((f) => f.severity).sort(), ['error', 'warning']);
    });

    it('keeps one category', async () => {
      const result = await checkProject({ category: 'missing-reference' }, projectConfig(), projectDir);
      assert.deepStrictEqual(result.findings.items.map((f) => f.category), ['missing-reference']);
      assert.strictEqual(result.findings.total, 1);
    });

    it('keeps findings under a file or folder prefix, relative to the root', async () => {
      assert.strictEqual((await checkProject({ filePrefix: 'install.dita' }, projectConfig(), projectDir)).findings.total, 2);
      assert.strictEqual((await checkProject({ filePrefix: 'images' }, projectConfig(), projectDir)).findings.total, 0);
      assert.strictEqual((await checkProject({ filePrefix: '.\\install.dita' }, projectConfig(), projectDir)).findings.total, 2);
    });

    it('pages what the filters kept, so total is the filtered count', async () => {
      const result = await checkProject({ severity: 'error', limit: 1 }, projectConfig(), projectDir);
      assert.strictEqual(result.findings.total, 1);
      assert.strictEqual(result.findings.hasMore, false);
    });

    it('keeps nothing for a category no finding has, instead of failing', async () => {
      // A client may send any string; core's own union only names the categories it knows.
      const result = await checkProject({ category: 'nope' as IssueCategory }, projectConfig(), projectDir);
      assert.deepStrictEqual(result.findings.items, []);
      assert.strictEqual(result.findings.total, 0);
    });
  });
});

describe('the checks dita-check adds to core', () => {
  const HEAD_MAP = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd">\n';
  const HEAD_TOPIC = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n';
  const map = (...body: string[]): string => `${HEAD_MAP}<map><title>Guide</title>\n${body.join('\n')}\n</map>\n`;
  const topic = (id: string, body = ''): string => `${HEAD_TOPIC}<topic id="${id}"><title>${id}</title><body>${body}</body></topic>\n`;
  const created: string[] = [];
  const project = (files: Record<string, string>): string => {
    const dir = mkdtempSync(join(tmpdir(), 'dita-mcp-check-'));
    created.push(dir);
    for (const [path, text] of Object.entries(files)) {
      const full = join(dir, path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, text);
    }
    return dir;
  };
  after(() => {
    for (const dir of created) rmSync(dir, { recursive: true, force: true });
  });

  it('reports a conkeyref path and a longdescref that are not there, as the command line does', async () => {
    const dir = project({
      'guide.ditamap': map('<keydef keys="k" href="lib.dita"/>', '<topicref href="a.dita"/>', '<topicref href="lib.dita"/>'),
      'lib.dita': topic('lib', '<p id="present">present</p>'),
      'a.dita': topic('a', '<p conkeyref="k/present">ok</p><p conkeyref="k/missing">fallback</p><p><image href="pic.png" longdescref="missing.png"/></p>'),
      'pic.png': '',
    });
    const result = await checkMaps([{ map: join(dir, 'guide.ditamap') }], { root: dir });
    const messages = result.findings.map((f) => `${f.category}: ${f.message}`);
    assert.ok(messages.includes('invalid-id-reference: Referenced ID path "lib/missing" not found'), messages.join(' | '));
    assert.ok(messages.includes('missing-resource: Referenced resource not found: missing.png'), messages.join(' | '));
    assert.ok(!messages.some((m) => m.includes('present')), messages.join(' | '));
  });

  it('does not report the same topic id or key in two maps that never share a publication', async () => {
    const dir = project({
      'maps/en.ditamap': map('<keydef keys="product" href="../topics/en/overview.dita"/>', '<topicref href="../topics/en/overview.dita"/>'),
      'maps/zh.ditamap': map('<keydef keys="product" href="../topics/zh/overview.dita"/>', '<topicref href="../topics/zh/overview.dita"/>'),
      'topics/en/overview.dita': topic('overview'),
      'topics/zh/overview.dita': topic('overview'),
    });
    const both = await checkMaps([{ map: join(dir, 'maps', 'en.ditamap') }, { map: join(dir, 'maps', 'zh.ditamap') }], { root: dir });
    const duplicates = (r: typeof both): string[] => r.findings.filter((f) => f.category === 'duplicate-id' || f.category === 'duplicate-key').map((f) => `${f.file} ${f.category}`);
    assert.deepStrictEqual(duplicates(both), []);

    writeFileSync(join(dir, 'maps', 'all.ditamap'), map('<topicref href="../topics/en/overview.dita"/>', '<topicref href="../topics/zh/overview.dita"/>'));
    const one = await checkMaps([{ map: join(dir, 'maps', 'all.ditamap') }], { root: dir });
    assert.ok(duplicates(one).some((d) => /duplicate-id$/.test(d)), duplicates(one).join(' | '));
  });
});

// 测试 in GBK.
const GBK = Buffer.from([0xb2, 0xe2, 0xca, 0xd4]);
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const topic = (id: string, title: Buffer | string, encoding = 'UTF-8'): Buffer =>
  Buffer.concat([
    Buffer.from(`<?xml version="1.0" encoding="${encoding}"?>\n<topic class="- topic/topic " id="${id}"><title class="- topic/title ">`),
    Buffer.from(title),
    Buffer.from('</title></topic>\n'),
  ]);
const mapOf = (...hrefs: string[]): string =>
  `${HEAD}<map class="- map/map "><title class="- topic/title ">G</title>\n${hrefs.map((h) => `<topicref class="- map/topicref " href="${h}"/>`).join('\n')}\n</map>\n`;
const temporary = (files: Record<string, Buffer | string>): string => {
  const dir = mkdtempSync(join(tmpdir(), 'dita-encoding-'));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return dir;
};

describe('a file that is not UTF-8', () => {
  it('is warned about as dita-check warns about it', async () => {
    const dir = temporary({ 'g.ditamap': mapOf('a.dita', 'b.dita'), 'a.dita': topic('a', GBK, 'GBK'), 'b.dita': topic('b', 'x \uFFFD y') });
    try {
      const r = await checkMaps([{ map: join(dir, 'g.ditamap') }], { root: dir });
      assert.deepStrictEqual(r.findings.map((f) => `${f.file}:${f.line} ${f.severity} ${f.category}`), ['a.dita:1 warning non-utf8-file']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
