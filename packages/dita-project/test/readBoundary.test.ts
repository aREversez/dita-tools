import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analysisHostFromFileSystem } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { enforceRoots } from '../src/readBoundary';

describe('enforceRoots', () => {
  let tmp: string;
  let repo: string;
  let outside: string;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'dita-check-'));
    repo = join(tmp, 'repo');
    outside = join(tmp, 'outside');
    mkdirSync(join(repo, 'docs'), { recursive: true });
    mkdirSync(outside);
    writeFileSync(join(repo, 'docs', 'a.dita'), 'inside');
    writeFileSync(join(outside, 'b.dita'), 'outside');
  });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  const guarded = () => enforceRoots(analysisHostFromFileSystem(nodePlatform), [repo]);

  it('lets a file inside the root be read and found', async () => {
    const { host, refused } = guarded();
    assert.strictEqual(await host.readFile(join(repo, 'docs', 'a.dita')), 'inside');
    assert.strictEqual(await host.exists(join(repo, 'docs', 'a.dita')), true);
    assert.deepStrictEqual(refused(), []);
  });

  it('refuses to read a file outside the root and records it', async () => {
    const { host, refused } = guarded();
    await assert.rejects(host.readFile(join(outside, 'b.dita')), /outside the read root/);
    assert.deepStrictEqual(refused(), [join(outside, 'b.dita')]);
  });

  it('says a file outside the root does not exist, although it does', async () => {
    const { host, refused } = guarded();
    assert.strictEqual(await host.exists(join(outside, 'b.dita')), false);
    assert.deepStrictEqual(refused(), [join(outside, 'b.dita')]);
  });

  it('does not list a folder outside the root', async () => {
    const { host } = guarded();
    assert.strictEqual(await host.isDirectory?.(outside), false);
    assert.strictEqual(await host.readDir?.(outside), undefined);
    assert.strictEqual(await host.listDir?.(outside), undefined);
    assert.ok((await host.readDir?.(join(repo, 'docs')))?.includes('a.dita'));
  });

  it('refuses a sibling folder whose name starts with the root name', async () => {
    const sibling = join(tmp, 'repo-other');
    mkdirSync(sibling);
    writeFileSync(join(sibling, 'c.dita'), 'sibling');
    const { host } = guarded();
    await assert.rejects(host.readFile(join(sibling, 'c.dita')), /outside the read root/);
  });

  it('refuses a symbolic link inside the root that points outside it', async function () {
    try {
      symlinkSync(outside, join(repo, 'docs', 'link'), 'dir');
    } catch {
      this.skip(); // creating a link needs a privilege on some systems
    }
    const { host, refused } = guarded();
    await assert.rejects(host.readFile(join(repo, 'docs', 'link', 'b.dita')), /outside the read root/);
    assert.strictEqual(await host.exists(join(repo, 'docs', 'link', 'b.dita')), false);
    assert.strictEqual(refused().length, 1);
  });
});
