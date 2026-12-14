import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { TOOL_NAMES } from '../src/server';

const cli = resolve(__dirname, '..', '..', 'dist', 'cli.js');

describe('--help', () => {
  it('names every tool the server offers, so that the text cannot fall behind a tool that was added', () => {
    const r = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
    const missing = TOOL_NAMES.filter((name) => !r.stdout.includes(name));
    assert.deepStrictEqual(missing, []);
    assert.ok(r.stdout.includes(`${TOOL_NAMES.length} read-only tools`), r.stdout);
  });
});
