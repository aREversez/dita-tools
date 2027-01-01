import * as assert from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  analysisHostFromFileSystem,
  buildKeyMapFromMap,
  crawlMaps,
  resolveTopicXml,
  runCheckSet,
} from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { assertDitaMaps, completenessOptions, ENCODING_CATEGORY, notingReader } from '../src/index';

const topic = (id: string, body: string): string =>
  `<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n<topic id="${id}"><title>T</title><body>\n${body}\n</body></topic>\n`;
const map = (...hrefs: string[]): string =>
  `<!DOCTYPE map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd">\n<map>\n${hrefs.join('\n')}\n</map>\n`;

describe('the checks dita-check and dita-mcp share', () => {
  let dir: string;
  const write = (name: string, text: string | Buffer): string => {
    const path = join(dir, name);
    writeFileSync(path, text);
    return path;
  };
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-project-checks-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const findings = async (maps: string[], checks?: Parameters<typeof completenessOptions>[0]) => {
    const host = analysisHostFromFileSystem(nodePlatform);
    // The run dita-check and dita-mcp make: the build preset, and core's loop check given its callbacks.
    const result = await runCheckSet({ maps: maps.map((map) => ({ map })), config: { preset: 'build', checks } }, host, {
      conrefCycles: {
        buildKeyMap: (map, filter) => buildKeyMapFromMap(map, { filter }),
        resolveTopic: resolveTopicXml,
      },
    });
    return result.findings.map((i) => `${i.category}:${i.line}`);
  };

  it("adds to core's checks the element a conkeyref names and the file a longdescref names", async () => {
    write('lib.dita', topic('lib', '<p id="there">x</p>'));
    write('use.dita', topic('use', '<p conkeyref="lib/gone"/>\n<image href="a.png" longdescref="missing.txt"/>'));
    write('a.png', 'x');
    const root = write('m.ditamap', map('<keydef keys="lib" href="lib.dita"/>', '<topicref href="use.dita"/>'));
    const found = await findings([root]);
    assert.ok(found.includes('invalid-id-reference:3'), found.join(', '));
    assert.ok(found.includes('missing-resource:4'), found.join(', '));
    const off = await findings([root], { checkNonDita: false });
    assert.ok(!off.includes('missing-resource:4'), off.join(', '));
    assert.ok(!off.includes('invalid-id-reference:3'), off.join(', '));
  });

  it('keeps a duplicate topic id only where one publication has both topics', async () => {
    write('a.dita', topic('same', ''));
    write('b.dita', topic('same', ''));
    const one = write('one.ditamap', map('<topicref href="a.dita"/>'));
    const two = write('two.ditamap', map('<topicref href="b.dita"/>'));
    const both = write('both.ditamap', map('<topicref href="a.dita"/>', '<topicref href="b.dita"/>'));
    assert.ok(!(await findings([one, two])).some((f) => f.startsWith('duplicate-id')));
    assert.strictEqual((await findings([both])).filter((f) => f.startsWith('duplicate-id')).length, 2);
  });

  it('keeps a conrefend with a conkeyref start, and still reports a conrefend without a start', async () => {
    write('lib.dita', topic('lib', '<p id="a">a</p>\n<p id="b">b</p>'));
    write('use.dita', topic('use', '<p conkeyref="lib/a" conrefend="lib.dita#lib/b"/>\n<p conrefend="lib.dita#lib/b"/>'));
    const root = write('m.ditamap', map('<keydef keys="lib" href="lib.dita"/>', '<topicref href="use.dita"/>'));
    const found = await findings([root]);
    assert.deepStrictEqual(found.filter((f) => f.startsWith('invalid-conref-form')), ['invalid-conref-form:4']);
  });

  it('keeps a link to a key with an href, and still reports a link to a key with no target', async () => {
    write('use.dita', topic('use', '<p><xref keyref="ext" format="html">site</xref></p>\n<p><xref keyref="word">word</xref></p>'));
    const root = write(
      'm.ditamap',
      map(
        '<keydef keys="ext" href="https://example.com/" scope="external" format="html"/>',
        '<keydef keys="word"><topicmeta><keywords><keyword>Word</keyword></keywords></topicmeta></keydef>',
        '<topicref href="use.dita"/>',
      ),
    );
    const found = await findings([root]);
    assert.deepStrictEqual(found.filter((f) => f.startsWith('link-key-without-target')), ['link-key-without-target:4']);
  });

  it('reports a conref loop between two topics as conref-cycle, at both references', async () => {
    write('a.dita', topic('a', '<p id="pa" conref="b.dita#b/pb"/>'));
    write('b.dita', topic('b', '<p id="pb" conref="a.dita#a/pa"/>'));
    const root = write('m.ditamap', map('<topicref href="a.dita"/>', '<topicref href="b.dita"/>'));
    const found = await findings([root]);
    assert.deepStrictEqual(found.filter((f) => f.startsWith('conref-cycle')).sort(), ['conref-cycle:3', 'conref-cycle:3']);
  });

  it('reports a conref loop only for the publication whose key definition closes it', async () => {
    write('shared.dita', topic('shared', '<p id="p" conkeyref="k/x"/>'));
    write('loop.dita', topic('loop', '<p id="x" conref="shared.dita#shared/p"/>'));
    write('safe.dita', topic('safe', '<p id="x">safe</p>'));
    const looping = write('looping.ditamap', map('<keydef keys="k" href="loop.dita"/>', '<topicref href="shared.dita"/>'));
    const plain = write('plain.ditamap', map('<keydef keys="k" href="safe.dita"/>', '<topicref href="shared.dita"/>'));
    const cycles = async (maps: string[]) => (await findings(maps)).filter((f) => f.startsWith('conref-cycle')).sort();
    assert.deepStrictEqual(await cycles([looping]), ['conref-cycle:3', 'conref-cycle:3']);
    assert.deepStrictEqual(await cycles([plain]), []);
    assert.deepStrictEqual(await cycles([looping, plain]), ['conref-cycle:3', 'conref-cycle:3']);
    assert.deepStrictEqual(await cycles([plain, looping]), ['conref-cycle:3', 'conref-cycle:3']);
  });

  it('still reports a conref loop when checkNonDita is off', async () => {
    write('a.dita', topic('a', '<p id="pa" conref="b.dita#b/pb"/>'));
    write('b.dita', topic('b', '<p id="pb" conref="a.dita#a/pa"/>'));
    const root = write('m.ditamap', map('<topicref href="a.dita"/>', '<topicref href="b.dita"/>'));
    const found = await findings([root], { checkNonDita: false });
    assert.deepStrictEqual(found.filter((f) => f.startsWith('conref-cycle')).sort(), ['conref-cycle:3', 'conref-cycle:3']);
  });

  it('refuses a topic given as a map, with the spelling the caller used', async () => {
    const path = write('t.dita', topic('t', ''));
    const crawl = await crawlMaps([path], analysisHostFromFileSystem(nodePlatform), {});
    assert.throws(() => assertDitaMaps(crawl, [{ map: path, given: './t.dita' }]), /^Error: \.\/t\.dita: not a DITA map \(its root element is <topic>\)$/);
  });

  it('reports a file that is not UTF-8 as a warning on line 1', async () => {
    assert.strictEqual(ENCODING_CATEGORY, 'non-utf8-file');
    write('gbk.dita', Buffer.from('<topic id="g"><title>\xd6\xd0</title></topic>', 'latin1'));
    const root = write('m.ditamap', map('<topicref href="gbk.dita"/>'));
    const found = await findings([root]);
    assert.ok(found.includes('non-utf8-file:1'), found.join(', '));
  });

  it('notes what could not be read, and not what is simply absent', async () => {
    const unreadable = new Set<string>();
    const host = analysisHostFromFileSystem(nodePlatform);
    const reader = notingReader(host, { unreadable });
    await assert.rejects(async () => reader.readFile(join(dir, 'absent.dita')));
    assert.deepStrictEqual([...unreadable], []);
    // A folder is there and cannot be read as a file.
    await assert.rejects(async () => reader.readFile(dir));
    assert.deepStrictEqual([...unreadable], [dir]);
  });
});
