import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { checkProject } from '../src/check';
import { fitRoot } from '../src/fitRoot';
import { keyLookup, listKeys } from '../src/keys';
import { mapOutline } from '../src/mapOutline';
import { refsOf } from '../src/refsOf';
import { renamePreview } from '../src/rename';
import { findUnreferenced } from '../src/unreferenced';
import { whereUsed } from '../src/whereUsed';

const cli = resolve(__dirname, '..', '..', 'dist', 'cli.js');
const NOTE = /no repository was found above the map and no root was named/;

/** The warnings of an answer that has them under `warnings`, whatever else it says there. */
const notes = (result: { warnings?: string[] }): string[] => (result.warnings ?? []).filter((w) => NOTE.test(w));

describe('the warning that a root guessed from the map left files out', () => {
  let folder: string;
  const write = (files: Record<string, string>): void => {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(folder, name)), { recursive: true });
      writeFileSync(join(folder, name), text.startsWith('<') ? `<?xml version="1.0"?>${text}` : text);
    }
  };
  beforeEach(() => {
    folder = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-note-')));
  });
  // A folder that is still a process's working folder cannot go on windows (EBUSY); the server of the protocol test
  // was asked to leave just now, and these retries wait out its last moments.
  afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

  /** maps/ beside topics/, and the topic was moved without its reference: fitRoot cannot grow over a file that is not there. */
  const movedTopic = (): void =>
    write({
      'maps/book.ditamap': '<map><title>B</title><keydef keys="k" href="../topics/real.dita"/><topicref href="../topics/real.dita"/></map>',
      'moved/real.dita': '<topic id="real"><title>Real</title></topic>',
    });

  /** Every tool, asked about the same project, as the server asks it: the scope goes through fitRoot first. */
  const everyTool = async (args: { root?: string }): Promise<Array<[string, { warnings?: string[] }]>> => {
    const base = await fitRoot({ ...args, maps: [join(folder, 'maps/book.ditamap')] }, undefined, folder);
    const key = { map: join(folder, 'maps/book.ditamap'), root: args.root };
    const keyBase = { ...key, rootGuessed: base.rootGuessed };
    return [
      ['check', await checkProject(base, undefined, folder)],
      ['where_used', await whereUsed({ ...base, file: 'moved/real.dita' }, undefined, folder)],
      ['refs_of', await refsOf({ ...base, file: 'maps/book.ditamap' }, undefined, folder)],
      ['unreferenced', await findUnreferenced(base, undefined, folder)],
      ['map_outline', await mapOutline(base, undefined, folder)],
      ['rename_preview', await renamePreview({ ...base, renames: [{ from: 'moved/real.dita', to: 'moved/new.dita' }] }, undefined, folder)],
      ['key_lookup', await keyLookup({ ...keyBase, key: 'k' }, undefined, folder)],
      ['list_keys', await listKeys(keyBase, undefined, folder)],
    ];
  };

  it('is in the answer of every tool, once, naming the file that was left out and what to do', async () => {
    movedTopic();
    for (const [tool, result] of await everyTool({})) {
      const found = notes(result);
      assert.strictEqual(found.length, 1, `${tool} has ${found.length} notes`);
      assert.match(found[0], /\.\.\/topics\/real\.dita/, tool);
      assert.match(found[0], /"root"/, tool);
    }
  });

  it('is left out of an answer that has nothing to say: no empty warnings where the field is optional', async () => {
    write({ 'maps/book.ditamap': '<map><title>B</title><topicref href="a.dita"/></map>', 'maps/a.dita': '<topic id="a"><title>A</title></topic>' });
    for (const [tool, result] of await everyTool({})) {
      // These two always have the field, for the warnings of their own (a rename of a file that is not there).
      if (tool === 'rename_preview' || tool === 'unreferenced') assert.deepStrictEqual(notes(result), [], tool);
      else assert.ok(!('warnings' in result), `${tool} has a warnings field`);
    }
  });

  it('is not given when the root was named, which is a decision', async () => {
    movedTopic();
    for (const [tool, result] of await everyTool({ root: join(folder, 'maps') })) assert.deepStrictEqual(notes(result), [], tool);
  });

  it('is not given in a repository, whose root is the repository', async () => {
    movedTopic();
    mkdirSync(join(folder, '.git'));
    for (const [tool, result] of await everyTool({})) assert.deepStrictEqual(notes(result), [], tool);
  });

  it('names three of the files and counts the rest', async () => {
    write({
      'maps/book.ditamap': `<map><title>B</title>${[1, 2, 3, 4, 5].map((n) => `<topicref href="../gone/t${n}.dita"/>`).join('')}</map>`,
    });
    const base = await fitRoot({ maps: [join(folder, 'maps/book.ditamap')] }, undefined, folder);
    const [note] = notes(await mapOutline(base, undefined, folder));
    assert.match(note, /5 files .* were not read \(\.\.\/gone\/t1\.dita, \.\.\/gone\/t2\.dita, \.\.\/gone\/t3\.dita, and 2 more\)/);
  });

  it('is still given when fitRoot grew the root and a file lies out of its reach, because the grown root is still a guess', async () => {
    write({
      'maps/book.ditamap': '<map><title>B</title><topicref href="../topics/a.dita"/><topicref href="../../missing/b.dita"/></map>',
      'topics/a.dita': '<topic id="a"><title>A</title></topic>',
    });
    const base = await fitRoot({ maps: [join(folder, 'maps/book.ditamap')] }, undefined, folder);
    assert.strictEqual(base.root, folder);
    assert.strictEqual(base.rootGuessed, true);
    const [note] = notes(await whereUsed({ ...base, file: 'topics/a.dita' }, undefined, folder));
    assert.match(note, /1 file the project names lie outside it and was not read \(\.\.\/missing\/b\.dita\)/);
  });

  it('is not given when fitRoot grew the root over everything the maps name', async () => {
    write({
      'maps/book.ditamap': '<map><title>B</title><topicref href="../topics/a.dita"/></map>',
      'topics/a.dita': '<topic id="a"><title>A</title></topic>',
    });
    const base = await fitRoot({ maps: [join(folder, 'maps/book.ditamap')] }, undefined, folder);
    assert.deepStrictEqual(notes(await whereUsed({ ...base, file: 'topics/a.dita' }, undefined, folder)), []);
  });

  describe('over the protocol', () => {
    // The key tools take their scope through a path of their own (keyScope), where the flag fitRoot sets could be
    // lost. The server runs with the folder as its working folder, so it is closed here and not in an after: the
    // "after each" that takes the folder away runs before any after of this describe, and windows holds the folder
    // for the child until it is gone.
    it('reaches the key tools, which take their root from fitRoot too', async () => {
      write({
        'maps/book.ditamap': '<map><title>B</title><keydef keys="k" href="../topics/a.dita"/><topicref href="../../missing/b.dita"/></map>',
        'topics/a.dita': '<topic id="a"><title>A</title></topic>',
      });
      const client = new Client({ name: 'dita-mcp-test', version: '0.0.0' });
      try {
        await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli], cwd: folder }));
        const map = join(folder, 'maps/book.ditamap');
        for (const [name, args] of [
          ['list_keys', { map }],
          ['key_lookup', { map, key: 'k' }],
        ] as const) {
          const answer = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ text?: string }> };
          assert.notStrictEqual(answer.isError, true, answer.content[0]?.text);
          const found = notes(JSON.parse(answer.content[0].text ?? '{}') as { warnings?: string[] });
          assert.strictEqual(found.length, 1, name);
          assert.match(found[0], /\.\.\/missing\/b\.dita/, name);
        }
      } finally {
        await client.close();
      }
    });
  });
});
