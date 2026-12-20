import * as assert from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { planLinks, planRename, writePlan, type FilePlan } from '../src';
import { map, project, read, scopeOf, tools, topic, TOPIC_HEAD } from './helpers';

// 测试标题 ("test title") in GBK, which is not valid UTF-8.
const GBK_TITLE = Buffer.from([0xb2, 0xe2, 0xca, 0xd4, 0xb1, 0xea, 0xcc, 0xe2]);

/** A GBK topic that holds `body`, as bytes. */
const gbkTopic = (body: string): Buffer =>
  Buffer.concat([Buffer.from('<?xml version="1.0" encoding="GBK"?>\n<topic id="legacy"><title>'), GBK_TITLE, Buffer.from(`</title><body><p>${body}</p></body></topic>\n`)]);

/** A UTF-16LE topic with its byte order mark. */
const utf16Topic = (body: string): Buffer =>
  Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`<topic id="wide"><title>wide</title><body><p>${body}</p></body></topic>\n`, 'utf16le')]);

const bytes = (dir: string, path: string): Buffer => readFileSync(join(dir, path));

describe('a file that is not UTF-8', () => {
  const files = (): Record<string, string> => ({
    'guide.ditamap': map('intro.dita', 'usage.dita', 'legacy.dita', 'wide.dita'),
    'intro.dita': topic('intro', '<xref href="usage.dita"/>'),
    'usage.dita': topic('usage'),
  });
  const withLegacy = (): string => {
    const dir = project(files());
    writeFileSync(join(dir, 'legacy.dita'), gbkTopic('<xref href="usage.dita"/>'));
    writeFileSync(join(dir, 'wide.dita'), utf16Topic('<xref href="usage.dita"/>'));
    return dir;
  };

  it('is left as it is by a rename, and the plan says it was not searched', async () => {
    const dir = withLegacy();
    const before = { legacy: bytes(dir, 'legacy.dita'), wide: bytes(dir, 'wide.dita') };
    const plan = await planRename(scopeOf(dir), tools, 'usage.dita', 'sub/usage.dita', dir);
    assert.deepStrictEqual([...new Set(plan.edits.map((e) => e.file))], ['guide.ditamap', 'intro.dita']);
    assert.ok(plan.warnings.some((w) => /^legacy\.dita: is not valid UTF-8/.test(w)), plan.warnings.join('; '));
    assert.ok(plan.warnings.some((w) => /^wide\.dita: is not valid UTF-8/.test(w)), plan.warnings.join('; '));
    writePlan(plan.root, plan.files, plan.rename);
    assert.ok(read(dir, 'intro.dita').includes('href="sub/usage.dita"'));
    assert.deepStrictEqual(bytes(dir, 'legacy.dita'), before.legacy, 'the GBK bytes are still there');
    assert.deepStrictEqual(bytes(dir, 'wide.dita'), before.wide);
  });

  it('is left as it is by a link repair, which still repairs the files it can read', async () => {
    // usage.dita is only in tasks/, so every reference to it is broken.
    const dir = project({
      'guide.ditamap': map('intro.dita', 'legacy.dita'),
      'intro.dita': topic('intro', '<xref href="usage.dita"/>'),
      'tasks/usage.dita': topic('usage'),
    });
    writeFileSync(join(dir, 'legacy.dita'), gbkTopic('<xref href="usage.dita"/>'));
    const before = bytes(dir, 'legacy.dita');
    const plan = await planLinks(scopeOf(dir), tools);
    assert.ok(plan.warnings.some((w) => /^legacy\.dita: is not valid UTF-8/.test(w)), plan.warnings.join('; '));
    assert.ok(plan.files.every((f) => !f.path.endsWith('legacy.dita')));
    writePlan(plan.root, plan.files);
    assert.ok(read(dir, 'intro.dita').includes('href="tasks/usage.dita"'));
    assert.deepStrictEqual(bytes(dir, 'legacy.dita'), before);
  });

  it('is moved with its bytes when it is the file that is renamed', async () => {
    const dir = project({ 'guide.ditamap': map('legacy.dita') });
    writeFileSync(join(dir, 'legacy.dita'), gbkTopic('<xref href="other.dita"/>'));
    const before = bytes(dir, 'legacy.dita');
    const plan = await planRename(scopeOf(dir), tools, 'legacy.dita', 'sub/legacy.dita', dir);
    assert.ok(plan.warnings.some((w) => /^legacy\.dita: is not valid UTF-8/.test(w)));
    writePlan(plan.root, plan.files, plan.rename);
    assert.deepStrictEqual(bytes(dir, 'sub/legacy.dita'), before);
    assert.ok(read(dir, 'guide.ditamap').includes('href="sub/legacy.dita"'));
  });

  it('is refused by writePlan even when a plan for it is handed in, and nothing is written', () => {
    const dir = project({ 'guide.ditamap': map('intro.dita', 'legacy.dita'), 'intro.dita': topic('intro') });
    writeFileSync(join(dir, 'legacy.dita'), gbkTopic('<xref href="usage.dita"/>'));
    const before = bytes(dir, 'legacy.dita');
    // What a caller gets by decoding the file as UTF-8, which is what core does.
    const text = before.toString('utf8');
    const at = text.indexOf('usage.dita');
    const legacy: FilePlan = { path: join(dir, 'legacy.dita'), source: { text, bom: false }, edits: [{ start: at, end: at + 'usage.dita'.length, newText: 'using.dita' }] };
    const intro = read(dir, 'intro.dita');
    const edit: FilePlan = { path: join(dir, 'intro.dita'), source: { text: intro, bom: false }, edits: [{ start: intro.indexOf('<body>'), end: intro.indexOf('<body>'), newText: '<!-- x -->' }] };
    assert.throws(() => writePlan(dir, [edit, legacy]), /legacy\.dita is not valid UTF-8/);
    assert.deepStrictEqual(bytes(dir, 'legacy.dita'), before);
    assert.strictEqual(read(dir, 'intro.dita'), intro, 'the readable file was not written either');
  });

  it('is not mistaken for a file that holds U+FFFD as UTF-8', async () => {
    const dir = project({
      'guide.ditamap': map('intro.dita', 'usage.dita', 'odd.dita'),
      'intro.dita': topic('intro', '<xref href="usage.dita"/>'),
      'usage.dita': topic('usage'),
      'odd.dita': `${TOPIC_HEAD}<topic id="odd"><title>odd</title><body><p>a \uFFFD b <xref href="usage.dita"/></p></body></topic>\n`,
    });
    const plan = await planRename(scopeOf(dir), tools, 'usage.dita', 'using.dita', dir);
    assert.deepStrictEqual([...new Set(plan.edits.map((e) => e.file))], ['guide.ditamap', 'intro.dita', 'odd.dita']);
    assert.ok(!plan.warnings.some((w) => /UTF-8/.test(w)));
    writePlan(plan.root, plan.files, plan.rename);
    assert.ok(read(dir, 'odd.dita').includes('a \uFFFD b <xref href="using.dita"/>'));
  });
});
