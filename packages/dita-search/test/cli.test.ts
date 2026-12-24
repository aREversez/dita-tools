import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { guide, project, read, topic, tree } from './projectHelpers';

const cli = resolve(__dirname, '..', '..', 'dist', 'cli.js');
const run = (cwd: string, ...args: string[]): { code: number | null; out: string; err: string } => {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const BROKEN = { 'topics/cn.dita': '<topic id="cn"><title>坏' };

describe('dita-search', () => {
  it('prints a hit as file:line: snippet, then each publication path, best first, and a count to standard error', () => {
    const r = run(guide(), 'query', 'installer', '--map', 'guide.ditamap');
    assert.strictEqual(r.code, 0, r.err);
    assert.match(r.out, /^topics\/install\.dita:\d+: Run the installer, then restart\.\n  Guide > Install the product\n$/);
    assert.match(r.err, /^1 hit$/m);
  });

  it('prints the section after the topic and says where reused text is written', () => {
    const dir = guide({
      'topics/install.dita': topic('install', 'Install the product', '<section><title>Procedure</title><p id="warn">Back up your files before you install.</p></section>'),
      'topics/cn.dita': topic('cn', '安装产品', '<p conref="install.dita#install/warn"/><p>运行安装程序，然后重新启动。</p>', 'zh-CN'),
      'guide.ditamap': '<?xml version="1.0" encoding="UTF-8"?>\n<map><title>Guide</title><topicref href="topics/install.dita" navtitle="Installing"/><topicref href="topics/cn.dita" navtitle="安装"/></map>\n',
    });
    const r = run(dir, 'query', 'back up', '--map', 'guide.ditamap', '--in', 'topics/cn');
    assert.match(r.out, /^topics\/cn\.dita:\d+: Back up your files before you install\.  \(written at topics\/install\.dita:\d+\)\n  Guide > 安装 > 安装产品\n$/);
    const own = run(dir, 'query', 'back up', '--map', 'guide.ditamap', '--in', 'topics/install');
    assert.match(own.out, /^topics\/install\.dita:\d+: Back up your files before you install\.\n  Guide > Installing > Install the product > Procedure\n$/);
  });

  it('prints the topics of a nested hit outermost first, each once', () => {
    const dir = guide({
      'topics/install.dita': '<?xml version="1.0" encoding="UTF-8"?>\n<topic id="a"><title>Outer</title><topic id="b"><title>Inner</title><body><section><title>Sec</title><p>Find the needle.</p></section></body></topic></topic>\n',
    });
    const r = run(dir, 'query', 'needle', '--map', 'guide.ditamap');
    assert.match(r.out, /\n  Guide > Outer > Inner > Sec\n$/);
  });

  it('prints JSON with --json', () => {
    const r = run(guide(), 'query', 'installer', '--map', 'guide.ditamap', '--json');
    const result = JSON.parse(r.out) as { total: number; hits: { file: string; maps: string[] }[] };
    assert.strictEqual(result.total, 1);
    assert.deepStrictEqual([result.hits[0].file, result.hits[0].maps], ['topics/install.dita', ['guide.ditamap']]);
  });

  it('filters, limits and pages', () => {
    const dir = guide();
    const base = ['query', 'install*', '--map', 'guide.ditamap'];
    const hitLines = (out: string): string[] => out.split('\n').filter((l) => l !== '' && !l.startsWith('  '));
    const all = hitLines(run(dir, ...base).out);
    assert.ok(all.length >= 3, all.join('\n'));
    assert.strictEqual(hitLines(run(dir, ...base, '--limit', '1').out).length, 1);
    assert.match(run(dir, ...base, '--limit', '1').err, /, 1 shown/);
    assert.strictEqual(hitLines(run(dir, ...base, '--offset', '1').out)[0], all[1]);
    assert.ok(run(dir, ...base, '--kind', 'code').out === '', 'no code has install*');
    assert.match(run(dir, 'query', 'silent', '--map', 'guide.ditamap', '--kind', 'code').out, /setup --silent/);
    const onlyCn = (out: string): boolean => out.split('\n').every((l) => l === '' || l.startsWith('topics/cn.dita') || l.startsWith('  '));
    assert.ok(onlyCn(run(dir, ...base, '--in', 'topics/cn').out));
    assert.ok(onlyCn(run(dir, ...base, '--lang', 'zh').out));
    assert.ok(hitLines(run(dir, ...base, '--element', 'title').out).length < all.length);
  });

  it('finds nothing with exit code 0', () => {
    const r = run(guide(), 'query', 'nonexistentword', '--map', 'guide.ditamap');
    assert.deepStrictEqual([r.code, r.out], [0, '']);
    assert.match(r.err, /^0 hits$/m);
  });

  it('writes an index and answers from it, with the same hits as from the project', () => {
    const dir = guide();
    const made = run(dir, 'index', '--map', 'guide.ditamap', '--out', 'search-index.json');
    assert.strictEqual(made.code, 0, made.err);
    assert.strictEqual(made.out, '');
    assert.match(made.err, /\d+ blocks indexed$/m);
    assert.strictEqual(JSON.parse(read(dir, 'search-index.json')).format, 'dita-search-index');
    for (const q of ['installer', 'back up', 'install*']) {
      assert.strictEqual(run(dir, 'query', q, '--index', 'search-index.json').out, run(dir, 'query', q, '--map', 'guide.ditamap').out, q);
    }
  });

  it('writes nothing but the index it is told to write', () => {
    const dir = guide();
    const before = tree(dir);
    run(dir, 'query', 'installer', '--map', 'guide.ditamap');
    assert.deepStrictEqual(tree(dir), before);
    run(dir, 'index', '--map', 'guide.ditamap', '--out', 'i.json');
    assert.deepStrictEqual(tree(dir), [...before, 'i.json'].sort());
  });

  it('reads the maps and the root from dita-check.json', () => {
    const dir = guide({ 'dita-check.json': '{"maps":["guide.ditamap"]}' });
    assert.match(run(dir, 'query', 'installer').out, /^topics\/install\.dita:/);
  });

  it('applies a DITAVAL', () => {
    const dir = guide({
      'topics/install.dita': topic('install', 'Install the product', '<p>Run the installer.</p><p audience="admin">Admin only secret.</p>'),
      'user.ditaval': '<val><prop att="audience" val="admin" action="exclude"/></val>',
    });
    assert.strictEqual(run(dir, 'query', 'secret', '--map', 'guide.ditamap').out.length > 0, true);
    assert.strictEqual(run(dir, 'query', 'secret', '--map', 'guide.ditamap', '--ditaval', 'user.ditaval').out, '');
  });

  it('exits with 1 and says the index is incomplete when a topic could not be read; the hits are still printed', () => {
    const dir = guide(BROKEN);
    const r = run(dir, 'query', 'installer', '--map', 'guide.ditamap');
    assert.strictEqual(r.code, 1);
    assert.match(r.out, /install\.dita/);
    assert.match(r.err, /^error: .*cn\.dita/m);
    assert.match(r.err, /^warning: the index is incomplete: 1 topic not read/m);
    assert.match(r.err, /1 hit; the index is incomplete$/m);
  });

  it('writes the index of an incomplete project, and exits with 1', () => {
    const dir = guide(BROKEN);
    const r = run(dir, 'index', '--map', 'guide.ditamap', '--out', 'i.json');
    assert.strictEqual(r.code, 1);
    assert.match(r.err, /blocks indexed \(incomplete\)$/m);
    assert.strictEqual(run(dir, 'query', 'installer', '--index', 'i.json').code, 0, 'a file is a file: the warning belongs to the run that made it');
  });

  describe('chunks', () => {
    type Line = { id: string; file: string; kind: string; text: string; section: string[]; maps: string[]; lang: string | null; prev?: string; next?: string; topic: { title: string } };
    const feed = (out: string): { record: unknown; chunks: Line[] } => {
      const lines = out.trimEnd().split('\n').map((l) => JSON.parse(l) as unknown);
      return { record: lines[0], chunks: lines.slice(1) as Line[] };
    };

    it('prints the format record and a chunk a line, and counts them to standard error', () => {
      const r = run(guide(), 'chunks', '--map', 'guide.ditamap');
      assert.strictEqual(r.code, 0, r.err);
      const { record, chunks } = feed(r.out);
      assert.deepStrictEqual(record, { format: 'dita-chunks', version: 1 });
      assert.deepStrictEqual(chunks.map((c) => [c.file, c.kind, c.topic.title]), [
        ['topics/cn.dita', 'topic', '安装产品'],
        ['topics/cn.dita', 'section', '安装产品'],
        ['topics/install.dita', 'topic', 'Install the product'],
        ['topics/install.dita', 'section', 'Install the product'],
      ]);
      assert.match(r.err, /^4 chunks$/m);
    });

    it('puts the reused paragraph where it appears, keeps the code block whole, and names the language', () => {
      const { chunks } = feed(run(guide(), 'chunks', '--map', 'guide.ditamap').out);
      assert.strictEqual(chunks[1].text, 'Back up your files before you install.\n运行安装程序，然后重新启动。');
      assert.strictEqual(chunks[3].text, 'Back up your files before you install.\nRun the installer, then restart.\nsetup --silent');
      assert.deepStrictEqual([chunks[1].lang, chunks[3].lang, chunks[3].maps], ['zh-CN', 'en-US', ['guide.ditamap']]);
    });

    it('chains the chunks of a topic with prev and next', () => {
      const { chunks } = feed(run(guide(), 'chunks', '--map', 'guide.ditamap').out);
      assert.deepStrictEqual([chunks[2].prev, chunks[2].next, chunks[3].prev, chunks[3].next], [undefined, chunks[3].id, chunks[2].id, undefined]);
    });

    it('splits with --max-chars, and not inside a block', () => {
      const dir = guide();
      const small = feed(run(dir, 'chunks', '--map', 'guide.ditamap', '--max-chars', '40').out).chunks;
      assert.ok(small.length > 4);
      assert.ok(small.some((c) => c.text === 'setup --silent'));
    });

    it('gives the same bytes twice, and writes to --out instead of standard output', () => {
      const dir = guide();
      const a = run(dir, 'chunks', '--map', 'guide.ditamap');
      assert.strictEqual(run(dir, 'chunks', '--map', 'guide.ditamap').out, a.out);
      const before = tree(dir);
      const w = run(dir, 'chunks', '--map', 'guide.ditamap', '--out', 'chunks.jsonl');
      assert.deepStrictEqual([w.code, w.out], [0, '']);
      assert.strictEqual(read(dir, 'chunks.jsonl'), a.out);
      assert.deepStrictEqual(tree(dir), [...before, 'chunks.jsonl'].sort());
    });

    it('writes nothing without --out', () => {
      const dir = guide();
      const before = tree(dir);
      run(dir, 'chunks', '--map', 'guide.ditamap');
      assert.deepStrictEqual(tree(dir), before);
    });

    it('exits with 1 when a topic could not be read, and still writes the chunks it has', () => {
      const r = run(guide(BROKEN), 'chunks', '--map', 'guide.ditamap');
      assert.strictEqual(r.code, 1);
      assert.match(r.err, /^warning: the chunks are incomplete: 1 topic not read/m);
      assert.deepStrictEqual(feed(r.out).chunks.map((c) => c.file), ['topics/install.dita', 'topics/install.dita']);
    });

    it('applies a DITAVAL', () => {
      const dir = guide({
        'topics/install.dita': topic('install', 'Install the product', '<p>Run the installer.</p><p audience="admin">Admin only secret.</p>'),
        'user.ditaval': '<val><prop att="audience" val="admin" action="exclude"/></val>',
      });
      assert.match(run(dir, 'chunks', '--map', 'guide.ditamap').out, /secret/);
      assert.doesNotMatch(run(dir, 'chunks', '--map', 'guide.ditamap', '--ditaval', 'user.ditaval').out, /secret/);
    });

    it('is in the usage text', () => {
      assert.match(run(guide(), '--help').out, /dita-search chunks/);
    });
  });

  it('exits with 2 and says why when it cannot do what it was asked', () => {
    const dir = guide({ 'typo.json': '{"mapps":[]}' });
    const fails = (re: RegExp, ...args: string[]): void => {
      const r = run(dir, ...args);
      assert.strictEqual(r.code, 2, `${args.join(' ')}: ${r.err}`);
      assert.match(r.err, re);
    };
    fails(/no such file/, 'query', 'x', '--map', 'missing.ditamap');
    fails(/no such file/, 'query', 'x', '--index', 'missing.json');
    fails(/the query has no words/, 'query', '*', '--map', 'guide.ditamap');
    fails(/run dita-search --help/, 'query');
    fails(/unknown key/, 'query', 'x', '--map', 'guide.ditamap', '--config', 'typo.json');
    assert.strictEqual(run(project({ 'bad.json': '{ not json' }), 'query', 'x', '--index', 'bad.json').code, 2);
    assert.strictEqual(run(project({ 'bad.json': '{"format":"other"}' }), 'query', 'x', '--index', 'bad.json').code, 2);
  });

  it('prints the usage and the version', () => {
    assert.match(run(guide(), '--help').out, /^usage: dita-search query/);
    assert.match(run(guide(), '--version').out, /^\d+\.\d+\.\d+\n$/);
    assert.strictEqual(run(guide(), '--help').code, 0);
  });
});
