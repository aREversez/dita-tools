import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { read, map, project, topic } from './helpers';

const cli = resolve(__dirname, '..', '..', 'dist', 'cli.js');
const run = (cwd: string, ...args: string[]): { code: number | null; out: string; err: string } => {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const lines = (out: string): Record<string, unknown>[] => out.split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
/** The blocks of a feed: its lines without the format record on the first. */
const records = (out: string): Record<string, unknown>[] => lines(out).slice(1);

describe('dita-text', () => {
  const ok = (): string => project({ 'guide.ditamap': map('a.dita'), 'a.dita': topic('a', 'Hello') });

  it('exits 1 and names a topic that is not UTF-8, instead of printing replacement characters with exit 0', () => {
    const dir = project({ 'guide.ditamap': map('legacy.dita', 'a.dita'), 'a.dita': topic('a', 'Hello') });
    writeFileSync(join(dir, 'legacy.dita'), Buffer.concat([Buffer.from('<topic id="l"><title>'), Buffer.from([0xb2, 0xe2, 0xca, 0xd4]), Buffer.from('</title></topic>\n')]));
    const r = run(dir, '--map', 'guide.ditamap');
    assert.strictEqual(r.code, 1, r.err);
    assert.match(r.err, /^error: legacy\.dita: is not valid UTF-8/m);
    assert.ok(!r.out.includes('\uFFFD'));
    assert.deepStrictEqual([...new Set(records(r.out).map((x) => x.file))], ['a.dita']);
  });

  it('prints the feed to standard output and a summary to standard error', () => {
    const r = run(ok(), '--map', 'guide.ditamap');
    assert.strictEqual(r.code, 0, r.err);
    assert.deepStrictEqual(records(r.out).map((x) => [x.file, x.element, x.text]), [['a.dita', 'title', 'a'], ['a.dita', 'p', 'Hello']]);
    assert.match(r.err, /^2 text blocks from 1 topic$/m);
  });

  it('starts the feed with the format record, and every line after it is a block of the shape the README promises', () => {
    const r = run(ok(), '--map', 'guide.ditamap');
    assert.strictEqual(r.out.split('\n')[0], '{"format":"dita-text","version":1}');
    const all = lines(r.out);
    assert.deepStrictEqual(all[0], { format: 'dita-text', version: 1 });
    for (const block of all.slice(1)) {
      assert.deepStrictEqual(['file', 'line', 'element', 'lang', 'text'].filter((k) => !(k in block)), []);
      assert.ok(!('format' in block));
    }
    assert.match(r.err, /^2 text blocks from 1 topic$/m);
  });

  it('writes the format record to a file made with --out as well', () => {
    const dir = ok();
    run(dir, '--map', 'guide.ditamap', '--out', 'feed.jsonl');
    assert.strictEqual(read(dir, 'feed.jsonl').split('\n')[0], '{"format":"dita-text","version":1}');
  });

  it('prints the format record alone for a project with no text, so the run can be told from a failed one', () => {
    const dir = project({ 'guide.ditamap': map() });
    const r = run(dir, '--map', 'guide.ditamap');
    assert.strictEqual(r.code, 0, r.err);
    assert.strictEqual(r.out, '{"format":"dita-text","version":1}\n');
    assert.match(r.err, /^0 text blocks from 0 topics$/m);
  });

  it('writes the feed to a file with --out, and standard output stays empty', () => {
    const dir = ok();
    const r = run(dir, '--map', 'guide.ditamap', '--out', 'feed.jsonl');
    assert.strictEqual(r.code, 0, r.err);
    assert.strictEqual(r.out, '');
    assert.strictEqual(records(read(dir, 'feed.jsonl')).length, 2);
  });

  it('takes the language of --lang for text that nothing else gives one', () => {
    const r = run(ok(), '--map', 'guide.ditamap', '--lang', 'en-US');
    assert.deepStrictEqual([...new Set(records(r.out).map((x) => x.lang))], ['en-US']);
  });

  it('takes its maps from dita-check.json when none is named', () => {
    const dir = project({ 'dita-check.json': '{ "maps": ["guide.ditamap"] }', 'guide.ditamap': map('a.dita'), 'a.dita': topic('a', 'Hello') });
    assert.strictEqual(run(dir).code, 0);
    assert.strictEqual(records(run(dir).out).length, 2);
  });

  it('exits with 1, with the feed of what it could read, when a topic cannot be read', () => {
    const dir = project({ 'guide.ditamap': map('bad.dita', 'a.dita'), 'bad.dita': '<topic id="x"><title>Oops</topic>', 'a.dita': topic('a') });
    const r = run(dir, '--map', 'guide.ditamap');
    assert.strictEqual(r.code, 1);
    assert.match(r.err, /^error: bad\.dita: /m);
    assert.match(r.err, /1 not read/);
    assert.ok(records(r.out).some((x) => x.file === 'a.dita'));
  });

  it('exits with 0 and warns when a reference filled in nothing', () => {
    const dir = project({ 'guide.ditamap': map('a.dita'), 'a.dita': topic('a').replace('<p>', '<p><ph keyref="nokey"/>') });
    const r = run(dir, '--map', 'guide.ditamap');
    assert.strictEqual(r.code, 0);
    assert.match(r.err, /^warning: a\.dita:\d+: keyref "nokey" filled in nothing \(undefinedKey\)$/m);
  });

  it('exits with 2 and says why when it cannot run', () => {
    const dir = ok();
    const none = run(dir);
    assert.strictEqual(none.code, 2);
    assert.match(none.err, /no map/);
    const missing = run(dir, '--map', 'nope.ditamap');
    assert.strictEqual(missing.code, 2);
    assert.match(missing.err, /nope\.ditamap: no such file/);
    const bad = run(dir, '--bogus');
    assert.strictEqual(bad.code, 2);
    assert.match(bad.err, /unknown option --bogus[\s\S]*run dita-text --help/);
  });

  it('prints its usage and its version', () => {
    const dir = ok();
    assert.match(run(dir, '--help').out, /^usage: dita-text \[options\]/);
    assert.match(run(dir, '--version').out, /^\d+\.\d+\.\d+\n$/);
  });

  it('warns on standard error that a guessed root left topics out of the feed', () => {
    const dir = project({ 'maps/book.ditamap': map('../topics/a.dita'), 'topics/a.dita': topic('a', 'Hello') });
    const r = run(dir, '--map', 'maps/book.ditamap');
    assert.deepStrictEqual(records(r.out), []); // the format record is all there is
    assert.match(r.err, /^warning: no repository was found above the map/m);
    assert.strictEqual(run(dir, '--map', 'maps/book.ditamap', '--root', '.').code, 0);
  });
});
