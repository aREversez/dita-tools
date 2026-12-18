import * as assert from 'node:assert';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sameEntry, writePlan } from '../src';

describe('case-only renames on a case-insensitive file system', () => {
  it('changes the spelling of a file without treating the destination as a collision', function () {
    const dir = mkdtempSync(join(tmpdir(), 'dita-refactor-case-'));
    try {
      const from = join(dir, 'topic.dita');
      const to = join(dir, 'Topic.dita');
      writeFileSync(from, '<topic/>');
      if (!sameEntry(from, to)) this.skip();
      writePlan(dir, [], { oldPath: from, newPath: to });
      assert.deepStrictEqual(readdirSync(dir), ['Topic.dita']);
      assert.ok(existsSync(to));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('changes the spelling of a folder and keeps its contents', function () {
    const dir = mkdtempSync(join(tmpdir(), 'dita-refactor-case-'));
    try {
      const from = join(dir, 'topics');
      const to = join(dir, 'Topics');
      mkdirSync(from);
      writeFileSync(join(from, 'one.dita'), '<topic/>');
      if (!sameEntry(from, to)) this.skip();
      writePlan(dir, [], { oldPath: from, newPath: to });
      assert.deepStrictEqual(readdirSync(dir), ['Topics']);
      assert.deepStrictEqual(readdirSync(to), ['one.dita']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('a second name for the same file', () => {
  it('is a collision, not a case-only rename, and nothing is written or left behind', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dita-refactor-link-'));
    try {
      const from = join(dir, 'a.dita');
      const to = join(dir, 'b.dita');
      writeFileSync(from, '<topic/>');
      try {
        linkSync(from, to);
      } catch {
        return; // hard links are not available here
      }
      assert.throws(() => writePlan(dir, [], { oldPath: from, newPath: to }), /b\.dita now exists; nothing was written/);
      assert.deepStrictEqual(readdirSync(dir).sort(), ['a.dita', 'b.dita']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
