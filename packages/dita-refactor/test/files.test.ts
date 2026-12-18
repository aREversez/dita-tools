import * as assert from 'node:assert';
import { join, relative } from 'node:path';
import { MAX_INDEXED_FILES, OUTPUT_FOLDERS, sameEntry, walkFiles } from '../src';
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
