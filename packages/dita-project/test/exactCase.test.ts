import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analysisHostFromFileSystem, type AnalysisHost } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { asOnDisk, exactCase, exactExists, spellingOnDisk } from '../src/exactCase';

describe('file names written in another case', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-project-case-'));
    mkdirSync(join(dir, 'Topics'));
    writeFileSync(join(dir, 'guide.ditamap'), '<map/>');
    writeFileSync(join(dir, 'Topics', 'Case.dita'), '<topic/>');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  // A host that opens a file in any case, as Windows and macOS do, so that this is tested on Linux too.
  const lenient = (): AnalysisHost => {
    const host = analysisHostFromFileSystem(nodePlatform);
    const real = (p: string): string => p.replace(/case\.dita$/i, 'Case.dita').replace(/topics/i, 'Topics');
    return {
      ...host,
      readFile: (p) => host.readFile(real(p)),
      exists: (p) => host.exists(real(p)),
      isDirectory: (p) => host.isDirectory!(real(p)),
      readDir: (p) => host.readDir!(real(p)),
    };
  };

  describe('exactCase', () => {
    it('hides a file the host would open under another spelling, and shows it under its own', async () => {
      const wrong = join(dir, 'Topics', 'case.dita');
      assert.strictEqual(await lenient().exists(wrong), true, 'the control');
      const strict = exactCase(lenient(), dir);
      assert.strictEqual(await strict.exists(wrong), false);
      assert.strictEqual(await strict.exists(join(dir, 'Topics', 'Case.dita')), true);
      await assert.rejects(strict.readFile(wrong), /no such file/);
      assert.strictEqual(await strict.readFile(join(dir, 'Topics', 'Case.dita')), '<topic/>');
    });

    it('does the same for a folder written in another case, and for what the host lists in it', async () => {
      const strict = exactCase(lenient(), dir);
      assert.strictEqual(await strict.exists(join(dir, 'topics', 'Case.dita')), false);
      assert.strictEqual(await strict.isDirectory!(join(dir, 'topics')), false);
      assert.strictEqual(await strict.isDirectory!(join(dir, 'Topics')), true);
      assert.strictEqual(await strict.readDir!(join(dir, 'topics')), undefined);
      assert.deepStrictEqual(await strict.readDir!(join(dir, 'Topics')), ['Case.dita']);
    });

    it('says that names are compared exactly', () => {
      assert.strictEqual(exactCase(lenient(), dir).path.caseSensitive, true);
    });

    it('leaves what is above the root to the host: the spelling of the way there is the person\'s own', async () => {
      const strict = exactCase(lenient(), join(dir, 'Topics'));
      assert.strictEqual(await strict.exists(join(dir, 'Topics', 'Case.dita')), true);
      assert.strictEqual(await strict.exists(join(dir, 'guide.ditamap')), true);
    });
  });

  describe('asOnDisk', () => {
    it('gives back a path that is spelled as it is on disk', () => {
      const path = join(dir, 'Topics', 'Case.dita');
      assert.strictEqual(asOnDisk(dir, 'Topics/Case.dita', path), path);
    });

    it('is an error, naming the real spelling, for a name written in another case', () => {
      assert.throws(() => asOnDisk(dir, 'Topics/case.dita', join(dir, 'Topics', 'case.dita')), /no such file; the name on disk is "Case\.dita"/);
      assert.throws(() => asOnDisk(dir, 'topics/Case.dita', join(dir, 'topics', 'Case.dita')), /the name on disk is "Topics"/);
    });

    it('leaves a path outside the root as it is', () => {
      assert.strictEqual(asOnDisk(join(dir, 'Topics'), 'guide.ditamap', join(dir, 'guide.ditamap')), join(dir, 'guide.ditamap'));
    });
  });

  describe('exactExists', () => {
    // Linux already answers by exact name, so the case this exists for (a file system that ignores case) cannot be
    // produced here; what is held is that it agrees with Linux on a file that is there, one that is not, and a
    // path outside the root.
    it('is true for a file that is there and false for one that is not', () => {
      const exists = exactExists(dir);
      assert.strictEqual(exists(join(dir, 'Topics', 'Case.dita')), true);
      assert.strictEqual(exists(join(dir, 'Topics', 'case.dita')), false);
      assert.strictEqual(exists(join(dir, 'Topics', 'Missing.dita')), false);
    });

    it('does not compare what is above the root', () => {
      assert.strictEqual(exactExists(join(dir, 'Topics'))(join(dir, 'guide.ditamap')), true);
    });
  });

  describe('spellingOnDisk', () => {
    it('gives the spelling the folder uses when the name is listed in another case', () => {
      assert.strictEqual(spellingOnDisk(join(dir, 'Topics', 'case.dita')), join(dir, 'Topics', 'Case.dita'));
    });

    it('gives the path back when it is spelled as on disk, when no such name is listed, and when the folder cannot be read', () => {
      const exact = join(dir, 'Topics', 'Case.dita');
      assert.strictEqual(spellingOnDisk(exact), exact);
      const none = join(dir, 'Topics', 'None.dita');
      assert.strictEqual(spellingOnDisk(none), none);
      const nowhere = join(dir, 'Nowhere', 'a.dita');
      assert.strictEqual(spellingOnDisk(nowhere), nowhere);
    });
  });
});
