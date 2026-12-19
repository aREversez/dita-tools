import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as api from '../src/index';
import { buildFeed } from '../src/feed';
import { buildBlocks } from '../src/search';
import { resolveScope } from '../src/scope';
import { map, project, scopeOf, topic } from './helpers';

// What a program may import from `dita-text`. Adding a name here is a decision about what the package promises to
// keep; removing one is a breaking change. The command itself is not part of it.
const API = ['buildBlocks', 'buildFeed', 'resolveScope'];

describe('the library entry of dita-text', () => {
  it('exports what the README names and nothing else', () => {
    assert.deepStrictEqual(Object.keys(api).sort(), [...API].sort());
  });

  it('is the same functions the command uses, not copies of them', () => {
    assert.strictEqual(api.buildFeed, buildFeed);
    assert.strictEqual(api.resolveScope, resolveScope);
  });

  it('has buildBlocks too, which the command does not use', () => {
    assert.strictEqual(api.buildBlocks, buildBlocks);
  });

  it('reads a project the way the command does', async () => {
    const dir = project({ 'guide.ditamap': map('a.dita'), 'a.dita': topic('a', 'Alpha') });
    const feed = await api.buildFeed(scopeOf(dir));
    assert.deepStrictEqual(
      feed.records.map((r) => `${r.file} ${r.element}: ${r.text}`),
      ['a.dita title: a', 'a.dita p: Alpha'],
    );
  });

  it('does not load the command, which would run it, when it is imported', () => {
    // cli.ts starts `main` as soon as it is loaded. A fresh process shows what the built entry pulls in.
    const entry = join(__dirname, '..', '..', 'dist', 'index.js');
    const probe = `require(${JSON.stringify(entry)}); console.log(Object.keys(require.cache).filter((p) => /[\\\\/]cli\\.js$/.test(p)).length)`;
    const run = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8' });
    assert.strictEqual(run.status, 0, run.stderr);
    assert.strictEqual(run.stdout.trim(), '0');
    assert.strictEqual(run.stderr, '');
  });

  it('is declared in the manifest, with its types, beside the command', () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8')) as {
      main?: string;
      types?: string;
      exports: Record<string, unknown>;
      bin: Record<string, string>;
    };
    assert.deepStrictEqual(manifest.exports['.'], { types: './dist/index.d.ts', default: './dist/index.js' });
    assert.strictEqual(manifest.main, './dist/index.js');
    assert.strictEqual(manifest.types, './dist/index.d.ts');
    assert.ok('./package.json' in manifest.exports, 'package.json stays importable');
    assert.deepStrictEqual(Object.keys(manifest.exports).sort(), ['.', './package.json'], 'no module inside the package is exported');
    assert.strictEqual(manifest.bin['dita-text'], './dist/cli.js');
  });
});
