import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { confine, readCeiling } from '../src/ceiling';
import type { Config } from '../src/config';
import { projectConfig, projectDir } from './fixtures';

describe('the read ceiling', () => {
  let repo: string;
  beforeEach(() => {
    repo = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-ceiling-')));
    mkdirSync(join(repo, '.git'));
    mkdirSync(join(repo, 'docs', 'admin'), { recursive: true });
    writeFileSync(join(repo, 'docs', 'guide.ditamap'), '<map/>');
  });
  afterEach(() => rmSync(repo, { recursive: true, force: true }));

  describe('readCeiling', () => {
    it('is --root when there is one, before anything else', () => {
      const config: Config = { file: join(repo, 'dita-check.json'), root: join(repo, 'docs') };
      assert.strictEqual(readCeiling({ cwd: repo, config, defaults: { root: join(repo, 'docs', 'admin'), maps: [join(repo, 'a.ditamap')] } }), join(repo, 'docs', 'admin'));
    });

    it('is the root of dita-check.json when --root is not given', () => {
      const config: Config = { file: join(repo, 'dita-check.json'), root: join(repo, 'docs') };
      assert.strictEqual(readCeiling({ cwd: repo, config, defaults: { maps: [] } }), join(repo, 'docs'));
    });

    it('is the repository of the first map, from the command line before the config', () => {
      const config: Config = { file: join(repo, 'dita-check.json'), maps: [{ map: resolve(tmpdir(), 'elsewhere', 'x.ditamap') }] };
      assert.strictEqual(readCeiling({ cwd: tmpdir(), config, defaults: { maps: [join(repo, 'docs', 'guide.ditamap')] } }), repo);
      assert.strictEqual(
        readCeiling({ cwd: tmpdir(), config: { file: config.file, maps: [{ map: join(repo, 'docs', 'admin', 'a.ditamap') }] }, defaults: { maps: [] } }),
        repo,
      );
    });

    it('is the repository of the working folder when nothing names a root or a map', () => {
      assert.strictEqual(readCeiling({ cwd: join(repo, 'docs'), defaults: { maps: [] } }), repo);
    });
  });

  describe('confine', () => {
    // A map that exists: a call that cannot be resolved is the tool's to refuse (the last test here).
    const guide = (): string => join(repo, 'docs', 'guide.ditamap');

    it('lets a call that names no root through, since it is given the server\'s own', () => {
      const args = { maps: ['docs/guide.ditamap'] };
      assert.strictEqual(confine(args, projectConfig(), projectDir, projectDir), args);
    });

    it('lets a call narrow the root to a folder inside the ceiling', () => {
      const args = { root: 'docs', maps: ['guide.ditamap'] };
      assert.strictEqual(confine(args, undefined, repo, repo), args);
    });

    it('refuses a root outside the ceiling, whether it is the folder above, a folder far away or the whole disk', () => {
      // resolve('/') is the root of the drive the process runs from, which on Windows need not hold the map; a
      // root that cannot hold the map is refused by resolveScope with its own message, and confine passes it
      // through. The widest root that still resolves is the root of the drive the temporary folder is on.
      const wholeDisk = resolve(tmpdir(), '/');
      for (const root of [resolve(repo, '..'), tmpdir(), wholeDisk]) {
        assert.throws(() => confine({ root, maps: [guide()] }, undefined, repo, join(repo, 'docs')), /outside what this server may read/, root);
      }
    });

    it('says what the ceiling is and how to widen it, so that the person can act on the error', () => {
      assert.throws(() => confine({ root: tmpdir(), maps: [guide()] }, undefined, repo, join(repo, 'docs')), (err: Error) => err.message.includes(join(repo, 'docs')) && /--root/.test(err.message));
    });

    it('works the root out as the tool will: a map outside the ceiling brings its repository with it', () => {
      const other = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-other-')));
      try {
        mkdirSync(join(other, '.git'));
        writeFileSync(join(other, 'guide.ditamap'), '<map/>');
        assert.throws(() => confine({ maps: [join(other, 'guide.ditamap')] }, undefined, repo, repo), /outside what this server may read/);
      } finally {
        rmSync(other, { recursive: true, force: true });
      }
    });

    it('leaves a call that cannot be resolved to the tool, which reports it in its own words', () => {
      const args = { root: join(repo, 'no-such-folder'), maps: [guide()] };
      assert.strictEqual(confine(args, undefined, repo, repo), args);
    });
  });
});
