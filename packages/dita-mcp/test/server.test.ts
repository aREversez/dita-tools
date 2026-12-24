import * as assert from 'node:assert';
import { cpSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { nodePlatform } from '@dita-viewer/core/node';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ListRootsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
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

  it('offers its eleven tools, every one of them read-only', async () => {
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

  it('answers project diagnostics from the project in dita-check.json', async () => {
    const { isError, body } = await call('project_diagnostics', {});
    assert.strictEqual(isError, false);
    const result = body as { root: string; analysis: { status: string; findings: { total: number } }; next: Array<{ tool: string }> };
    assert.strictEqual(result.root, projectDir);
    assert.strictEqual(result.analysis.status, 'complete');
    assert.strictEqual(result.analysis.findings.total, 2);
    assert.strictEqual(result.next[0].tool, 'check');
  });

  it('answers a search from the project in dita-check.json, with file and line', async () => {
    const { isError, body } = await call('search', { query: 'menu' });
    assert.strictEqual(isError, false);
    const result = body as { hits: { total: number; items: Array<{ file: string; line: number; snippet: string }> } };
    assert.deepStrictEqual(result.hits.items.map((h) => [h.file, h.line, h.snippet]), [['usage.dita', 5, 'Open a project and choose a task from the menu.']]);
    const again = (await call('search', { query: 'menu' })).body as { rebuilt: boolean };
    assert.strictEqual(again.rebuilt, false, 'the server keeps the index between calls');
  });

  it('refuses an empty search with a message and goes on', async () => {
    const bad = await call('search', { query: '*' });
    assert.strictEqual(bad.isError, true);
    assert.match(String(bad.body), /no words/);
    assert.strictEqual((await call('search', { query: 'introduction' })).isError, false);
  });

  it('answers the check', async () => {
    const { body } = await call('check', {});
    const result = body as { findings: { total: number; items: Array<{ category: string }> } };
    assert.ok(result.findings.total > 0);
    assert.ok(result.findings.items.some((f) => f.category === 'missing-reference'));
  });

  it('takes the filters and the outline through the protocol, not only in the library', async () => {
    const errors = await call('check', { severity: 'error' });
    assert.strictEqual((errors.body as { findings: { total: number } }).findings.total, 1);

    const outline = await call('map_outline', {});
    assert.strictEqual((outline.body as { entries: { total: number } }).entries.total, 5);

    const keys = await call('list_keys', { prefix: 'usage' });
    assert.deepStrictEqual((keys.body as { keys: { items: Array<{ key: string }> } }).keys.items.map((k) => k.key), ['usage-topic']);

    const refs = await call('refs_of', { file: 'guide.ditamap' });
    assert.strictEqual((refs.body as { refs: { total: number } }).refs.total, 4);
  });

  it('reports a bad call as a tool error and stays usable', async () => {
    const outside = await call('where_used', { file: '../outside-root/secret.dita' });
    assert.strictEqual(outside.isError, true);
    assert.match(String(outside.body), /outside the root/);

    const after = await call('key_lookup', { key: 'usage-topic' });
    assert.strictEqual(after.isError, false);
    assert.strictEqual((after.body as { defined: boolean }).defined, true);
  });

  it('lets a call narrow the root but not leave the one the server started with', async () => {
    const narrower = await call('map_outline', { root: '.' });
    assert.strictEqual(narrower.isError, false);

    // The same project, but with the root named from above: the parent of the project, then the whole disk.
    for (const root of [resolve(projectDir, '..'), resolve('/')]) {
      for (const tool of [
        { name: 'map_outline', args: { root, maps: [resolve(projectDir, 'guide.ditamap')] } },
        { name: 'check', args: { root, maps: [resolve(projectDir, 'guide.ditamap')] } },
        { name: 'key_lookup', args: { root, map: resolve(projectDir, 'guide.ditamap'), key: 'usage-topic' } },
        { name: 'list_keys', args: { root, map: resolve(projectDir, 'guide.ditamap') } },
      ]) {
        const answer = await call(tool.name, tool.args);
        assert.strictEqual(answer.isError, true, `${tool.name} with root ${root}`);
        assert.match(String(answer.body), /outside what this server may read/);
      }
    }
  });

  it('refuses a tool it does not know instead of answering it', async () => {
    const answer = (await client.callTool({ name: 'delete_everything', arguments: {} })) as Answer;
    assert.strictEqual(answer.isError, true);
    assert.match(answer.content[0]?.text ?? '', /delete_everything/);
  });
});

describe('the map the server was started with', () => {
  const startIn = async (cwd: string, ...args: string[]): Promise<Client> => {
    const started = new Client({ name: 'dita-mcp-test', version: '0.0.0' });
    await started.connect(
      new StdioClientTransport({ command: process.execPath, args: [cli, '--root', '.', ...args], cwd }),
    );
    return started;
  };
  const start = (...args: string[]): Promise<Client> => startIn(projectDir, ...args);
  const call = async (
    client: Client,
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ isError: boolean; body: unknown }> => {
    const answer = (await client.callTool({ name, arguments: args })) as Answer;
    const text = answer.content[0]?.text ?? '';
    return { isError: answer.isError === true, body: answer.isError === true ? text : JSON.parse(text) };
  };

  it('is the default map of key_lookup and list_keys, as it is of the other tools', async () => {
    const client = await start('--map', 'keys.ditamap');
    try {
      const looked = await call(client, 'key_lookup', { key: 'usage-topic' });
      assert.strictEqual(looked.isError, false);
      assert.strictEqual((looked.body as { map: string; defined: boolean }).map, 'keys.ditamap');
      assert.strictEqual((looked.body as { defined: boolean }).defined, true);

      const listed = await call(client, 'list_keys', {});
      assert.strictEqual((listed.body as { map: string }).map, 'keys.ditamap');
      assert.deepStrictEqual(
        (listed.body as { keys: { items: Array<{ key: string }> } }).keys.items.map((k) => k.key),
        ['usage-topic'],
      );
    } finally {
      await client.close();
    }
  });

  it('is enough on its own when the folder has no dita-check.json', async () => {
    const parent = mkdtempSync(join(tmpdir(), 'dita-mcp-'));
    const folder = join(parent, 'project');
    let client: Client | undefined;
    try {
      cpSync(projectDir, folder, { recursive: true });
      rmSync(join(folder, 'dita-check.json'));
      client = await startIn(folder, '--map', 'keys.ditamap');

      const looked = await call(client, 'key_lookup', { key: 'usage-topic' });
      assert.strictEqual(looked.isError, false);
      assert.strictEqual((looked.body as { map: string; defined: boolean }).map, 'keys.ditamap');
      assert.strictEqual((looked.body as { defined: boolean }).defined, true);

      const listed = await call(client, 'list_keys', {});
      assert.strictEqual((listed.body as { map: string }).map, 'keys.ditamap');
    } finally {
      await client?.close();
      rmSync(parent, { recursive: true, force: true });
    }
  });

  it('takes the same map named twice for one map', async () => {
    const client = await start('--map', 'keys.ditamap', '--map', 'keys.ditamap');
    try {
      const looked = await call(client, 'key_lookup', { key: 'usage-topic' });
      assert.strictEqual(looked.isError, false);
      assert.strictEqual((looked.body as { map: string }).map, 'keys.ditamap');
    } finally {
      await client.close();
    }
  });

  it('takes two spellings of one map for one map where the file system ignores case, in either order', async () => {
    for (const spellings of [
      ['keys.ditamap', 'KEYS.ditamap'],
      ['KEYS.ditamap', 'keys.ditamap'],
    ]) {
      const client = await start('--map', spellings[0], '--map', spellings[1]);
      try {
        const looked = await call(client, 'key_lookup', { key: 'usage-topic' });
        if (nodePlatform.path.caseSensitive) {
          // Two different files here, so the call has to say which one it means.
          assert.strictEqual(looked.isError, true);
          assert.match(String(looked.body), /started with 2 maps/);
        } else {
          assert.strictEqual(looked.isError, false);
          assert.strictEqual((looked.body as { map: string }).map, 'keys.ditamap');
        }
      } finally {
        await client.close();
      }
    }
  });

  it('is not guessed when the server was started with several: the call names one', async () => {
    const client = await start('--map', 'guide.ditamap', '--map', 'keys.ditamap');
    try {
      const guessed = await call(client, 'key_lookup', { key: 'usage-topic' });
      assert.strictEqual(guessed.isError, true);
      assert.match(String(guessed.body), /started with 2 maps: name the one whose keys to read with "map"/);

      const named = await call(client, 'key_lookup', { key: 'usage-topic', map: 'keys.ditamap' });
      assert.strictEqual((named.body as { map: string }).map, 'keys.ditamap');
    } finally {
      await client.close();
    }
  });
});

describe('the server started with --allow-write', () => {
  it('offers rename_apply and links_apply besides the read-only tools, each marked as destructive', async () => {
    const transport = new StdioClientTransport({ command: process.execPath, args: [cli, '--allow-write'], cwd: projectDir });
    const client = new Client({ name: 'dita-mcp-test', version: '0.0.0' });
    await client.connect(transport);
    try {
      const { tools } = await client.listTools();
      assert.deepStrictEqual(tools.map((t) => t.name).sort(), [...TOOL_NAMES, 'links_apply', 'rename_apply'].sort());
      for (const tool of tools) {
        const writes = tool.name.endsWith('_apply');
        assert.strictEqual(tool.annotations?.readOnlyHint, !writes, tool.name);
        if (writes) assert.strictEqual(tool.annotations?.destructiveHint, true, tool.name);
      }
    } finally {
      await client.close();
    }
  });
});

describe('a project outside a repository, with no root named', () => {
  const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const map = (href: string): string =>
    `${HEAD}<map class="- map/map "><topicref class="- map/topicref " href="${href}"/></map>\n`;
  const topic = (id: string): string => `${HEAD}<topic class="- topic/topic " id="${id}"><title class="- topic/title ">${id}</title></topic>\n`;

  const ask = async (yDitaval: string, tool: string): Promise<Answer> => {
    const dir = mkdtempSync(join(tmpdir(), 'dita-mcp-nogit-'));
    const client = new Client({ name: 'dita-mcp-test', version: '0.0.0' });
    try {
      writeFileSync(join(dir, 'a.ditamap'), map('a.dita'));
      writeFileSync(join(dir, 'b.ditamap'), map('b.dita'));
      writeFileSync(join(dir, 'a.dita'), topic('a'));
      writeFileSync(join(dir, 'b.dita'), topic('b'));
      writeFileSync(join(dir, 'x.ditaval'), `${HEAD}<val/>\n`);
      writeFileSync(join(dir, 'y.ditaval'), yDitaval);
      const maps = [
        { map: 'a.ditamap', ditaval: 'x.ditaval' },
        { map: 'b.ditamap', ditaval: 'y.ditaval' },
      ];
      writeFileSync(join(dir, 'dita-check.json'), JSON.stringify({ maps }));
      await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli], cwd: dir }));
      return (await client.callTool({ name: tool, arguments: {} })) as Answer;
    } finally {
      await client.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };

  for (const tool of ['check', 'project_diagnostics']) {
    it(`answers ${tool} for maps with different DITAVALs`, async () => {
      const answer = await ask(`${HEAD}<val/>\n`, tool);
      assert.notStrictEqual(answer.isError, true, answer.content[0]?.text);
    });
  }

  it('reports an invalid DITAVAL as an issue of the diagnostics', async () => {
    const answer = await ask('<val><prop', 'project_diagnostics');
    assert.notStrictEqual(answer.isError, true, answer.content[0]?.text);
    const body = JSON.parse(answer.content[0]?.text ?? '') as { issues: Array<{ code: string }>; analysis: { status: string } };
    assert.ok(body.issues.some((i) => i.code === 'ditaval-invalid'));
    assert.strictEqual(body.analysis.status, 'partial');
  });
});

