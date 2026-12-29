// A server started away from the project, as an IDE starts it: each call must still be read with the project's
// dita-check.json, so that it answers as the command line run in the project folder does.

import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const cli = resolve(__dirname, '..', '..', 'dist', 'cli.js');

const BOOK = '<?xml version="1.0" encoding="UTF-8"?>\n<bookmap xml:lang="en"><booktitle><mainbooktitle>Acme Guide<ph deliveryTarget="pdf"> (PDF edition)</ph></mainbooktitle></booktitle><chapter href="topic.dita"/></bookmap>\n';
const TOPIC =
  '<?xml version="1.0" encoding="UTF-8"?>\n<topic id="t1" xml:lang="en"><title>Widget</title><body><p>Use the alpha widget to trim edges.</p><p deliveryTarget="pdf">The alpha widget also prints a report.</p></body></topic>\n';
const DITAVAL = '<val><prop att="deliveryTarget" val="pdf" action="exclude"/></val>\n';
const CONFIG = '{"maps":[{"map":"book.ditamap","ditaval":"filter.ditaval"}]}';

interface Found {
  root: string;
  config: string | null;
  filters: Array<{ map: string; ditaval: string | null }>;
  hits: { total: number; items: Array<{ breadcrumbs: string[][] }> };
}

describe('a server started outside the project', () => {
  const made: string[] = [];
  const clients: Client[] = [];
  const folder = (files: Record<string, string>): string => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-discovery-')));
    made.push(dir);
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    return dir;
  };
  const project = (at = ''): string =>
    folder({ [`${at}book.ditamap`]: BOOK, [`${at}topic.dita`]: TOPIC, [`${at}filter.ditaval`]: DITAVAL, [`${at}dita-check.json`]: CONFIG });
  const start = async (...args: string[]): Promise<Client> => {
    const client = new Client({ name: 'dita-mcp-test', version: '0.0.0' });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, ...args], cwd: folder({}) }));
    clients.push(client);
    return client;
  };
  const ask = async (client: Client, args: Record<string, unknown>) => {
    const answer = (await client.callTool({ name: 'search', arguments: { query: 'alpha widget', ...args } })) as { isError?: boolean; content: Array<{ text?: string }> };
    return { isError: answer.isError === true, text: answer.content[0]?.text ?? '' };
  };
  const found = async (client: Client, args: Record<string, unknown>): Promise<Found> => {
    const { isError, text } = await ask(client, args);
    assert.strictEqual(isError, false, text);
    return JSON.parse(text) as Found;
  };

  after(async () => {
    for (const client of clients) await client.close();
    for (const dir of made) rmSync(dir, { recursive: true, force: true });
  });

  const filtered = (result: Found, dir: string): void => {
    assert.strictEqual(result.config, join(dir, 'dita-check.json'));
    assert.strictEqual(result.hits.total, 1);
    assert.doesNotMatch(JSON.stringify(result.hits.items[0].breadcrumbs), /PDF edition/);
  };

  it('applies the DITAVAL of the config in the root a call names, and says so', async () => {
    const dir = project();
    const result = await found(await start(), { root: dir, maps: ['book.ditamap'] });
    filtered(result, dir);
    assert.deepStrictEqual(result.filters, [{ map: 'book.ditamap', ditaval: 'filter.ditaval' }]);
  });

  it('finds it from an absolute map alone, and beside a map below the named root', async () => {
    const client = await start();
    const flat = project();
    filtered(await found(client, { maps: [join(flat, 'book.ditamap')] }), flat);
    const nested = project('docs/');
    filtered(await found(client, { root: nested, maps: ['docs/book.ditamap'] }), join(nested, 'docs'));
  });

  it('finds the config at the project root after fitting widened the root of a map in a subfolder', async () => {
    const inSubfolder = '<?xml version="1.0" encoding="UTF-8"?>\n<bookmap xml:lang="en"><booktitle><mainbooktitle>Acme Guide<ph deliveryTarget="pdf"> (PDF edition)</ph></mainbooktitle></booktitle><chapter href="../topics/topic.dita"/></bookmap>\n';
    const dir = folder({
      'maps/book.ditamap': inSubfolder,
      'topics/topic.dita': TOPIC,
      'filter.ditaval': DITAVAL,
      'dita-check.json': '{"maps":[{"map":"maps/book.ditamap","ditaval":"filter.ditaval"}]}',
    });
    const result = await found(await start(), { maps: [join(dir, 'maps', 'book.ditamap')] });
    assert.strictEqual(result.root, dir);
    assert.strictEqual(result.config, join(dir, 'dita-check.json'));
    assert.deepStrictEqual(result.filters, [{ map: 'maps/book.ditamap', ditaval: 'filter.ditaval' }]);
    assert.strictEqual(result.hits.total, 1);
    assert.doesNotMatch(JSON.stringify(result.hits.items[0].breadcrumbs), /PDF edition/);
  });

  it('says that no config and no DITAVAL are in effect when the project has none', async () => {
    const dir = folder({ 'book.ditamap': BOOK, 'topic.dita': TOPIC });
    const result = await found(await start(), { root: dir, maps: ['book.ditamap'] });
    assert.strictEqual(result.config, null);
    assert.deepStrictEqual(result.filters, [{ map: 'book.ditamap', ditaval: null }]);
    assert.strictEqual(result.hits.total, 2);
  });

  it('reads the config again on the next call, and reports one that is wrong', async () => {
    const dir = project();
    const client = await start();
    filtered(await found(client, { root: dir }), dir);
    writeFileSync(join(dir, 'dita-check.json'), '{ "map": [] }');
    const wrong = await ask(client, { root: dir, maps: ['book.ditamap'] });
    assert.strictEqual(wrong.isError, true);
    assert.match(wrong.text, /unknown key "map"/);
  });

  it('does not read a config outside the folder given with --root', async () => {
    const outside = folder({ 'dita-check.json': 'not JSON' });
    const inside = project();
    const refused = await ask(await start('--root', inside), { root: outside, maps: [join(inside, 'book.ditamap')] });
    assert.strictEqual(refused.isError, true);
    assert.doesNotMatch(refused.text, /not valid JSON/);
  });
});
