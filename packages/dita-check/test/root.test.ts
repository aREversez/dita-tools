import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findRoot } from '../src/root';

describe('findRoot', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dita-check-')));
  });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  it('is the nearest folder above the map that holds a .git folder', () => {
    mkdirSync(join(tmp, '.git'));
    mkdirSync(join(tmp, 'docs', 'guide'), { recursive: true });
    assert.strictEqual(findRoot(join(tmp, 'docs', 'guide', 'm.ditamap')), tmp);
  });

  it('also accepts a .git file, as a worktree or a submodule has', () => {
    writeFileSync(join(tmp, '.git'), 'gitdir: elsewhere');
    mkdirSync(join(tmp, 'docs'));
    assert.strictEqual(findRoot(join(tmp, 'docs', 'm.ditamap')), tmp);
  });

  it('prefers the nearest repository when one is nested in another', () => {
    mkdirSync(join(tmp, '.git'));
    mkdirSync(join(tmp, 'inner', '.git'), { recursive: true });
    assert.strictEqual(findRoot(join(tmp, 'inner', 'm.ditamap')), join(tmp, 'inner'));
  });

  it('is the map folder when no repository is found', () => {
    mkdirSync(join(tmp, 'docs'));
    assert.strictEqual(findRoot(join(tmp, 'docs', 'm.ditamap')), join(tmp, 'docs'));
  });
});