describe('project diagnostics with nothing naming a project', () => {
  /** A client that tells the server its workspace folders; the server itself runs somewhere else. */
  const ask = async (folders: string[], args: Record<string, unknown> = {}): Promise<{ root: string; issues: Array<{ code: string }> }> => {
    const elsewhere = mkdtempSync(join(tmpdir(), 'dita-mcp-elsewhere-'));
    const client = new Client({ name: 'dita-mcp-test', version: '0.0.0' }, { capabilities: { roots: {} } });
    client.setRequestHandler(ListRootsRequestSchema, async () => ({ roots: folders.map((f) => ({ uri: pathToFileURL(f).href })) }));
    try {
      await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli], cwd: elsewhere }));
      const answer = (await client.callTool({ name: 'project_diagnostics', arguments: args })) as Answer;
      assert.notStrictEqual(answer.isError, true, answer.content[0]?.text);
      const body = JSON.parse(answer.content[0]?.text ?? '') as { root: string; issues: Array<{ code: string }> };
      return { ...body, root: body.root === realpathSync(elsewhere) || body.root === elsewhere ? 'server folder' : body.root };
    } finally {
      await client.close();
      rmSync(elsewhere, { recursive: true, force: true });
    }
  };

  it('looks at the one workspace folder of the client, not the folder the server runs in', async () => {
    assert.strictEqual((await ask([projectDir])).root, projectDir);
  });

  it('takes the root a call names over the workspace folder', async () => {
    const other = resolve(projectDir, '..', 'scoped');
    assert.strictEqual((await ask([projectDir], { root: other })).root, other);
  });

  it('does not pick among several workspace folders, and says so', async () => {
    const result = await ask([projectDir, resolve(projectDir, '..', 'scoped')]);
    assert.strictEqual(result.root, 'server folder');
    assert.ok(result.issues.some((i) => i.code === 'several-workspace-folders'));
  });

  it('does not take the home folder for a project', async () => {
    assert.strictEqual((await ask([homedir()])).root, 'server folder');
  });
});
