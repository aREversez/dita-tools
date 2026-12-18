import * as assert from 'node:assert';
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { MAX_INDEXED_FILES, OUTPUT_FOLDERS, sameEntry, unreadableCodes, unreadableNames, walkFiles, type ListFolder } from '../src';
import { link, project } from './helpers';

describe('the files under a folder', () => {
  const layout = (): Record<string, string> => ({
    'b.dita': '',
    'a.dita': '',
    'topics/x.dita': '',
    'node_modules/pkg/y.dita': '',
    '.git/config': '',
    'out/built.dita': '',
    'topics/out/kept.dita': '',
  });
  const names = (dir: string, paths: string[]): string[] => paths.map((p) => relative(dir, p).split('\\').join('/'));

  it('lists them by path, leaving out node_modules and .git', () => {
    const dir = project(layout());
    assert.deepStrictEqual(names(dir, walkFiles(dir).paths), ['a.dita', 'b.dita', 'out/built.dita', 'topics/out/kept.dita', 'topics/x.dita']);
  });

  it('leaves out the build folders at the top of the root only', () => {
    const dir = project(layout());
    assert.deepStrictEqual(names(dir, walkFiles(dir, MAX_INDEXED_FILES, OUTPUT_FOLDERS).paths), ['a.dita', 'b.dita', 'topics/out/kept.dita', 'topics/x.dita']);
  });

  it('says it stopped when it reached the cap', () => {
    const dir = project(layout());
    const found = walkFiles(dir, 2);
    assert.strictEqual(found.paths.length, 2);
    assert.strictEqual(found.complete, false);
    assert.strictEqual(walkFiles(dir).complete, true);
  });

  it('does not follow a link, which can lead out of the root', function () {
    const dir = project(layout());
    const elsewhere = project({ 'secret.dita': '' });
    if (!link(elsewhere, join(dir, 'link'))) this.skip();
    assert.ok(!names(dir, walkFiles(dir).paths).some((p) => p.startsWith('link')));
  });

  it('knows that a path is the entry it names, and that two files are two entries', () => {
    const dir = project({ 'a.dita': '', 'b.dita': '' });
    assert.strictEqual(sameEntry(join(dir, 'a.dita'), join(dir, 'a.dita')), true);
    assert.strictEqual(sameEntry(join(dir, 'a.dita'), join(dir, 'b.dita')), false);
    assert.strictEqual(sameEntry(join(dir, 'a.dita'), join(dir, 'missing.dita')), false);
  });
});

// A process that runs as root reads every folder, so these give `walkFiles` a lister that fails for one.
describe('a folder under the walk that cannot be listed', () => {
  const refusing =
    (...bad: Array<[string, string]>): ListFolder =>
    (d) => {
      const hit = bad.find(([path]) => path === d);
      if (hit !== undefined) throw Object.assign(new Error(`${hit[1]}: permission denied, scandir '${d}'`), { code: hit[1] });
      return readdirSync(d, { withFileTypes: true });
    };
  const layout = (): Record<string, string> => ({ 'a.dita': '', 'locked/hidden.dita': '', 'other/b.dita': '', 'node_modules/pkg/y.dita': '' });
  const names = (dir: string, paths: string[]): string[] => paths.map((p) => relative(dir, p).split('\\').join('/'));

  it('is in `unreadable` with its error code, and the walk goes on with the others', () => {
    const dir = project(layout());
    const found = walkFiles(dir, MAX_INDEXED_FILES, new Set(), refusing([join(dir, 'locked'), 'EACCES']));
    assert.deepStrictEqual(names(dir, found.paths), ['a.dita', 'other/b.dita']);
    assert.deepStrictEqual(found.unreadable, [{ folder: join(dir, 'locked'), code: 'EACCES' }]);
  });

  it('leaves `complete` to the cap: it is true here, and the caller checks `unreadable` as well', () => {
    const dir = project(layout());
    assert.strictEqual(walkFiles(dir, MAX_INDEXED_FILES, new Set(), refusing([join(dir, 'locked'), 'EACCES'])).complete, true);
  });

  it('is none when every folder was listed', () => {
    const dir = project(layout());
    assert.deepStrictEqual(walkFiles(dir).unreadable, []);
  });

  it('is the root itself when that cannot be listed, and then nothing is found', () => {
    const dir = project(layout());
    const found = walkFiles(dir, MAX_INDEXED_FILES, new Set(), refusing([dir, 'EPERM']));
    assert.deepStrictEqual([found.paths, found.unreadable], [[], [{ folder: dir, code: 'EPERM' }]]);
  });

  it('is not reported for a folder the walk leaves out anyway', () => {
    const dir = project(layout());
    const found = walkFiles(dir, MAX_INDEXED_FILES, new Set(['other']), refusing([join(dir, 'node_modules'), 'EACCES'], [join(dir, 'other'), 'EACCES']));
    assert.deepStrictEqual(found.unreadable, []);
  });

  it('is named in a warning in the report\'s spelling, three at most', () => {
    const u = ['a', 'b', 'c', 'd', 'e'].map((f) => ({ folder: `/r/${f}`, code: f === 'e' ? 'EPERM' : 'EACCES' }));
    const rel = (p: string): string => p.slice(3);
    assert.strictEqual(unreadableNames(u.slice(0, 1), rel), 'a');
    assert.strictEqual(unreadableNames(u.slice(0, 2), rel), 'a and b');
    assert.strictEqual(unreadableNames(u.slice(0, 3), rel), 'a, b and c');
    assert.strictEqual(unreadableNames(u, rel), 'a, b, c and 2 more');
    assert.strictEqual(unreadableCodes(u.slice(0, 2)), 'EACCES');
    assert.strictEqual(unreadableCodes(u), 'EACCES and EPERM');
  });
});
