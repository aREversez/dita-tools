import * as assert from 'node:assert';
import { resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { TOOL_NAMES } from '../src/server';
import { projectDir } from './fixtures';

const cli = resolve(__dirname, '..', '..', 'dist', 'cli.js');

interface Answer {
  isError?: boolean;
  content: Array<{ type: string; text?: string }>;
}

describe('the server over stdio', () => {
  let client: Client;

  before(async () => {
    // Started in the project folder and without arguments: the root and the map come from its dita-check.json.
    const transport = new StdioClientTransport({ command: process.execPath, args: [cli], cwd: projectDir });
    client = new Client({ name: 'dita-mcp-test', version: '0.0.0' });
    await client.connect(transport);
  });

  after(async () => {
    await client.close();
  });

  const call = async (name: string, args: Record<string, unknown>): Promise<{ isError: boolean; body: unknown }> => {
    const answer = (await client.callTool({ name, arguments: args })) as Answer;
    const text = answer.content[0]?.text ?? '';
    return { isError: answer.isError === true, body: answer.isError === true ? text : JSON.parse(text) };
  };

  it('offers its five tools, every one of them read-only', async () => {
    const { tools } = await client.listTools();
    assert.deepStrictEqual(tools.map((t) => t.name).sort(), [...TOOL_NAMES].sort());
    for (const tool of tools) {
      assert.strictEqual(tool.annotations?.readOnlyHint, true, `${tool.name} does not say it is read-only`);
      assert.strictEqual(typeof tool.description, 'string');
    }
  });

  it('answers where-used from the project in dita-check.json', async () => {
    const { isError, body } = await call('where_used', { file: 'usage.dita' });
    assert.strictEqual(isError, false);
    const result = body as { known: boolean; uses: { total: number } };
    assert.strictEqual(result.known, true);
    assert.strictEqual(result.uses.total, 3);
  });

  it('answers the check', async () => {
    const { body } = await call('check', {});
    const result = body as { findings: { total: number; items: Array<{ category: string }> } };
    assert.ok(result.findings.total > 0);
    assert.ok(result.findings.items.some((f) => f.category === 'missing-reference'));
  });

  it('reports a bad call as a tool error and stays usable', async () => {
    const outside = await call('where_used', { file: '../outside-root/secret.dita' });
    assert.strictEqual(outside.isError, true);
    assert.match(String(outside.body), /outside the root/);

    const after = await call('key_lookup', { key: 'usage-topic' });
    assert.strictEqual(after.isError, false);
    assert.strictEqual((after.body as { defined: boolean }).defined, true);
  });

  it('refuses a tool it does not know instead of answering it', async () => {
    const answer = (await client.callTool({ name: 'delete_everything', arguments: {} })) as Answer;
    assert.strictEqual(answer.isError, true);
    assert.match(answer.content[0]?.text ?? '', /delete_everything/);
  });
});
