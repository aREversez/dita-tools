import * as assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TOOL_NAMES } from '../src/server';

// The README tells a client which tools it will find. A tool added to or removed from the server must change the
// README too, or the documentation describes a server that is not this one.
describe('the README', () => {
  const text = readFileSync(resolve(__dirname, '..', '..', 'README.md'), 'utf8');

  it('names every tool the server offers, as the code names it', () => {
    const missing = TOOL_NAMES.filter((name) => !text.includes(`\`${name}\``));
    assert.deepStrictEqual(missing, []);
  });

  it('says that writes are opt-in and require a fresh preview digest', () => {
    assert.match(text, /read-only/i);
    assert.match(text, /without that flag the tools are not registered/i);
    assert.match(text, /time-of-check\/time-of-use/i);
  });

  it('shows how a client starts it over stdio', () => {
    assert.match(text, /"command": "npx",\s+"args": \["-y", "dita-mcp"\]/);
    assert.match(text, /--root/);
  });
});
