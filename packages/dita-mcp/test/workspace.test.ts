import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ListRootsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { foldersOfRoots, placeInBases } from '../src/workspace';
import { projectDir } from './fixtures';

const cli = join(__dirname, '..', '..', 'dist', 'cli.js');

describe('placing a relative path', () => {
  let base: string;
  let other: string;
  beforeEach(() => {
    base = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-ws-')));
    other = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-ws-')));
    writeFileSync(join(base, 'guide.ditamap'), '<map/>');
  });
  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
    rmSync(other, { recursive: true, force: true });
  });

  it('keeps an absolute path as it is', () => {
    assert.strictEqual(placeInBases(join(base, 'guide.ditamap'), [other], 'map'), join(base, 'guide.ditamap'));
  });

  it('finds a relative path in the first folder that has it', () => {
    assert.strictEqual(placeInBases('guide.ditamap', [other, base], 'map'), join(base, 'guide.ditamap'));
  });

  it('says what to do when no folder has it, and where it looked', () => {
    assert.throws(
      () => placeInBases('guide.ditamap', [other], 'map'),
      (err: Error) => err.message.includes(other) && err.message.includes('absolute path') && err.message.includes('"root"'),
    );
  });

  it('adds why the workspace was not looked in, when the caller knows', () => {
    assert.throws(() => placeInBases('guide.ditamap', [other], 'map', 'because'), (err: Error) => err.message.includes('(because)'));
  });

  it('reads only file: roots, as folders', () => {
    assert.deepStrictEqual(foldersOfRoots([pathToFileURL(base).href, 'https://example.com/x']), [base]);
  });
});

describe('a server started away from the workspace', () => {
  let away: string;
  beforeEach(() => {
    away = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-away-')));
    mkdirSync(join(away, 'empty'));
  });
  afterEach(() => rmSync(away, { recursive: true, force: true }));

  const connect = async (withRoots: boolean): Promise<Client> => {
    const client = new Client({ name: 'dita-mcp-test', version: '0.0.0' }, { capabilities: withRoots ? { roots: {} } : {} });
    if (withRoots) client.setRequestHandler(ListRootsRequestSchema, async () => ({ roots: [{ uri: pathToFileURL(projectDir).href, name: 'workspace' }] }));
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli], cwd: away }));
    return client;
  };
  const text = (answer: unknown): string => (answer as { content: Array<{ text?: string }> }).content[0]?.text ?? '';

  it('reads a relative map from the workspace root the client names', async () => {
    const client = await connect(true);
    try {
      for (const [tool, args] of [
        ['list_keys', { map: 'guide.ditamap' }],
        ['key_lookup', { key: 'usage-topic', map: 'guide.ditamap' }],
        ['map_outline', { maps: ['guide.ditamap'] }],
      ] as const) {
        const answer = await client.callTool({ name: tool, arguments: args });
        assert.notStrictEqual((answer as { isError?: boolean }).isError, true, `${tool}: ${text(answer)}`);
      }
    } finally {
      await client.close();
    }
  });

  it('tells a client without roots to pass an absolute path or a root', async () => {
    const client = await connect(false);
    try {
      const answer = await client.callTool({ name: 'list_keys', arguments: { map: 'guide.ditamap' } });
      assert.strictEqual((answer as { isError?: boolean }).isError, true);
      assert.ok(text(answer).includes(away), text(answer));
      assert.ok(text(answer).includes('absolute path'), text(answer));
      assert.ok(text(answer).includes('"root"'), text(answer));
      assert.ok(text(answer).includes('does not declare the MCP roots capability'), text(answer));
      assert.ok(text(answer).includes('--root'), text(answer));
    } finally {
      await client.close();
    }
  });

  it('says that listing the roots failed, and still looks in the folder the server runs in', async () => {
    const client = new Client({ name: 'dita-mcp-test', version: '0.0.0' }, { capabilities: { roots: {} } });
    client.setRequestHandler(ListRootsRequestSchema, async () => {
      throw new Error('no roots today');
    });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli], cwd: away }));
    try {
      const answer = await client.callTool({ name: 'list_keys', arguments: { map: 'guide.ditamap' } });
      assert.strictEqual((answer as { isError?: boolean }).isError, true);
      assert.ok(text(answer).includes('listing its roots failed'), text(answer));
      assert.ok(text(answer).includes('no roots today'), text(answer));
      assert.ok(text(answer).includes(away), text(answer));
    } finally {
      await client.close();
    }
  });
});
