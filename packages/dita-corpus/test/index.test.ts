import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as api from '../src/index';
import { pairBlocks, pairCorpus, pairFiles } from '../src/pair';

// What a program may import from `dita-corpus`: the pairing, as pure functions. The command and the way it writes are
// not part of it. Adding a name here is a decision about what the package promises to keep.
const API = ['pairBlocks', 'pairCorpus', 'pairFiles'];

describe('the library entry of dita-corpus', () => {
  it('exports what the README names and nothing else', () => {
    assert.deepStrictEqual(Object.keys(api).sort(), [...API].sort());
  });

  it('is the functions of the pairing itself, not copies of them', () => {
    assert.strictEqual(api.pairBlocks, pairBlocks);
    assert.strictEqual(api.pairCorpus, pairCorpus);
    assert.strictEqual(api.pairFiles, pairFiles);
  });

  it('does not load the command, which would run it, when it is imported', () => {
    // cli.ts starts `main` as soon as it is loaded. A fresh process shows what the built entry pulls in.
    const entry = join(__dirname, '..', '..', 'dist', 'index.js');
    const probe = `require(${JSON.stringify(entry)}); console.log(Object.keys(require.cache).filter((p) => /[\\\\\\\\/]cli\\\\.js$/.test(p)).length)`;
    const run = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8' });
    assert.strictEqual(run.status, 0, run.stderr);
    assert.strictEqual(run.stdout.trim(), '0');
    assert.strictEqual(run.stderr, '');
  });

  it('is declared in the manifest, with its types, beside the command, and nothing deeper is exported', () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8')) as {
      main?: string;
      types?: string;
      exports: Record<string, unknown>;
      bin: Record<string, string>;
    };
    assert.deepStrictEqual(manifest.exports['.'], { types: './dist/index.d.ts', default: './dist/index.js' });
    assert.strictEqual(manifest.main, './dist/index.js');
    assert.strictEqual(manifest.types, './dist/index.d.ts');
    assert.deepStrictEqual(Object.keys(manifest.exports).sort(), ['.', './package.json']);
    assert.strictEqual(manifest.bin['dita-corpus'], './dist/cli.js');
  });
});
