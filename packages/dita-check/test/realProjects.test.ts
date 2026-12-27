import * as assert from 'node:assert';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkMaps } from '../src/check';

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const map = (href: string): string => `${HEAD}<map class="- map/map "><topicref class="- map/topicref " href="${href}"/></map>\n`;
const topic = (encoding: string, body = ''): string =>
  `<?xml version="1.0" encoding="${encoding}"?>\n<topic class="- topic/topic " id="t"><title class="- topic/title ">登录</title>${body}</topic>\n`;

const project = (href: string): string => {
  const dir = mkdtempSync(join(tmpdir(), 'dita-check-real-'));
  writeFileSync(join(dir, 'g.ditamap'), map(href));
  return dir;
};
const run = async (dir: string): Promise<string[]> =>
  (await checkMaps([{ map: join(dir, 'g.ditamap') }], { root: dir })).findings.map((f) => `${f.file} ${f.category}`);

describe('a UTF-16 file with a byte order mark', () => {
  for (const order of ['LE', 'BE'] as const) {
    it(`is checked, and only named as not UTF-8 (${order})`, async () => {
      const dir = project('t.dita');
      try {
        const bytes = Buffer.from(`\uFEFF${topic('UTF-16', '<body class="- topic/body "><image class="- topic/image " href="gone.png"/></body>')}`, 'utf16le');
        writeFileSync(join(dir, 't.dita'), order === 'LE' ? bytes : bytes.swap16());
        assert.deepStrictEqual((await run(dir)).sort(), ['t.dita missing-resource', 't.dita non-utf8-file']);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});

describe('a topic in a folder that may not be opened', () => {
  it('is unreadable, not missing', async function () {
    // Windows ignores the mode, and root may open any folder.
    if (process.platform === 'win32' || process.getuid?.() === 0) this.skip();
    const dir = project('locked/t.dita');
    try {
      mkdirSync(join(dir, 'locked'));
      writeFileSync(join(dir, 'locked', 't.dita'), topic('UTF-8'));
      chmodSync(join(dir, 'locked'), 0);
      assert.deepStrictEqual(await run(dir), ['locked/t.dita validation']);
    } finally {
      chmodSync(join(dir, 'locked'), 0o755);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is unreadable, not missing, when the root is reached through a link', async function () {
    if (process.platform === 'win32' || process.getuid?.() === 0) this.skip();
    const dir = project('locked/t.dita');
    const alias = `${dir}-link`;
    try {
      symlinkSync(dir, alias, 'dir');
    } catch {
      rmSync(dir, { recursive: true, force: true });
      this.skip();
    }
    try {
      mkdirSync(join(dir, 'locked'));
      writeFileSync(join(dir, 'locked', 't.dita'), topic('UTF-8'));
      chmodSync(join(dir, 'locked'), 0);
      assert.deepStrictEqual(await run(alias), ['locked/t.dita validation']);
    } finally {
      chmodSync(join(dir, 'locked'), 0o755);
      unlinkSync(alias);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
