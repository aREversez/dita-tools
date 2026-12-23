import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { check, type Finding } from '../src/check';
import { exitCodeFor } from '../src/exitCodes';
import { fixture } from './fixtures';

const brief = (findings: Finding[]): string[] => findings.map((f) => `${f.file}:${f.line} ${f.severity} ${f.category}`);

describe('check', () => {
  it('reports a broken reference as an error and its unreferenced target as a warning, with root-relative paths', async () => {
    const r = await check(fixture('sample', 'guide.ditamap'), { root: fixture('sample') });
    assert.deepStrictEqual(brief(r.findings), ['install.dita:15 error missing-reference', 'install.dita:15 warning unreferenced-link']);
    assert.strictEqual(r.findings[0].message, 'Referenced topic not found: troubleshooting.dita');
    assert.deepStrictEqual(r.refused, []);
  });

  it('reports nothing for a map that is fine', async () => {
    const r = await check(fixture('clean', 'guide.ditamap'), { root: fixture('clean') });
    assert.deepStrictEqual(r.findings, []);
  });

  it('reports a key that is not defined', async () => {
    const r = await check(fixture('undefined-key', 'guide.ditamap'), { root: fixture('undefined-key') });
    assert.deepStrictEqual(
      r.findings.filter((f) => f.category === 'undefined-key').map((f) => `${f.file} ${f.severity}`),
      ['one.dita error'],
    );
  });

  it('reads a keyscope on the root element of a submap: a scoped key resolves, the bare name does not', async () => {
    const r = await check(fixture('scoped-keys', 'guide.ditamap'), { root: fixture('scoped-keys') });
    assert.deepStrictEqual(
      r.findings.filter((f) => f.category === 'undefined-key').map((f) => `${f.file}:${f.line}`),
      ['uses.dita:7'],
    );
  });

  it('reports a topic id used by two files, which the core defaults leave off', async () => {
    const r = await check(fixture('duplicate-id', 'guide.ditamap'), { root: fixture('duplicate-id') });
    assert.ok(
      r.findings.some((f) => f.category === 'duplicate-id'),
      `no duplicate-id in: ${brief(r.findings).join(', ')}`,
    );
  });

  it('fails a warning-only project only when warnings are allowed to fail', async () => {
    const r = await check(fixture('warning-only', 'guide.ditamap'), { root: fixture('warning-only') });
    assert.deepStrictEqual(brief(r.findings), ['one.dita:5 warning unreferenced-link']);
    assert.strictEqual(exitCodeFor(r.findings, 'error'), 0);
    assert.strictEqual(exitCodeFor(r.findings, 'warning'), 1);
  });

  it('applies a DITAVAL that excludes by default without dropping the references in plain content', async () => {
    const dir = fixture('default-exclude');
    const r = await check(`${dir}/guide.ditamap`, { root: dir, ditaval: `${dir}/user.ditaval` });
    assert.deepStrictEqual(brief(r.findings), ['topic.dita:5 error missing-reference', 'topic.dita:5 warning unreferenced-link']);
    assert.ok(r.findings.every((f) => !f.message.includes('missing-for-admins')));
  });

  it('orders findings by character code, so the system language does not change the report', async () => {
    const r = await check(fixture('ordering', 'guide.ditamap'), { root: fixture('ordering') });
    assert.deepStrictEqual([...new Set(r.findings.map((f) => f.file))], ['Zebra.dita', 'apple.dita', '中文.dita', '安装.dita']);
  });

  describe('the read boundary', () => {
    const map = fixture('outside-root', 'repo', 'docs', 'guide.ditamap');

    it('does not read a topic outside the root, and reports the reference to it as an error', async () => {
      const r = await check(map, { root: fixture('outside-root', 'repo') });
      assert.ok(
        r.findings.some((f) => f.file === 'docs/guide.ditamap' && f.severity === 'error' && f.category === 'missing-reference'),
        `no error on the reference in: ${brief(r.findings).join(', ')}`,
      );
      assert.ok(r.findings.every((f) => !f.message.includes('nowhere.dita')), 'the outside topic was read');
      assert.ok(r.findings.every((f) => !f.file.startsWith('..')));
      assert.deepStrictEqual(r.refused, ['../outside/secret.dita']);
    });

    it('reads that topic when the root is wide enough', async () => {
      const r = await check(map, { root: fixture('outside-root') });
      assert.ok(r.findings.some((f) => f.file === 'outside/secret.dita' && f.message.includes('nowhere.dita')));
      assert.deepStrictEqual(r.refused, []);
    });
  });

  describe('input the tool refuses', () => {
    it('rejects a map that does not exist', async () => {
      await assert.rejects(check(fixture('clean', 'nope.ditamap'), { root: fixture('clean') }), /nope\.ditamap/);
    });

    it('rejects a topic given as the map, although the topic itself is fine', async () => {
      await assert.rejects(check(fixture('wrong-input', 'one.dita'), { root: fixture('wrong-input') }), /one\.dita: not a DITA map \(its root element is <topic>\)/);
    });

    it('rejects an XML file that is not DITA given as the map', async () => {
      await assert.rejects(check(fixture('wrong-input', 'other.xml'), { root: fixture('wrong-input') }), /not a DITA map \(its root element is <project>\)/);
    });

    it('accepts the specialized maps, with or without a DOCTYPE', async () => {
      for (const map of ['book.ditamap', 'scheme.ditamap']) {
        await assert.doesNotReject(check(fixture('wrong-input', map), { root: fixture('wrong-input') }), map);
      }
    });

    it('rejects a DITAVAL argument that is another kind of file', async () => {
      await assert.rejects(
        check(fixture('clean', 'guide.ditamap'), { root: fixture('clean'), ditaval: fixture('clean', 'guide.ditamap') }),
        /guide\.ditamap: not a DITAVAL file \(its root element is <map>\)/,
      );
      await assert.rejects(
        check(fixture('wrong-input', 'book.ditamap'), { root: fixture('wrong-input'), ditaval: fixture('wrong-input', 'empty.ditaval') }),
        /empty\.ditaval/,
      );
    });

    it('rejects a map outside the root', async () => {
      await assert.rejects(check(fixture('clean', 'guide.ditamap'), { root: fixture('sample') }), /outside the root/);
    });

    it('rejects a DITAVAL outside the root', async () => {
      await assert.rejects(
        check(fixture('clean', 'guide.ditamap'), { root: fixture('clean'), ditaval: fixture('sample', 'sample.ditaval') }),
        /outside the root/,
      );
    });

    it('rejects a DITAVAL that is not well-formed', async () => {
      await assert.rejects(
        check(fixture('clean', 'guide.ditamap'), { root: fixture('clean'), ditaval: fixture('clean', 'broken.ditaval') }),
        /broken\.ditaval/,
      );
    });
  });

  describe('a root that nothing named', () => {
    const made: string[] = [];
    after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
    /** maps/ beside topics/, outside a repository unless `git` is set. */
    const layout = (git: boolean): string => {
      const dir = mkdtempSync(join(tmpdir(), 'dita-check-root-'));
      made.push(dir);
      const files: Record<string, string> = {
        'maps/book.ditamap': '<?xml version="1.0"?><map><title>B</title><topicref href="../topics/a.dita"/></map>',
        'topics/a.dita': '<?xml version="1.0"?><topic id="a"><title>A</title></topic>',
        ...(git ? { '.git/HEAD': 'ref: refs/heads/main\n' } : {}),
      };
      for (const [name, text] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, name)), { recursive: true });
        writeFileSync(join(dir, name), text);
      }
      return dir;
    };

    it('is marked as guessed when it is the folder of the map, because no repository was found', async () => {
      const dir = layout(false);
      const r = await check(join(dir, 'maps', 'book.ditamap'));
      assert.strictEqual(r.rootGuessed, true);
      assert.deepStrictEqual(r.refused, ['../topics/a.dita']);
    });

    it('is not marked when a root is named, or when the root is a repository', async () => {
      const dir = layout(false);
      assert.strictEqual((await check(join(dir, 'maps', 'book.ditamap'), { root: dir })).rootGuessed, undefined);
      const repo = layout(true);
      assert.strictEqual((await check(join(repo, 'maps', 'book.ditamap'))).rootGuessed, undefined);
    });
  });
});

