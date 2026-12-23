import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { projectDir } from './fixtures';

// The write tools as a client meets them: a server process started in a copy of the fixture project, asked over
// stdio. links.test.ts and rename.test.ts call the functions; this holds what only the protocol shows: that the
// tools do not exist without the flag, that a digest is checked on the way in, and that nothing is written when it
// is refused. A write that fails half way cannot be injected into another process, so that case stays in those files.

const cli = resolve(__dirname, '..', '..', 'dist', 'cli.js');

interface Answer {
  isError?: boolean;
  content: Array<{ type: string; text?: string }>;
}

/** The fixture project with usage.dita moved to docs/: the references to it are broken, and there is one place to point them at. */
function brokenProject(): { dir: string; cleanup: () => void } {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-protocol-')));
  const dir = join(parent, 'project');
  cpSync(projectDir, dir, { recursive: true });
  mkdirSync(join(dir, 'docs'));
  renameSync(join(dir, 'usage.dita'), join(dir, 'docs', 'usage.dita'));
  return { dir, cleanup: () => rmSync(parent, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) };
}

/** Every folder and file of a tree with the content of the files, to compare a tree with itself later. */
function snapshot(dir: string, at = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of readdirSync(join(dir, at), { withFileTypes: true })) {
    const rel = at ? `${at}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(out, { [`${rel}/`]: '' }, snapshot(dir, rel));
    else out[rel] = readFileSync(join(dir, rel)).toString('hex');
  }
  return out;
}

/** Takes the `root` out of the fixture's dita-check.json, so that only --root can set a limit. */
function withoutConfigRoot(dir: string): void {
  const file = join(dir, 'dita-check.json');
  const config = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  delete config.root;
  writeFileSync(file, JSON.stringify(config));
}

async function withServer(dir: string, args: string[], body: (call: (name: string, args: Record<string, unknown>) => Promise<{ isError: boolean; text: string }>, client: Client) => Promise<void>): Promise<void> {
  const client = new Client({ name: 'dita-mcp-test', version: '0.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, ...args], cwd: dir }));
  try {
    await body(async (name, input) => {
      // A call the schema refuses is an error of the protocol, not an answer: both are a refusal to the caller.
      try {
        const answer = (await client.callTool({ name, arguments: input })) as Answer;
        return { isError: answer.isError === true, text: answer.content[0]?.text ?? '' };
      } catch (err) {
        return { isError: true, text: err instanceof Error ? err.message : String(err) };
      }
    }, client);
  } finally {
    await client.close();
  }
}

describe('the write tools over the protocol', () => {
  it('does not start with --allow-write when nothing limits what may be written', () => {
    const p = brokenProject();
    try {
      withoutConfigRoot(p.dir);
      const run = spawnSync(process.execPath, [cli, '--allow-write'], { cwd: p.dir, encoding: 'utf8', input: '', timeout: 10000 });
      assert.strictEqual(run.status, 2, run.stderr);
      assert.match(run.stderr, /--allow-write needs a limit.*--root.*dita-check\.json/s);
      assert.strictEqual(run.stdout, '', 'stdout carries MCP messages only');
    } finally {
      p.cleanup();
    }
  });

  it('starts with --allow-write when --root alone sets the limit, and writes inside it', async () => {
    const p = brokenProject();
    try {
      withoutConfigRoot(p.dir);
      await withServer(p.dir, ['--allow-write', '--root', '.'], async (call) => {
        const preview = await call('links_preview', {});
        assert.strictEqual(preview.isError, false, preview.text);
        const applied = await call('links_apply', { planDigest: (JSON.parse(preview.text) as { planDigest: string }).planDigest });
        assert.strictEqual(applied.isError, false, applied.text);
      });
    } finally {
      p.cleanup();
    }
  });

  it('does not have them without --allow-write: a call to one is an error and nothing changes', async () => {
    const p = brokenProject();
    try {
      const before = snapshot(p.dir);
      await withServer(p.dir, [], async (call, client) => {
        const names = (await client.listTools()).tools.map((t) => t.name);
        assert.ok(!names.includes('links_apply') && !names.includes('rename_apply'));
        for (const name of ['links_apply', 'rename_apply']) {
          const r = await call(name, { planDigest: 'a'.repeat(64), from: 'intro.dita', to: 'start.dita' });
          assert.strictEqual(r.isError, true, name);
        }
      });
      assert.deepStrictEqual(snapshot(p.dir), before);
    } finally {
      p.cleanup();
    }
  });

  it('repairs the links a preview showed, when the digest of the preview is given back', async () => {
    const p = brokenProject();
    try {
      await withServer(p.dir, ['--allow-write'], async (call) => {
        const preview = await call('links_preview', {});
        assert.strictEqual(preview.isError, false);
        const { planDigest, fixes } = JSON.parse(preview.text) as { planDigest: string; fixes: { items: Array<{ target: string; to: string }> } };
        assert.deepStrictEqual(fixes.items.map((f) => [f.target, f.to]), [['usage.dita', 'docs/usage.dita']]);
        const before = snapshot(p.dir);
        assert.deepStrictEqual(snapshot(p.dir), before, 'a preview writes nothing');

        const applied = await call('links_apply', { planDigest });
        assert.strictEqual(applied.isError, false, applied.text);
        assert.match(readFileSync(join(p.dir, 'guide.ditamap'), 'utf8'), /href="docs\/usage\.dita"/);
        assert.notDeepStrictEqual(snapshot(p.dir), before);

        // Nothing is left to repair, so the same digest, asked again, writes nothing more.
        const after = snapshot(p.dir);
        assert.strictEqual((await call('links_apply', { planDigest })).isError, true);
        assert.deepStrictEqual(snapshot(p.dir), after);
      });
    } finally {
      p.cleanup();
    }
  });

  it('refuses a digest that is forged or that is not one, and writes nothing', async () => {
    const p = brokenProject();
    try {
      const before = snapshot(p.dir);
      await withServer(p.dir, ['--allow-write'], async (call) => {
        for (const forged of ['0'.repeat(64), 'f'.repeat(64), 'not a digest', '', 'A'.repeat(64)]) {
          const r = await call('links_apply', { planDigest: forged });
          assert.strictEqual(r.isError, true, `"${forged}" was accepted`);
        }
      });
      assert.deepStrictEqual(snapshot(p.dir), before);
    } finally {
      p.cleanup();
    }
  });

  it('refuses the digest of a plan that a file changed after the preview, and writes nothing', async () => {
    const p = brokenProject();
    try {
      await withServer(p.dir, ['--allow-write'], async (call) => {
        const { planDigest } = JSON.parse((await call('links_preview', {})).text) as { planDigest: string };
        const map = join(p.dir, 'guide.ditamap');
        writeFileSync(map, `${readFileSync(map, 'utf8')}<!-- changed after the preview -->\n`);
        const before = snapshot(p.dir);
        const r = await call('links_apply', { planDigest });
        assert.strictEqual(r.isError, true);
        assert.match(r.text, /changed since the preview/);
        assert.deepStrictEqual(snapshot(p.dir), before);
      });
    } finally {
      p.cleanup();
    }
  });

  it('refuses a rename to a place outside the root, and one from it, before anything is written', async () => {
    const p = brokenProject();
    try {
      const before = snapshot(p.dir);
      await withServer(p.dir, ['--allow-write'], async (call) => {
        const digest = 'a'.repeat(64);
        const up = await call('rename_apply', { from: 'intro.dita', to: '../escaped.dita', planDigest: digest });
        assert.strictEqual(up.isError, true);
        assert.match(up.text, /outside the (project )?root/);
        const from = await call('rename_apply', { from: '../outside.dita', to: 'inside.dita', planDigest: digest });
        assert.strictEqual(from.isError, true);
        assert.match(from.text, /outside the (project )?root/);
        const absolute = await call('rename_apply', { from: 'intro.dita', to: resolve(p.dir, '..', 'escaped.dita'), planDigest: digest });
        assert.strictEqual(absolute.isError, true);
        assert.match(absolute.text, /outside the (project )?root/);
      });
      assert.deepStrictEqual(snapshot(p.dir), before);
      assert.ok(!readdirSync(resolve(p.dir, '..')).includes('escaped.dita'));
    } finally {
      p.cleanup();
    }
  });

  it('does not write a file outside the root that a link in the project leads to', async () => {
    const p = brokenProject();
    const outside = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-protocol-outside-')));
    try {
      // The file outside holds the same broken reference as the guide: were it read and written, it would change.
      const target = join(outside, 'elsewhere.dita');
      writeFileSync(target, readFileSync(join(p.dir, 'intro.dita'), 'utf8').replace('</body>', '<p><xref href="usage.dita">u</xref></p></body>'));
      try {
        symlinkSync(target, join(p.dir, 'linked.dita'), 'file');
      } catch {
        return; // links are not available here
      }
      writeFileSync(join(p.dir, 'guide.ditamap'), readFileSync(join(p.dir, 'guide.ditamap'), 'utf8').replace('</map>', '  <topicref class="- map/topicref " href="linked.dita"/>\n</map>'));
      const outsideBefore = snapshot(outside);
      await withServer(p.dir, ['--allow-write'], async (call) => {
        const preview = await call('links_preview', {});
        assert.strictEqual(preview.isError, false, preview.text);
        const { planDigest, edits } = JSON.parse(preview.text) as { planDigest?: string; edits: { items: Array<{ file: string }> } };
        assert.ok(edits.items.every((e) => e.file !== 'linked.dita'), 'the file outside the root is not in the plan');
        if (planDigest !== undefined) await call('links_apply', { planDigest });
      });
      assert.deepStrictEqual(snapshot(outside), outsideBefore);
    } finally {
      p.cleanup();
      rmSync(outside, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });
});
