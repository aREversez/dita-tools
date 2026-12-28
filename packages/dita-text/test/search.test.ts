import * as assert from 'node:assert';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildFeed } from '../src/feed';
import { buildBlocks, type SearchBlock } from '../src/search';
import { resolveScope } from '../src/scope';
import { FIXTURE } from './fixture';
import { MAP_HEAD, TOPIC_HEAD, map, project, scopeOf } from './helpers';

const blocksOf = async (files: Record<string, string>, ...maps: string[]): Promise<SearchBlock[]> => {
  const dir = project(files);
  const scope = resolveScope({ root: dir, maps: (maps.length === 0 ? ['guide.ditamap'] : maps).map((m) => join(dir, m)) }, undefined, dir);
  return (await buildBlocks(scope)).blocks;
};
const where = (list: SearchBlock[], text: string): SearchBlock[] => list.filter((b) => b.text === text);
const t = (body: string, id = 't'): string => `${TOPIC_HEAD}<topic id="${id}"><title>${id}</title><body>${body}</body></topic>\n`;

describe('the search blocks of a project', () => {
  describe('breadcrumbs', () => {
    const mapWith = (body: string): string => `${MAP_HEAD}<map><title>User Guide</title>\n${body}\n</map>\n`;
    const saving = (): string => `${TOPIC_HEAD}<topic id="saving"><title>Saving documents</title><body><p>Save the file.</p></body></topic>\n`;

    it('gives the path from the map title down to the topic, one for each place the map reaches it', async () => {
      const files = {
        'guide.ditamap': mapWith(
          [
            '<topichead navtitle="Managing Documents">',
            '  <topicref href="saving.dita"><topicmeta><navtitle>Saving Documents</navtitle></topicmeta></topicref>',
            '</topichead>',
            '<topicref href="saving.dita" navtitle="Saving (again)"/>',
          ].join('\n'),
        ),
        'saving.dita': saving(),
      };
      const list = await blocksOf(files);
      assert.deepStrictEqual(where(list, 'Save the file.').map((b) => b.breadcrumbs), [
        [
          ['User Guide', 'Managing Documents', 'Saving Documents'],
          ['User Guide', 'Saving (again)'],
        ],
      ]);
    });

    const nested = `${TOPIC_HEAD}<topic id="a"><title>Outer</title><body><p>In the outer one.</p></body><topic id="b"><title>Inner</title><body><section><title>Sec</title><p>In the inner one.</p></section></body></topic></topic>\n`;
    const crumbsOf = (list: SearchBlock[], text: string): string[][][] => where(list, text).map((b) => b.breadcrumbs);

    it('adds no path for what a resource-only mapref brings in', async () => {
      const list = await blocksOf(
        {
          'guide.ditamap': mapWith('<topicref href="saving.dita"/>\n<mapref href="lib.ditamap" processing-role="resource-only"/>'),
          'lib.ditamap': `${MAP_HEAD}<map><title>Reuse Library</title><topicref href="saving.dita"/></map>\n`,
          'saving.dita': saving(),
        },
        'guide.ditamap',
      );
      assert.deepStrictEqual(crumbsOf(list, 'Save the file.'), [[['User Guide', 'Saving documents']]]);
    });

    it('carries the path down to a nested topic and counts the outer topics of its section', async () => {
      const list = await blocksOf({ 'guide.ditamap': mapWith('<topicref href="a.dita"/>'), 'a.dita': nested });
      const [inner] = where(list, 'In the inner one.');
      assert.deepStrictEqual(inner.breadcrumbs, [['User Guide', 'Outer', 'Inner']]);
      assert.deepStrictEqual(inner.section, ['Outer', 'Sec']);
      assert.strictEqual(inner.outerTopics, 1);
      assert.deepStrictEqual(crumbsOf(list, 'In the outer one.'), [[['User Guide', 'Outer']]]);
    });

    it('labels a reference to a nested topic with that topic, and reaches no other with it', async () => {
      const list = await blocksOf({ 'guide.ditamap': mapWith('<topicref href="a.dita#b"/>'), 'a.dita': nested });
      assert.deepStrictEqual(crumbsOf(list, 'In the inner one.'), [[['User Guide', 'Inner']]]);
      assert.deepStrictEqual(crumbsOf(list, 'In the outer one.'), [[]]);
    });

    it('resolves a keyref in the key scope of the reference, on a group or across a mapref', async () => {
      const b = `${TOPIC_HEAD}<topic id="b"><title>Beta</title><body><p>Beta text.</p></body></topic>\n`;
      const list = await blocksOf(
        {
          'guide.ditamap': mapWith(
            [
              '<topicgroup keyscope="s1"><keydef keys="k" href="saving.dita"/><topicref keyref="k"/></topicgroup>',
              '<mapref href="sub.ditamap" keyscope="s2"/>',
              '<topicref keyref="s2.k" navtitle="From outside"/>',
            ].join('\n'),
          ),
          'sub.ditamap': `${MAP_HEAD}<map><title>Sub</title><keydef keys="k" href="b.dita"/><topicref keyref="k"/></map>\n`,
          'saving.dita': saving(),
          'b.dita': b,
        },
        'guide.ditamap',
      );
      assert.deepStrictEqual(crumbsOf(list, 'Save the file.'), [[['User Guide', 'Saving documents']]]);
      assert.deepStrictEqual(crumbsOf(list, 'Beta text.'), [[['User Guide', 'Sub', 'Beta'], ['User Guide', 'From outside']]]);
    });

    it('reads no topic that only a resource-only submap references, and keeps one it resets to normal', async () => {
      const topicOf = (id: string, text: string): string => `${TOPIC_HEAD}<topic id="${id}"><title>${id}</title><body><p>${text}</p></body></topic>\n`;
      const list = await blocksOf({
        'guide.ditamap': mapWith('<mapref href="lib.ditamap" processing-role="resource-only"/>'),
        'lib.ditamap': `${MAP_HEAD}<map><topicref href="hidden.dita"/><topicref href="shown.dita" processing-role="normal"/></map>\n`,
        'hidden.dita': topicOf('hidden', 'Hidden text.'),
        'shown.dita': topicOf('shown', 'Shown text.'),
      });
      assert.deepStrictEqual(where(list, 'Hidden text.'), []);
      assert.strictEqual(where(list, 'Shown text.').length, 1);
    });

    it('uses the topic title when the map reference has none, and follows mapref into the referenced map', async () => {
      const files = {
        'guide.ditamap': mapWith('<topicref href="saving.dita"/>\n<mapref href="sub.ditamap"/>'),
        'sub.ditamap': `${MAP_HEAD}<map><title>Sub Guide</title><topichead navtitle="Managing"><topicref href="saving.dita"/></topichead></map>\n`,
        'saving.dita': saving(),
      };
      const list = await blocksOf(files, 'guide.ditamap');
      assert.deepStrictEqual(where(list, 'Save the file.').map((b) => b.breadcrumbs), [
        [
          ['User Guide', 'Saving documents'],
          ['User Guide', 'Sub Guide', 'Managing', 'Saving documents'],
        ],
      ]);
    });

    it('resolves a keyref navigation target, leaves out resource-only branches and follows the DITAVAL', async () => {
      const files = {
        'guide.ditamap': mapWith(
          [
            '<keydef keys="save-topic" href="saving.dita"/>',
            '<topicref keyref="save-topic" navtitle="By key"/>',
            '<topicref href="saving.dita" processing-role="resource-only" navtitle="Hidden"/>',
            '<topicref href="saving.dita" navtitle="Admin only" audience="admin"/>',
          ].join('\n'),
        ),
        'saving.dita': saving(),
        'user.ditaval': '<val><prop att="audience" val="admin" action="exclude"/></val>',
      };
      const plain = await blocksOf(files);
      assert.deepStrictEqual(where(plain, 'Save the file.').map((b) => b.breadcrumbs), [
        [
          ['User Guide', 'By key'],
          ['User Guide', 'Admin only'],
        ],
      ]);
      const dir = project(files);
      const scope = resolveScope({ root: dir, maps: [join(dir, 'guide.ditamap')], ditaval: join(dir, 'user.ditaval') }, undefined, dir);
      const filtered = (await buildBlocks(scope)).blocks;
      assert.deepStrictEqual(where(filtered, 'Save the file.').map((b) => b.breadcrumbs), [[['User Guide', 'By key']]]);
    });

    it('reads a bookmap title through the DITAVAL, keeping only the product branch the filter keeps', async () => {
      const bookmap =
        '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE bookmap PUBLIC "-//OASIS//DTD DITA BookMap//EN" "bookmap.dtd">\n' +
        [
          '<bookmap>',
          '<booktitle>',
          '  <mainbooktitle><ph keyref="product" product="a"/><ph product="b">Beta Product</ph> <ph keyref="version"/></mainbooktitle>',
          '  <booktitlealt>User Guide</booktitlealt>',
          '</booktitle>',
          '<keydef keys="product" product="a"><topicmeta><keywords><keyword>Alpha Key</keyword></keywords></topicmeta></keydef>',
          '<keydef keys="product" product="b"><topicmeta><keywords><keyword>Beta Key</keyword></keywords></topicmeta></keydef>',
          '<keydef keys="version"><topicmeta><keywords><keyword>9.0</keyword></keywords></topicmeta></keydef>',
          '<topicref href="saving.dita"/>',
          '</bookmap>',
        ].join('\n');
      const dir = project({
        'guide.bookmap': bookmap,
        'saving.dita': saving(),
        'editor.ditaval': '<val><prop att="product" val="a" action="exclude"/></val>',
      });
      const scope = resolveScope({ root: dir, maps: [join(dir, 'guide.bookmap')], ditaval: join(dir, 'editor.ditaval') }, undefined, dir);
      const filtered = (await buildBlocks(scope)).blocks;
      assert.deepStrictEqual(where(filtered, 'Save the file.').map((b) => b.breadcrumbs), [[['Beta Product 9.0', 'Saving documents']]]);
    });
  });

  describe('reused text', () => {
    it('is reported where it appears, and says where it is written; the feed reports it where it is written only', async () => {
      const list = await blocksOf(FIXTURE);
      const warn = where(list, 'Do not remove the mesh.');
      assert.deepStrictEqual(
        warn.map((b) => [b.file, b.line, b.reuse]),
        [
          ['topics/intro.dita', 8, { file: 'topics/shared.dita', line: 6 }],
          ['topics/shared.dita', 6, undefined],
        ],
      );
      const feed = await buildFeed(scopeOf(project(FIXTURE)));
      assert.deepStrictEqual(feed.records.filter((r) => r.text === 'Do not remove the mesh.').map((r) => r.file), ['topics/shared.dita']);
    });

    it('is a block of its own for each item of a reused list, at the line of the element that reuses the list', async () => {
      const items = (await blocksOf(FIXTURE)).filter((b) => b.file === 'topics/intro.dita' && b.element === 'li');
      assert.deepStrictEqual(items.map((b) => [b.text, b.line, b.reuse?.line, b.group]), [
        ['Check the mesh.', 9, 7, { kind: 'list', line: 9, item: 1 }],
        ['Run solve.', 9, 7, { kind: 'list', line: 9, item: 2 }],
      ]);
    });

    it('is reported once in each topic that reuses it', async () => {
      const files = {
        'guide.ditamap': map('a.dita', 'b.dita', 'shared.dita'),
        'shared.dita': t('<p id="w">Same words.</p>', 'shared'),
        'a.dita': t('<p conref="shared.dita#shared/w"/>', 'a'),
        'b.dita': t('<p>x</p>\n<p conref="shared.dita#shared/w"/>', 'b'),
      };
      const list = where(await blocksOf(files), 'Same words.');
      assert.deepStrictEqual(list.map((b) => [b.file, b.line, b.reuse === undefined ? null : b.reuse.file]), [['a.dita', 3, 'shared.dita'], ['b.dita', 4, 'shared.dita'], ['shared.dita', 3, null]]);
    });

    it('keeps the text a block writes itself apart from the text it brings in, and names the topic it appears in', async () => {
      const files = {
        'guide.ditamap': map('a.dita', 'shared.dita'),
        'shared.dita': t('<p id="w">Brought in.</p>', 'shared'),
        'a.dita': t('<p>Own <ph conref="shared.dita#shared/w"/> text.</p>', 'a'),
      };
      const mixed = (await blocksOf(files)).filter((b) => b.file === 'a.dita' && b.element === 'p');
      assert.deepStrictEqual(mixed.map((b) => [b.text, b.topic.id]), [['Own text.', 'a'], ['Brought in.', 'a']]);
    });
  });

  describe('files that are only reused from', () => {
    const files = {
      'guide.ditamap': `${MAP_HEAD}<map><title>Guide</title>
  <keydef keys="lib" href="bykey.dita"/>
  <keydef keys="k" href="keyed.dita"/>
  <topicref href="a.dita"/>
  <topicref keyref="k"/>
  <topicref href="ro.dita" processing-role="resource-only"/>
</map>
`,
      'a.dita': t('<note conkeyref="lib/n1"/><p conref="plain.dita#plain/n1"/><p><xref href="linked.dita"/></p>', 'a'),
      'bykey.dita': t('<note id="n1">From a key.</note>', 'bykey'),
      'plain.dita': t('<p id="n1">From a file.</p><p>Nobody reuses this.</p>', 'plain'),
      'ro.dita': t('<p>Resource only.</p>', 'ro'),
      'keyed.dita': t('<p>Published by key.</p>', 'keyed'),
      'linked.dita': t('<p>Published by a link.</p>', 'linked'),
    };

    it('have no blocks of their own, so reused text is met once for each topic that reuses it', async () => {
      const list = await blocksOf(files);
      assert.deepStrictEqual([...new Set(list.map((b) => b.file))], ['a.dita', 'keyed.dita', 'linked.dita']);
      assert.deepStrictEqual(where(list, 'From a key.').map((b) => [b.file, b.reuse?.file]), [['a.dita', 'bykey.dita']]);
      assert.deepStrictEqual(where(list, 'From a file.').map((b) => [b.file, b.reuse?.file]), [['a.dita', 'plain.dita']]);
    });

    it('are still in the feed, which says each text where it is written', async () => {
      const feed = await buildFeed(scopeOf(project(files)));
      for (const text of ['From a key.', 'From a file.', 'Nobody reuses this.', 'Resource only.']) {
        assert.strictEqual(feed.records.filter((r) => r.text === text).length, 1, text);
      }
    });
  });

  describe('text a key supplies', () => {
    const files = {
      'guide.ditamap': `${MAP_HEAD}<map><title>Guide</title>
  <mapref href="keys.ditamap"/>
  <topicref href="a.dita"/>
  <topicref href="shared.dita"/>
</map>
`,
      'keys.ditamap': `${MAP_HEAD}<map>
  <keydef keys="prod" product="x"><topicmeta><keywords><keyword>XProduct</keyword></keywords></topicmeta></keydef>
  <keydef keys="prod" product="y"><topicmeta><keywords><keyword>YProduct</keyword></keywords></topicmeta></keydef>
</map>
`,
      'shared.dita': t('<p id="w">Reused <ph keyref="prod"/>.</p>', 'shared'),
      'a.dita': t('<p>Run <ph keyref="prod"/>.</p>\n<p conref="shared.dita#shared/w"/>', 'a'),
      'y.ditaval': '<val><prop att="product" val="x" action="exclude"/></val>',
    };
    const reuses = (list: SearchBlock[]): unknown[] => list.filter((b) => b.file === 'a.dita' && b.element === 'p').map((b) => [b.text, b.reuse]);

    it('says where the key is defined; a conref around it says where the text is instead', async () => {
      assert.deepStrictEqual(reuses(await blocksOf(files)), [
        ['Run XProduct.', { file: 'keys.ditamap', line: 4 }],
        ['Reused XProduct.', { file: 'shared.dita', line: 3 }],
      ]);
    });

    it('names the definition whose text is shown, under a DITAVAL too', async () => {
      const dir = project(files);
      const scope = resolveScope({ root: dir, maps: [join(dir, 'guide.ditamap')], ditaval: join(dir, 'y.ditaval') }, undefined, dir);
      const run = (await buildBlocks(scope)).blocks.find((b) => b.text.startsWith('Run '));
      // The line is that of the definition that holds the words in the hit, whichever the filter keeps.
      assert.strictEqual(run?.reuse?.line, run?.text.includes('XProduct') ? 4 : 5);
    });

    it('says where each key is in the text, in a menu path and in code too', async () => {
      const keydef = (name: string, word: string): string => `<keydef keys="${name}"><topicmeta><keywords><keyword>${word}</keyword></keywords></topicmeta></keydef>`;
      const blocks = await blocksOf({
        'guide.ditamap': `${MAP_HEAD}<map><title>G</title>\n${keydef('path', 'C:/Acme Solver')}\n${keydef('ver', 'V2026R1')}\n<topicref href="a.dita"/></map>\n`,
        'a.dita': t(
          '<p>  Open\n   <ph keyref="path"/> of <ph keyref="ver"/>.</p>\n' +
            '<p><menucascade><uicontrol> <ph keyref="ver"/> </uicontrol><uicontrol>About</uicontrol></menucascade></p>\n' +
            '<codeblock>\n\nrun  \n  <ph keyref="ver"/> now</codeblock>',
          'a',
        ),
      });
      const found = blocks.filter((b) => b.keyed !== undefined).map((b) => [b.text, b.keyed?.map((k) => [k.key, b.text.slice(k.start, k.end), k.line])]);
      assert.deepStrictEqual(found, [
        ['Open C:/Acme Solver of V2026R1.', [['path', 'C:/Acme Solver', 4], ['ver', 'V2026R1', 5]]],
        ['V2026R1 > About', [['ver', 'V2026R1', 5]]],
        ['run\n  V2026R1 now', [['ver', 'V2026R1', 5]]],
      ]);
    });

    it('adds nothing to the feed', async () => {
      const feed = await buildFeed(scopeOf(project(files)));
      assert.ok(feed.records.every((r) => !('reuse' in r)));
    });
  });

  describe('code', () => {
    it('is a block of kind code with its line breaks and indentation, without the space at the end of a line; the feed leaves it out', async () => {
      const list = await blocksOf(FIXTURE);
      const code = list.filter((b) => b.kind === 'code');
      assert.deepStrictEqual(code.map((b) => [b.file, b.element, b.text]), [['topics/intro.dita', 'codeblock', 'solve --mesh a.msh\n  --out result.dat']]);
      assert.ok(list.filter((b) => b.kind === 'prose').every((b) => !b.text.includes('\n')));
      const feed = await buildFeed(scopeOf(project(FIXTURE)));
      assert.ok(!feed.records.some((r) => r.element === 'codeblock'));
    });

    it('keeps the elements inside a code block as part of its text, and gives no block to an empty one', async () => {
      const files = { 'guide.ditamap': map('a.dita'), 'a.dita': t('<codeblock>run <varname>file</varname>\n  now</codeblock><pre>  </pre><screen>ok</screen>', 'a') };
      assert.deepStrictEqual((await blocksOf(files)).filter((b) => b.kind === 'code').map((b) => [b.element, b.text]), [['codeblock', 'run file\n  now'], ['screen', 'ok']]);
    });
  });

  describe('where a block is', () => {
    it('names the topic, and for a nested topic the outer topic is in the section path', async () => {
      const list = await blocksOf(FIXTURE);
      const sync = list.filter((b) => b.file === 'topics/saving.dita' && b.topic.id === 'sync');
      assert.ok(sync.length > 0);
      assert.ok(sync.every((b) => b.section[0] === 'Saving documents' && b.topic.title === 'Synchronizing'));
      const top = list.find((b) => b.file === 'topics/saving.dita' && b.element === 'cmd');
      assert.deepStrictEqual([top?.topic, top?.section], [{ id: 'saving', title: 'Saving documents' }, []]);
    });

    it('lists the titles of the sections around a block, outermost first, and nothing at the top of a body', async () => {
      const files = {
        'guide.ditamap': map('a.dita'),
        'a.dita': t('<p>top</p><section><title>One</title><p>in one</p><example><title>Two</title><p>in two</p></example></section>', 'a'),
      };
      const list = await blocksOf(files);
      assert.deepStrictEqual(['top', 'in one', 'in two'].map((x) => where(list, x)[0].section), [[], ['One'], ['One', 'Two']]);
    });

    it('says which table a cell is in, and which list an item is in, by the line they start on', async () => {
      const list = await blocksOf(FIXTURE);
      const cells = list.filter((b) => b.element === 'entry');
      assert.deepStrictEqual(cells.map((b) => [b.text, b.group]), [['Memory', { kind: 'table', line: 14, item: 3 }], ['8 GB', { kind: 'table', line: 14, item: 3 }]]);
      assert.deepStrictEqual(list.find((b) => b.element === 'cmd')?.group, { kind: 'steps', line: 7, item: 1 });
      assert.strictEqual(where(list, 'Windows 11 or later.')[0].group, undefined);
    });

    it('names the nearest group when one is in another', async () => {
      const files = { 'guide.ditamap': map('a.dita'), 'a.dita': t('<ul><li><table><tgroup cols="1"><tbody><row><entry>Cell</entry></row></tbody></tgroup></table></li></ul>', 'a') };
      assert.strictEqual(where(await blocksOf(files), 'Cell')[0].group?.kind, 'table');
    });
  });

  describe('maps and the DITAVAL', () => {
    it('reads a topic once for each map that publishes it, in that map\'s keys, and does not fold the blocks', async () => {
      const list = (await blocksOf(FIXTURE, 'guide.ditamap', 'other.ditamap')).filter((b) => b.file === 'topics/intro.dita' && b.text === 'Install and run the solver.');
      assert.deepStrictEqual(list.map((b) => b.map).sort(), ['guide.ditamap', 'other.ditamap']);
      const titles = (await blocksOf(FIXTURE, 'guide.ditamap', 'other.ditamap')).filter((b) => b.file === 'topics/intro.dita' && b.element === 'title' && b.line === 4);
      assert.deepStrictEqual(titles.map((b) => [b.map, b.text]).sort(), [['guide.ditamap', 'About Acme Solver'], ['other.ditamap', 'About Bolt Solver']]);
    });

    it('leaves out what the DITAVAL of a map excludes, and does not give it to the other map', async () => {
      const dir = project(FIXTURE);
      const config = {
        file: join(dir, 'dita-check.json'),
        root: dir,
        maps: [{ map: join(dir, 'guide.ditamap'), ditaval: join(dir, 'admin.ditaval') }, { map: join(dir, 'other.ditamap') }],
      };
      const { blocks } = await buildBlocks(resolveScope({}, config, dir));
      const admins = blocks.filter((b) => b.text === 'Admins only.').map((b) => b.map);
      assert.deepStrictEqual(admins, ['other.ditamap']);
      assert.ok(!blocks.some((b) => b.text === 'Admin topic.' && b.map === 'guide.ditamap'));
    });
  });

  it('gives a glossary entry its term as the topic title, and keeps the term and definition as blocks', async () => {
    const glossary = '<?xml version="1.0" encoding="UTF-8"?>\n<glossentry id="g"><glossterm>Widget</glossterm><glossdef>A small device.</glossdef></glossentry>\n';
    const list = await blocksOf({ 'guide.ditamap': map('g.dita'), 'g.dita': glossary });
    assert.deepStrictEqual(
      list.map((b) => [b.element, b.text, b.topic, b.breadcrumbs]),
      [
        ['glossterm', 'Widget', { id: 'g', title: 'Widget' }, [['Guide', 'Widget']]],
        ['glossdef', 'A small device.', { id: 'g', title: 'Widget' }, [['Guide', 'Widget']]],
      ],
    );
  });

  it('keeps the language, the keys and the order of the paths of the feed', async () => {
    const list = await blocksOf(FIXTURE);
    assert.deepStrictEqual(list.find((b) => b.text.startsWith('自动'))?.lang, 'zh-CN');
    assert.deepStrictEqual(list.find((b) => b.element === 'title' && b.file === 'topics/intro.dita')?.keys, ['product']);
    const files = list.map((b) => b.file);
    assert.deepStrictEqual(files, [...files].sort());
  });

  it('gives each block the fields in a fixed order, and leaves out what it does not have', async () => {
    const [first] = await blocksOf({ 'guide.ditamap': `${MAP_HEAD}<map><title>G</title><topicref href="a.dita"/></map>\n`, 'a.dita': t('<p>x</p>', 'a') });
    assert.deepStrictEqual(Object.keys(first), ['file', 'line', 'element', 'lang', 'kind', 'text', 'topic', 'section', 'outerTopics', 'breadcrumbs', 'map']);
  });
});

describe('the search blocks of a topic that is not UTF-8', () => {
  it('are left out and reported as not read, the same as the feed: no block holds a replacement character', async () => {
    const dir = project({ 'guide.ditamap': map('legacy.dita', 'a.dita'), 'a.dita': t('<p>Hello</p>', 'a') });
    writeFileSync(join(dir, 'legacy.dita'), Buffer.concat([Buffer.from('<topic id="l"><title>'), Buffer.from([0xb2, 0xe2, 0xca, 0xd4]), Buffer.from('</title></topic>\n')]));
    const scope = resolveScope({ root: dir, maps: [join(dir, 'guide.ditamap')] }, undefined, dir);
    const built = await buildBlocks(scope);
    assert.strictEqual(built.skipped.length, 1);
    assert.match(built.skipped[0], /^legacy\.dita: is not valid UTF-8/);
    assert.ok(built.blocks.every((b) => !b.text.includes('\uFFFD')));
    assert.ok(built.blocks.every((b) => b.file === 'a.dita'));
  });
});
