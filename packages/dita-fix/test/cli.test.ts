import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { map, project, read, topic } from './helpers';

const cli = resolve(__dirname, '..', '..', 'dist', 'cli.js');
const run = (cwd: string, ...args: string[]): { code: number | null; out: string; err: string } => {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

describe('dita-fix', () => {
  const broken = (): string =>
    project({ 'guide.ditamap': map('intro.dita', 'usage.dita'), 'topics/intro.dita': topic('intro'), 'usage.dita': topic('usage') });

  it('shows what it would do and leaves the files alone unless --write is given', () => {
    const dir = broken();
    const r = run(dir, 'links', '--map', 'guide.ditamap');
    assert.strictEqual(r.code, 0, r.err);
    assert.match(r.out, /Would repair 1 missing file, 1 reference/);
    assert.match(r.out, /Dry run: nothing was written\. Run again with --write/);
    assert.ok(read(dir, 'guide.ditamap').includes('href="intro.dita"'));
  });

  it('repairs with --write, and has nothing to do the second time', () => {
    const dir = broken();
    assert.strictEqual(run(dir, 'links', '--map', 'guide.ditamap', '--write').code, 0);
    assert.ok(read(dir, 'guide.ditamap').includes('href="topics/intro.dita"'));
    const again = run(dir, 'links', '--map', 'guide.ditamap', '--write');
    assert.strictEqual(again.code, 0);
    assert.match(again.out, /Nothing to change/);
  });

  it('exits with 1 when a broken reference is left that needs a decision', () => {
    const dir = project({ 'guide.ditamap': map('gone.dita') });
    const r = run(dir, 'links', '--map', 'guide.ditamap');
    assert.strictEqual(r.code, 1);
    assert.match(r.out, /gone\.dita {2}\(1 reference\): nothing of that name in the project/);
    assert.match(r.out, /Nothing was written: the references above need a decision first\./);
  });

  it('lists a reference into a git submodule instead of pointing it at a same-named file of this repository', () => {
    const dir = project({
      '.gitmodules': '[submodule "spec"]\n\tpath = deps/spec\n',
      'guide.ditamap': map('intro.dita'),
      'intro.dita': topic('intro', '<xref href="deps/spec/terminology.dita"/>'),
      'specification/terminology.dita': topic('terminology'),
    });
    const r = run(dir, 'links', '--map', 'guide.ditamap');
    assert.strictEqual(r.code, 1);
    assert.match(r.out, /deps\/spec\/terminology\.dita {2}\(1 reference\): inside a git submodule/);
    assert.ok(!r.out.includes('Would repair'));
    assert.ok(!r.out.includes('Dry run'));

    const before = read(dir, 'intro.dita');
    const w = run(dir, 'links', '--map', 'guide.ditamap', '--write');
    assert.strictEqual(w.code, 1);
    assert.strictEqual(read(dir, 'intro.dita'), before);
  });

  it('renames with --write and prints JSON on request', () => {
    const dir = project({ 'guide.ditamap': map('a.dita'), 'a.dita': topic('a') });
    const dry = run(dir, 'rename', 'a.dita', 'b.dita', '--map', 'guide.ditamap', '--json');
    assert.strictEqual(dry.code, 0, dry.err);
    const parsed = JSON.parse(dry.out) as { command: string; dryRun: boolean; from: string; to: string; edits: unknown[] };
    assert.deepStrictEqual([parsed.command, parsed.dryRun, parsed.from, parsed.to, parsed.edits.length], ['rename', true, 'a.dita', 'b.dita', 1]);
    assert.ok(existsSync(join(dir, 'a.dita')));

    assert.strictEqual(run(dir, 'rename', 'a.dita', 'b.dita', '--map', 'guide.ditamap', '--write').code, 0);
    assert.ok(existsSync(join(dir, 'b.dita')) && !existsSync(join(dir, 'a.dita')));
    assert.ok(read(dir, 'guide.ditamap').includes('href="b.dita"'));
  });

  it('exits with 2 and says why when it cannot run', () => {
    const dir = project({ 'guide.ditamap': map('a.dita'), 'a.dita': topic('a') });
    const none = run(dir, 'links');
    assert.strictEqual(none.code, 2);
    assert.match(none.err, /no map/);
    const bad = run(dir, 'wat');
    assert.strictEqual(bad.code, 2);
    assert.match(bad.err, /unknown command "wat"/);
  });

  it('takes the maps of dita-check.json', () => {
    const dir = project({
      'dita-check.json': JSON.stringify({ maps: ['guide.ditamap'] }),
      'guide.ditamap': map('intro.dita'),
      'topics/intro.dita': topic('intro'),
    });
    const r = run(dir, 'links');
    assert.strictEqual(r.code, 0, r.err);
    assert.match(r.out, /Would repair 1 missing file/);
  });

  it('prints its usage and version', () => {
    const dir = broken();
    assert.match(run(dir, '--help').out, /usage: dita-fix links/);
    assert.match(run(dir, '--version').out, /^\d+\.\d+\.\d+\n$/);
  });

  it('finds the topics beside a map\'s folder outside a repository, and repairs a moved one with --write', () => {
    const dir = project({
      'maps/book.ditamap': map('../topics/keep.dita', '../topics/real.dita'),
      'topics/keep.dita': topic('keep'),
      'moved/real.dita': topic('real'),
    });
    const r = run(dir, 'links', '--map', 'maps/book.ditamap', '--write');
    assert.strictEqual(r.code, 0, r.err + r.out);
    assert.ok(read(dir, 'maps/book.ditamap').includes('href="../moved/real.dita"'));
  });

  it('says that the root is a guess when nothing of what the map names exists outside it to grow to', () => {
    const dir = project({ 'maps/book.ditamap': map('../topics/real.dita'), 'moved/real.dita': topic('real') });
    const r = run(dir, 'links', '--map', 'maps/book.ditamap', '--json');
    assert.strictEqual(r.code, 1);
    const warnings = (JSON.parse(r.out) as { warnings: string[] }).warnings;
    assert.strictEqual(warnings.length, 1);
    assert.match(warnings[0], /--root/);
  });
});
