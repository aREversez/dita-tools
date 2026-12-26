import * as assert from 'node:assert';
import { resolve } from 'node:path';
import { resolveTopicXml } from '@dita-viewer/core';
import { extractBlocks, type TextBlock } from '../src/extract';

const FILE = '/project/topic.dita';

/** The blocks of a topic written without a doctype, so that only what the test writes is in play. */
function blocks(xml: string, options: { keys?: [string, string][]; defaultLang?: string | null; inlineCode?: 'keep' | 'omit' } = {}): TextBlock[] {
  const resolved = resolveTopicXml({ xml, docFile: FILE, keyMap: new Map(options.keys ?? []) });
  assert.ok(resolved.root, resolved.error);
  return extractBlocks(resolved.root, { defaultLang: options.defaultLang ?? null, ...(options.inlineCode === undefined ? {} : { inlineCode: options.inlineCode }) });
}
const texts = (list: TextBlock[]): string[] => list.map((b) => `${b.element}: ${b.text}`);

describe('the blocks of a topic', () => {
  it('is one record per paragraph, title and list item, in document order, with the line each starts on', () => {
    const list = blocks('<topic id="t"><title>Title</title>\n<body>\n<p>One</p>\n<ul><li>Two</li></ul></body></topic>');
    assert.deepStrictEqual(texts(list), ['title: Title', 'p: One', 'li: Two']);
    assert.deepStrictEqual(list.map((b) => b.line), [1, 3, 4]);
    // Core makes the path absolute for the system it runs on: on Windows '/project/topic.dita' becomes 'D:\project\topic.dita'.
    assert.ok(list.every((b) => b.file === resolve(FILE)));
  });

  it('leaves the shape and coordinates of an image map area out, and keeps the text of its link', () => {
    const areas = '<area><shape>rect</shape><coords>1,2,30,40</coords><xref href="#t">File menu</xref></area><area><shape>circle</shape><coords>5,6,7</coords><xref href="#t">Toolbar</xref></area>';
    const plain = blocks(`<topic id="t"><title>T</title><body><p><imagemap><image href="i.png"/>${areas}</imagemap></p></body></topic>`);
    assert.deepStrictEqual(texts(plain).slice(1), ['p: File menu Toolbar']);
    // The same by the written @class, whatever the elements are called.
    const special = blocks(
      '<topic id="t"><title>T</title><body><p><my-map class="+ topic/fig ut-d/imagemap my/my-map "><my-area class="+ topic/figgroup ut-d/area my/my-area "><my-shape class="+ topic/keyword ut-d/shape my/my-shape ">rect</my-shape><my-coords class="+ topic/ph ut-d/coords my/my-coords ">1,2</my-coords><xref href="#t">Label</xref></my-area></my-map></p></body></topic>',
    );
    assert.deepStrictEqual(texts(special).slice(1), ['p: Label']);
  });

  it('flattens inline markup into the sentence and makes each run of white space one space', () => {
    const list = blocks('<topic id="t"><title>T</title><body><p>Press <uicontrol>OK</uicontrol>,\n   then <b>close</b> the   <codeph>x</codeph> window.</p></body></topic>');
    assert.deepStrictEqual(texts(list).slice(1), ['p: Press OK, then close the x window.']);
  });

  it('joins the items of a menucascade with " > ", so the steps of a menu path stay apart', () => {
    const list = blocks('<topic id="t"><title>T</title><body><p>Path: <menucascade><uicontrol>File</uicontrol><uicontrol>Save As</uicontrol></menucascade>.</p></body></topic>');
    assert.deepStrictEqual(texts(list).slice(1), ['p: Path: File > Save As.']);

    const chinese = blocks('<topic id="t"><title>设置系统恢复出厂</title><body><p>路径：<menucascade><uicontrol>设置</uicontrol><uicontrol>系统</uicontrol><uicontrol>恢复出厂</uicontrol></menucascade>，按提示操作。</p></body></topic>');
    assert.deepStrictEqual(texts(chinese).slice(1), ['p: 路径：设置 > 系统 > 恢复出厂，按提示操作。']);
  });

  it('leaves nothing of a menucascade whose items hold no text, and no stray separator', () => {
    const list = blocks('<topic id="t"><title>T</title><body><p>Choose <menucascade><uicontrol>Run</uicontrol><uicontrol/></menucascade>.</p><p><menucascade><uicontrol/></menucascade>end</p></body></topic>');
    assert.deepStrictEqual(texts(list).slice(1), ['p: Choose Run.', 'p: end']);
  });

  it('keeps the text of a block apart from the blocks inside it, which are records of their own', () => {
    const list = blocks('<topic id="t"><title>T</title><body><ul><li>direct <p>nested</p> tail</li></ul></body></topic>');
    assert.deepStrictEqual(texts(list).slice(1), ['li: direct tail', 'p: nested']);
  });

  it('does not run the words of two blocks together', () => {
    const list = blocks('<topic id="t"><title>T</title><body><ul><li>a<p>b</p>c</li></ul></body></topic>');
    assert.strictEqual(list[1].text, 'a c');
  });

  it('reports a table cell, a definition and a note, and the alt text of an image', () => {
    const list = blocks(
      '<topic id="t"><title>T</title><body><table><tgroup cols="1"><tbody><row><entry>Cell</entry></row></tbody></tgroup></table>' +
        '<dl><dlentry><dt>Term</dt><dd>Meaning</dd></dlentry></dl><note>Careful</note><image href="a.png"><alt>A picture</alt></image></body></topic>',
    );
    assert.deepStrictEqual(texts(list).slice(1), ['entry: Cell', 'dt: Term', 'dd: Meaning', 'note: Careful', 'alt: A picture']);
  });

  it('reports the term and definition of a glossary entry as blocks of their own', () => {
    const list = blocks('<glossentry id="g"><glossterm>Widget</glossterm><glossdef>A small device.</glossdef></glossentry>');
    assert.deepStrictEqual(texts(list), ['glossterm: Widget', 'glossdef: A small device.']);
    const nested = blocks('<glossentry id="g"><glossterm>Widget</glossterm><glossdef><p>A small device.</p></glossdef></glossentry>');
    assert.deepStrictEqual(texts(nested), ['glossterm: Widget', 'p: A small device.']);
  });

  it('reports each parameter term and description apart, as a definition list', () => {
    const list = blocks(
      '<topic id="t"><title>T</title><body><parml><plentry><pt>alpha</pt><pd>The first parameter.</pd></plentry><plentry><pt>beta</pt><pd>The second.</pd></plentry></parml></body></topic>',
    );
    assert.deepStrictEqual(texts(list).slice(1), ['pt: alpha', 'pd: The first parameter.', 'pt: beta', 'pd: The second.']);
  });

  it('reports the parts of a hazard statement apart instead of running their words together', () => {
    const list = blocks(
      '<topic id="t"><title>T</title><body><hazardstatement type="warning"><messagepanel><typeofhazard>Hot surface</typeofhazard><consequence>Burns skin</consequence><howtoavoid>Wear gloves.</howtoavoid></messagepanel></hazardstatement></body></topic>',
    );
    assert.deepStrictEqual(texts(list).slice(1), ['typeofhazard: Hot surface', 'consequence: Burns skin', 'howtoavoid: Wear gloves.']);
  });

  it('leaves out code blocks, comments, index terms, the prolog and draft comments', () => {
    const list = blocks(
      '<topic id="t"><title>T <indexterm>hidden</indexterm></title><prolog><metadata><keywords><keyword>meta</keyword></keywords></metadata></prolog>' +
        '<body><codeblock>x = 1</codeblock><!-- comment --><draft-comment>note to self</draft-comment><p>Shown</p></body></topic>',
    );
    assert.deepStrictEqual(texts(list), ['title: T', 'p: Shown']);
  });

  it('gives no record to an empty block', () => {
    assert.deepStrictEqual(texts(blocks('<topic id="t"><title>T</title><body><p>  </p><p/></body></topic>')), ['title: T']);
  });

  it('takes the element id, when there is one', () => {
    const list = blocks('<topic id="t"><title>T</title><body><p id="warn">W</p><p id="">E</p></body></topic>');
    assert.strictEqual(list[1].id, 'warn');
    assert.ok(!('id' in list[2]));
  });

  it('reports a specialization by the base type it names in @class, under the tag it is written with', () => {
    const list = blocks('<topic id="t"><title>T</title><body><foo class="- topic/p my/foo ">Special</foo></body></topic>');
    assert.deepStrictEqual(texts(list).slice(1), ['foo: Special']);
  });

  it('reports the command of a step apart from its step, and the context of a task', () => {
    const list = blocks(
      '<task id="t"><title>T</title><taskbody><context>Before.</context><steps><step><cmd>Click <uicontrol>OK</uicontrol>.</cmd><info>More.</info></step></steps></taskbody></task>',
    );
    assert.deepStrictEqual(texts(list), ['title: T', 'context: Before.', 'cmd: Click OK.', 'info: More.']);
  });

  describe('code-like inline elements', () => {
    const xml =
      '<topic id="t"><title>T</title><body><p>Run <cmdname>convert</cmdname> on <filepath>a.dita</filepath> with <codeph>--x</codeph>, ' +
      '<varname>NAME</varname> and <apiname>parse</apiname> in <uicontrol>OK</uicontrol>, <option>html5-javascript</option> and <b>bold</b>.</p></body></topic>';

    it('stay in the sentence by default', () => {
      assert.deepStrictEqual(texts(blocks(xml)).slice(1), [
        'p: Run convert on a.dita with --x, NAME and parse in OK, html5-javascript and bold.',
      ]);
    });

    it('are left out on request, while uicontrol and other inline markup stay', () => {
      const list = blocks(xml, { inlineCode: 'omit' });
      assert.deepStrictEqual(texts(list).slice(1), ['p: Run \uFFFC on \uFFFC with \uFFFC, \uFFFC and \uFFFC in OK, \uFFFC and bold.']);
    });

    it('are left out by base type, so a specialization with @class is omitted too', () => {
      const special = blocks(
        '<topic id="t"><title>T</title><body><p>Use <my-code class="+ topic/codeph my/my-code ">foo</my-code><uicontrol>Go</uicontrol>.</p></body></topic>',
        { inlineCode: 'omit' },
      );
      assert.deepStrictEqual(texts(special).slice(1), ['p: Use \uFFFCGo.']);
    });
  });

  describe('a block that holds only omitted code', () => {
    it('is left out', () => {
      const list = blocks('<topic id="t"><title>T</title><body><p><codeph>x</codeph> <option>y</option></p></body></topic>', { inlineCode: 'omit' });
      assert.deepStrictEqual(texts(list).slice(1), []);
    });
  });

  describe('language', () => {
    it('is the xml:lang of the element or of the nearest ancestor that has one, else the default, else null', () => {
      const xml = '<topic id="t" xml:lang="en-US"><title>T</title><body><section xml:lang="de"><p>A</p><p xml:lang="fr">B</p></section><p>C</p></body></topic>';
      assert.deepStrictEqual(blocks(xml).map((b) => b.lang), ['en-US', 'de', 'fr', 'en-US']);
      const bare = '<topic id="t"><title>T</title></topic>';
      assert.strictEqual(blocks(bare)[0].lang, null);
      assert.strictEqual(blocks(bare, { defaultLang: 'zh-CN' })[0].lang, 'zh-CN');
    });

    it('treats an empty xml:lang as none', () => {
      const list = blocks('<topic id="t" xml:lang="en"><title>T</title><body><p xml:lang="">A</p></body></topic>');
      assert.strictEqual(list[1].lang, 'en');
    });
  });

  describe('keys', () => {
    it('puts the text a key supplies into the sentence and names the key', () => {
      const list = blocks('<topic id="t"><title>T</title><body><p>Open <ph keyref="product"/> now.</p></body></topic>', { keys: [['product', 'Acme']] });
      assert.strictEqual(list[1].text, 'Open Acme now.');
      assert.deepStrictEqual(list[1].keys, ['product']);
    });

    it('leaves the sentence as written when the key is not defined, and says nothing of keys', () => {
      const list = blocks('<topic id="t"><title>T</title><body><p>Open <ph keyref="gone"/> now.</p></body></topic>');
      assert.strictEqual(list[1].text, 'Open now.');
      assert.ok(!('keys' in list[1]));
    });
  });
});

describe('literal values written inline', () => {
  it('are omitted with the other code-like elements', () => {
    const list = blocks('<topic id="t"><title>T</title><body><p>Set <parmname>a</parmname>, type <userinput>b</userinput>, read <systemoutput>c</systemoutput>.</p></body></topic>', { inlineCode: 'omit' });
    assert.deepStrictEqual(texts(list).slice(1), ['p: Set \uFFFC, type \uFFFC, read \uFFFC.']);
  });
});