// 测试 in GBK.
const GBK = Buffer.from([0xb2, 0xe2, 0xca, 0xd4]);
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const topic = (id: string, title: Buffer | string, encoding = 'UTF-8'): Buffer =>
  Buffer.concat([
    Buffer.from(`<?xml version="1.0" encoding="${encoding}"?>\n<topic class="- topic/topic " id="${id}"><title class="- topic/title ">`),
    Buffer.from(title),
    Buffer.from('</title></topic>\n'),
  ]);
const mapOf = (...hrefs: string[]): string =>
  `${HEAD}<map class="- map/map "><title class="- topic/title ">G</title>\n${hrefs.map((h) => `<topicref class="- map/topicref " href="${h}"/>`).join('\n')}\n</map>\n`;
const temporary = (files: Record<string, Buffer | string>): string => {
  const dir = mkdtempSync(join(tmpdir(), 'dita-encoding-'));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return dir;
};

describe('a file that is not UTF-8', () => {
  const made: string[] = [];
  after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
  const run = async (files: Record<string, Buffer | string>) => {
    const dir = temporary(files);
    made.push(dir);
    return check(join(dir, 'g.ditamap'), { root: dir });
  };
  const encoding = (findings: Finding[]) => findings.filter((f) => f.category === 'non-utf8-file').map((f) => `${f.file}:${f.line} ${f.severity}`);

  it('is warned about, a GBK topic that otherwise passes', async () => {
    const r = await run({ 'g.ditamap': mapOf('a.dita', 'b.dita'), 'a.dita': topic('a', GBK, 'GBK'), 'b.dita': topic('b', 'fine') });
    assert.deepStrictEqual(brief(r.findings), ['a.dita:1 warning non-utf8-file']);
    assert.match(r.findings[0].message, /is not valid UTF-8/);
    assert.strictEqual(exitCodeFor(r.findings, 'error'), 0);
    assert.strictEqual(exitCodeFor(r.findings, 'warning'), 1);
  });

  it('is warned about when it does not parse, a UTF-16 topic', async () => {
    const utf16 = Buffer.from('\uFEFF<topic class="- topic/topic " id="a"><title class="- topic/title ">t</title></topic>', 'utf16le');
    const r = await run({ 'g.ditamap': mapOf('a.dita'), 'a.dita': utf16 });
    assert.deepStrictEqual(encoding(r.findings), ['a.dita:1 warning']);
  });

  it('is warned about when it is the map', async () => {
    const map = Buffer.concat([Buffer.from(`${HEAD}<!-- `), GBK, Buffer.from(` -->\n${mapOf('a.dita').slice(HEAD.length)}`)]);
    const r = await run({ 'g.ditamap': map, 'a.dita': topic('a', 'fine') });
    assert.deepStrictEqual(encoding(r.findings), ['g.ditamap:1 warning']);
  });

  it('is not warned about for U+FFFD written as UTF-8', async () => {
    const r = await run({ 'g.ditamap': mapOf('a.dita'), 'a.dita': topic('a', 'x \uFFFD y') });
    assert.deepStrictEqual(r.findings, []);
  });
});
