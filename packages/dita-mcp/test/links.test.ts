import * as assert from 'node:assert';
import fs, { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync, type PathOrFileDescriptor } from 'node:fs';
import { mock } from 'node:test';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { exclusive } from '../src/exclusive';
import { linksApply, linksPreview } from '../src/links';
import { loadConfig } from '../src/config';
import { projectDir } from './fixtures';

/** The fixture project with usage.dita moved to docs/: the references to it are broken, and there is one place to point them at. */
const brokenProject = (): { dir: string; config: ReturnType<typeof loadConfig>; cleanup: () => void } => {
  const parent = mkdtempSync(join(tmpdir(), 'dita-mcp-links-'));
  const dir = join(parent, 'project');
  cpSync(projectDir, dir, { recursive: true });
  mkdirSync(join(dir, 'docs'));
  renameSync(join(dir, 'usage.dita'), join(dir, 'docs', 'usage.dita'));
  return { dir, config: loadConfig(join(dir, 'dita-check.json')), cleanup: () => rmSync(parent, { recursive: true, force: true }) };
};

/** Every folder and file of a tree with the content of the files, to compare a tree with itself later. */
const snapshot = (dir: string, at = ''): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const entry of readdirSync(join(dir, at), { withFileTypes: true })) {
    const rel = at ? `${at}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(out, { [`${rel}/`]: '' }, snapshot(dir, rel));
    else out[rel] = readFileSync(join(dir, rel)).toString('hex');
  }
  return out;
};

/** The target file a replacement temporary file is beside, or the path itself when it is not one. */
const replacementTarget = (path: string): string => {
  const match = /^\.(.+)\.dita-refactor-[0-9a-f-]+$/.exec(basename(path));
  return match === null ? path : join(dirname(path), match[1]);
};

/**
 * Makes the `nth` write of a changed file fail with "disk full". A write that puts a file back as it was (the
 * rollback) is let through, so the failure is the one write and not the repair of it. No file mode is involved,
 * which Windows does not honour.
 */
const failOnWrite = (nth: number): void => {
  const real = fs.writeFileSync;
  const originals = new Map<string, string>();
  let changed = 0;
  mock.method(fs, 'writeFileSync', (path: PathOrFileDescriptor, ...rest: unknown[]) => {
    if (typeof path === 'string' && typeof rest[0] === 'string') {
      const target = replacementTarget(path);
      if (!originals.has(target) && existsSync(target)) originals.set(target, readFileSync(target, 'utf8'));
      if (originals.has(target) && originals.get(target) !== rest[0] && ++changed === nth) throw new Error('disk full');
    }
    return (real as (...a: unknown[]) => void)(path, ...rest);
  });
};

describe('the links tools', () => {
  it('preview the repair of a reference to a file that moved, and write nothing', async () => {
    const p = brokenProject();
    try {
      const before = readFileSync(join(p.dir, 'guide.ditamap'), 'utf8');
      const preview = await linksPreview({}, p.config, p.dir);
      assert.deepStrictEqual(preview.fixes.items.map((f) => [f.target, f.to]), [['usage.dita', 'docs/usage.dita']]);
      assert.ok(preview.filesAffected >= 1 && preview.edits.total >= 1);
      assert.match(preview.planDigest ?? '', /^[a-f0-9]{64}$/);
      assert.strictEqual(readFileSync(join(p.dir, 'guide.ditamap'), 'utf8'), before);
    } finally {
      p.cleanup();
    }
  });

  it('put the files already written back when a later write fails, and leave the tree as it was', async () => {
    const p = brokenProject();
    try {
      const preview = await linksPreview({}, p.config, p.dir);
      const before = snapshot(p.dir);
      failOnWrite(preview.filesAffected);
      await assert.rejects(linksApply({ planDigest: preview.planDigest! }, p.config, p.dir), /disk full/);
      mock.restoreAll();
      assert.deepStrictEqual(snapshot(p.dir), before);
    } finally {
      mock.restoreAll();
      p.cleanup();
    }
  });

  it('give no digest when there is nothing to repair, and refuse to apply', async () => {
    const preview = await linksPreview({}, loadConfig(join(projectDir, 'dita-check.json')), projectDir);
    assert.strictEqual(preview.planDigest, undefined);
    await assert.rejects(linksApply({ planDigest: 'a'.repeat(64) }, loadConfig(join(projectDir, 'dita-check.json')), projectDir), /nothing to repair/);
  });

  it('apply the plan whose digest still matches', async () => {
    const p = brokenProject();
    try {
      const preview = await linksPreview({}, p.config, p.dir);
      const result = await linksApply({ planDigest: preview.planDigest! }, p.config, p.dir);
      assert.strictEqual(result.files, preview.filesAffected);
      assert.ok(readFileSync(join(p.dir, 'guide.ditamap'), 'utf8').includes('docs/usage.dita'));
      const after = await linksPreview({}, p.config, p.dir);
      assert.strictEqual(after.brokenReferences, preview.brokenReferences - preview.fixes.items[0].references);
      assert.deepStrictEqual(after.fixes.items, []);
    } finally {
      p.cleanup();
    }
  });

  it('refuse a digest that was not made from this project, and a plan that went stale, writing nothing', async () => {
    const p = brokenProject();
    try {
      const map = join(p.dir, 'guide.ditamap');
      const before = readFileSync(map, 'utf8');
      await assert.rejects(linksApply({ planDigest: 'f'.repeat(64) }, p.config, p.dir), /changed since the preview/);
      const preview = await linksPreview({}, p.config, p.dir);
      writeFileSync(map, before + '\n<!-- changed after the preview -->\n');
      await assert.rejects(linksApply({ planDigest: preview.planDigest! }, p.config, p.dir), /changed since the preview/);
      assert.ok(!readFileSync(map, 'utf8').includes('docs/usage.dita'));
      assert.ok(existsSync(join(p.dir, 'docs', 'usage.dita')));
    } finally {
      p.cleanup();
    }
  });

  it('hold the lock from the plan to the write: a call that arrives meanwhile sees the project already repaired', async () => {
    const p = brokenProject();
    try {
      const preview = await linksPreview({}, p.config, p.dir);
      const applying = linksApply({ planDigest: preview.planDigest! }, p.config, p.dir);
      // Asked for while the apply is under way. If the lock were let go between the plan and the write, this would
      // come in between them and read the map as it was.
      const meanwhile = exclusive(async () => readFileSync(join(p.dir, 'guide.ditamap'), 'utf8'));
      await applying;
      assert.ok((await meanwhile).includes('docs/usage.dita'));
    } finally {
      p.cleanup();
    }
  });

  it('keep what needs a decision out of the plan: a name that exists twice is listed, not guessed', async () => {
    const p = brokenProject();
    try {
      mkdirSync(join(p.dir, 'more'));
      cpSync(join(p.dir, 'docs', 'usage.dita'), join(p.dir, 'more', 'usage.dita'));
      const preview = await linksPreview({}, p.config, p.dir);
      assert.deepStrictEqual(preview.fixes.items, []);
      assert.deepStrictEqual(preview.left.items.filter((l) => l.target === 'usage.dita').map((l) => l.candidates.length), [2]);
      assert.strictEqual(preview.planDigest, undefined);
    } finally {
      p.cleanup();
    }
  });
});
