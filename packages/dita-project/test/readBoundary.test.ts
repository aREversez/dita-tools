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

  // A directory link; on Windows a junction needs no privilege, and `isPathInside` follows it the same way.
  const linkDir = (target: string, at: string): boolean => {
    for (const type of process.platform === 'win32' ? (['dir', 'junction'] as const) : (['dir'] as const)) {
      try {
        symlinkSync(target, at, type);
        return true;
      } catch {
        // try the next kind, or report that none could be made
      }
    }
    return false;
  };

  it('refuses a symbolic link inside the root that points outside it', async function () {
    if (!linkDir(outside, join(repo, 'docs', 'link'))) this.skip(); // a link needs a privilege on some systems
    const { host, refused } = guarded();
    await assert.rejects(host.readFile(join(repo, 'docs', 'link', 'b.dita')), /outside the read root/);
    assert.strictEqual(await host.exists(join(repo, 'docs', 'link', 'b.dita')), false);
    assert.strictEqual(refused().length, 1);
  });

  it('refuses a link to a file outside the root, and reads one that stays inside', async function () {
    try {
      symlinkSync(join(outside, 'b.dita'), join(repo, 'docs', 'out.dita'), 'file');
      symlinkSync(join(repo, 'docs', 'a.dita'), join(repo, 'docs', 'in.dita'), 'file');
    } catch {
      this.skip();
    }
    const { host, refused } = guarded();
    await assert.rejects(host.readFile(join(repo, 'docs', 'out.dita')), /outside the read root/);
    assert.strictEqual(await host.exists(join(repo, 'docs', 'out.dita')), false);
    assert.deepStrictEqual(refused(), [join(repo, 'docs', 'out.dita')]);
    assert.strictEqual(await host.readFile(join(repo, 'docs', 'in.dita')), 'inside');
  });

  it('does not let a link to a folder outside the root be listed or entered', async function () {
    if (!linkDir(outside, join(repo, 'docs', 'link'))) this.skip();
    const { host } = guarded();
    assert.strictEqual(await host.isDirectory?.(join(repo, 'docs', 'link')), false);
    assert.strictEqual(await host.readDir?.(join(repo, 'docs', 'link')), undefined);
    assert.strictEqual(await host.listDir?.(join(repo, 'docs', 'link')), undefined);
  });

  it('leaves a link to nowhere to the host: it is not a way out, and nothing is read', async function () {
    try {
      symlinkSync(join(tmp, 'nowhere.dita'), join(repo, 'docs', 'dangling.dita'), 'file');
    } catch {
      this.skip();
    }
    const { host, refused } = guarded();
    assert.strictEqual(await host.exists(join(repo, 'docs', 'dangling.dita')), false);
    await assert.rejects(host.readFile(join(repo, 'docs', 'dangling.dita')), /ENOENT/);
    assert.deepStrictEqual(refused(), []);
  });

  it('refuses a path that climbs out of the root with "..", written absolute or relative to the working folder', async () => {
    const { host, refused } = guarded();
    await assert.rejects(host.readFile(join(repo, 'docs', '..', '..', 'outside', 'b.dita')), /outside the read root/);
    const here = process.cwd();
    process.chdir(join(repo, 'docs'));
    try {
      await assert.rejects(host.readFile(join('..', '..', 'outside', 'b.dita')), /outside the read root/);
      assert.strictEqual(await host.readFile(join('..', 'docs', 'a.dita')), 'inside');
    } finally {
      process.chdir(here);
    }
    assert.strictEqual(refused().length, 2);
  });

  it('takes a root written with "..", and a root that is itself a link, for the folder it names', async function () {
    const alias = join(tmp, 'alias');
    if (!linkDir(repo, alias)) this.skip();
    for (const root of [join(repo, 'docs', '..'), alias]) {
      const { host } = enforceRoots(analysisHostFromFileSystem(nodePlatform), [root]);
      assert.strictEqual(await host.readFile(join(repo, 'docs', 'a.dita')), 'inside');
      assert.strictEqual(await host.readFile(join(alias, 'docs', 'a.dita')), 'inside');
      await assert.rejects(host.readFile(join(outside, 'b.dita')), /outside the read root/);
    }
  });

  it('refuses everything when it has no roots, where core\'s setReadRoots would lift the limit', async () => {
    const { host } = enforceRoots(analysisHostFromFileSystem(nodePlatform), []);
    await assert.rejects(host.readFile(join(repo, 'docs', 'a.dita')), /outside the read root/);
    assert.strictEqual(await host.exists(join(repo, 'docs', 'a.dita')), false);
  });

  it('keeps two boundaries apart, however their reads interleave', async () => {
    const other = join(tmp, 'other');
    mkdirSync(other);
    writeFileSync(join(other, 'c.dita'), 'other');
    const one = enforceRoots(analysisHostFromFileSystem(nodePlatform), [repo]);
    const two = enforceRoots(analysisHostFromFileSystem(nodePlatform), [other]);
    const results = await Promise.allSettled([
      one.host.readFile(join(repo, 'docs', 'a.dita')),
      two.host.readFile(join(repo, 'docs', 'a.dita')),
      two.host.readFile(join(other, 'c.dita')),
      one.host.readFile(join(other, 'c.dita')),
    ]);
    assert.deepStrictEqual(results.map((r) => r.status), ['fulfilled', 'rejected', 'fulfilled', 'rejected']);
    assert.deepStrictEqual(one.refused(), [join(other, 'c.dita')]);
    assert.deepStrictEqual(two.refused(), [join(repo, 'docs', 'a.dita')]);
  });

  it('reports a missing file as missing, not as outside the root, when the root is reached through a link', async function () {
    const alias = join(tmp, 'alias');
    if (!linkDir(repo, alias)) this.skip();
    for (const [root, base] of [[alias, alias], [repo, alias], [alias, repo]] as const) {
      const { host, refused } = enforceRoots(analysisHostFromFileSystem(nodePlatform), [root]);
      const missing = join(base, 'docs', 'nowhere', 'missing.dita');
      assert.strictEqual(await host.exists(missing), false);
      await assert.rejects(host.readFile(missing), /ENOENT/);
      assert.deepStrictEqual(refused(), []);
    }
  });

  it('still refuses a missing file that is outside the root, however the root is reached', async function () {
    const alias = join(tmp, 'alias');
    if (!linkDir(repo, alias)) this.skip();
    const { host, refused } = enforceRoots(analysisHostFromFileSystem(nodePlatform), [alias]);
    const missing = join(outside, 'nowhere', 'missing.dita');
    await assert.rejects(host.readFile(missing), /outside the read root/);
    await assert.rejects(host.readFile(join(alias, '..', 'outside', 'missing.dita')), /outside the read root/);
    assert.strictEqual(refused().length, 2);
  });
});
