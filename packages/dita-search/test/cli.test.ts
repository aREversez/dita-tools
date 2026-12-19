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
  it('prints a hit as file:line: snippet, best first, and a count to standard error', () => {
    const r = run(guide(), 'query', 'installer', '--map', 'guide.ditamap');
    assert.strictEqual(r.code, 0, r.err);
    assert.match(r.out, /^topics\/install\.dita:\d+: Run the installer, then restart\.\n$/);
    assert.match(r.err, /^1 hit$/m);
  });

  it('says where reused text is written', () => {
    const r = run(guide(), 'query', 'back up', '--map', 'guide.ditamap', '--in', 'topics/cn');
    assert.match(r.out, /^topics\/cn\.dita:\d+: Back up your files before you install\.  \(written at topics\/install\.dita:\d+\)\n$/);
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
    const all = run(dir, ...base).out.trim().split('\n');
    assert.ok(all.length >= 3, all.join('\n'));
    assert.strictEqual(run(dir, ...base, '--limit', '1').out.trim().split('\n').length, 1);
    assert.match(run(dir, ...base, '--limit', '1').err, /, 1 shown/);
    assert.strictEqual(run(dir, ...base, '--offset', '1').out.trim().split('\n')[0], all[1]);
    assert.ok(run(dir, ...base, '--kind', 'code').out === '', 'no code has install*');
    assert.match(run(dir, 'query', 'silent', '--map', 'guide.ditamap', '--kind', 'code').out, /setup --silent/);
    assert.ok(run(dir, ...base, '--in', 'topics/cn').out.split('\n').every((l) => l === '' || l.startsWith('topics/cn.dita')));
    assert.ok(run(dir, ...base, '--lang', 'zh').out.split('\n').every((l) => l === '' || l.startsWith('topics/cn.dita')));
    assert.ok(run(dir, ...base, '--element', 'title').out.trim().split('\n').length < all.length);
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
