import * as assert from 'node:assert';
import { mock } from 'node:test';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sameEntry, writePlan } from '../src';
import * as fileNames from '../src/files';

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

describe('a case-only rename of a name near the file system limit', () => {
  it('moves through a sibling whose name is shortened', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dita-refactor-case-'));
    // Where case matters, no rename is "case only", so the answer is forced to take the path through the sibling.
    mock.method(fileNames, 'isCaseOnlyRename', () => true);
    try {
      const from = join(dir, `${'题'.repeat(70)}a.dita`);
      const to = join(dir, `${'题'.repeat(70)}A.dita`);
      writeFileSync(from, '<topic/>');
      writePlan(dir, [], { oldPath: from, newPath: to });
      assert.deepStrictEqual(readdirSync(dir), [`${'题'.repeat(70)}A.dita`]);
    } finally {
      mock.restoreAll();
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
