import * as assert from 'node:assert';
import { pairBlocks, pairCorpus, pairFiles, type PairBlock, type PairOptions } from '../src/pair';

let counter = 0;
/** A block as the feed has it. `line` counts up by itself unless it is given, so that blocks do not collide. */
const b = (file: string, element: string, text: string, extra: Partial<PairBlock> = {}): PairBlock => ({ file, line: ++counter, element, text, ...extra });
const texts = (result: { pairs: { src: PairBlock; tgt: PairBlock; by: string }[] }): string[] => result.pairs.map((p) => `${p.by}: ${p.src.text} | ${p.tgt.text}`);
const left = (result: { unmatched: { side: string; block: PairBlock; code: string }[] }): string[] => result.unmatched.map((u) => `${u.side} ${u.code}: ${u.block.text}`);

describe('pairing files', () => {
  it('pairs the files that have the same path on both sides, and lists the rest by side, in the order of the paths', () => {
    assert.deepStrictEqual(pairFiles(['b.dita', 'a.dita', 'only-en.dita', 'a.dita'], ['a.dita', 'b.dita', 'only-zh.dita']), {
      both: ['a.dita', 'b.dita'],
      srcOnly: ['only-en.dita'],
      tgtOnly: ['only-zh.dita'],
    });
  });

  it('compares paths exactly: A.dita and a.dita are two files', () => {
    assert.deepStrictEqual(pairFiles(['A.dita'], ['a.dita']), { both: [], srcOnly: ['A.dita'], tgtOnly: ['a.dita'] });
  });
});

describe('pairing the blocks of a project', () => {
  it('never pairs across files, even when the text is the same on both sides', () => {
    const result = pairCorpus([b('a.dita', 'p', 'one')], [b('b.dita', 'p', 'un')]);
    assert.deepStrictEqual(result.pairs, []);
    assert.deepStrictEqual(left(result), ['src file-only: one', 'tgt file-only: un']);
  });

  it('lists every block of a file that is on one side only', () => {
    const result = pairCorpus([b('a.dita', 'title', 'T'), b('a.dita', 'p', 'P')], []);
    assert.deepStrictEqual(left(result), ['src file-only: T', 'src file-only: P']);
  });

  it('gives the same result whatever the order the files come in, and does not change its input', () => {
    const src = [b('b.dita', 'p', 'b1'), b('a.dita', 'p', 'a1')];
    const tgt = [b('a.dita', 'p', 'a2'), b('b.dita', 'p', 'b2')];
    const before = JSON.stringify([src, tgt]);
    const one = pairCorpus(src, tgt);
    const two = pairCorpus([...src].reverse(), [...tgt].reverse());
    assert.deepStrictEqual(texts(one), ['position: a1 | a2', 'position: b1 | b2']);
    assert.deepStrictEqual(texts(two), texts(one));
    assert.strictEqual(JSON.stringify([src, tgt]), before);
  });

  it('keeps the blocks of a file in the order they are written in', () => {
    const result = pairCorpus([b('a.dita', 'title', 'T1'), b('a.dita', 'p', 'P1')], [b('a.dita', 'title', 'T2'), b('a.dita', 'p', 'P2')]);
    assert.deepStrictEqual(texts(result), ['position: T1 | T2', 'position: P1 | P2']);
  });
});

describe('pairing the blocks of one file', () => {
  const f = 'a.dita';

  it('pairs blocks that have the same id and element, whatever stands around them', () => {
    const result = pairBlocks([b(f, 'p', 'extra'), b(f, 'p', 'A1', { id: 'a' })], [b(f, 'p', 'A2', { id: 'a' })]);
    assert.deepStrictEqual(texts(result), ['id: A1 | A2']);
    assert.deepStrictEqual(left(result), ['src run-differs: extra']);
  });

  it('does not take ids of different elements for an anchor', () => {
    const result = pairBlocks([b(f, 'p', 'A1', { id: 'a' })], [b(f, 'li', 'A2', { id: 'a' })]);
    assert.deepStrictEqual(result.pairs, []);
    assert.strictEqual(result.unmatched.length, 2);
  });

  it('does not take an id that is used twice on a side for an anchor', () => {
    const result = pairBlocks([b(f, 'p', 'A1', { id: 'a' }), b(f, 'p', 'A1b', { id: 'a' })], [b(f, 'p', 'A2', { id: 'a' })]);
    assert.deepStrictEqual(result.pairs, []);
    assert.strictEqual(result.unmatched.length, 3);
    assert.match(result.unmatched[0].detail, /id repeated: a/);
  });

  it('contains one extra block between two anchors: the blocks after the anchor are still paired, the run is listed', () => {
    const src = [b(f, 'p', 'A1', { id: 'a' }), b(f, 'p', 'x1'), b(f, 'p', 'x2'), b(f, 'p', 'B1', { id: 'b' }), b(f, 'p', 'y1'), b(f, 'p', 'y2')];
    const tgt = [b(f, 'p', 'A2', { id: 'a' }), b(f, 'p', 'x3'), b(f, 'p', 'B2', { id: 'b' }), b(f, 'p', 'y3'), b(f, 'p', 'y4')];
    const result = pairBlocks(src, tgt);
    assert.deepStrictEqual(texts(result), ['id: A1 | A2', 'id: B1 | B2', 'position: y1 | y3', 'position: y2 | y4']);
    assert.deepStrictEqual(left(result), ['src run-differs: x1', 'src run-differs: x2', 'tgt run-differs: x3']);
    assert.match(result.unmatched[0].detail, /2 blocks on the source side, 1 on the target side, between anchors "a" and "b"/);
  });

  it('pairs nothing when there is no anchor and the sides have different numbers of blocks: nothing shifts by one', () => {
    const src = [b(f, 'p', 's1'), b(f, 'p', 's2'), b(f, 'p', 's3')];
    const tgt = [b(f, 'p', 't1'), b(f, 'p', 't2'), b(f, 'p', 't3'), b(f, 'p', 't4')];
    const result = pairBlocks(src, tgt);
    assert.deepStrictEqual(result.pairs, []);
    assert.deepStrictEqual(left(result), ['src run-differs: s1', 'src run-differs: s2', 'src run-differs: s3', 'tgt run-differs: t1', 'tgt run-differs: t2', 'tgt run-differs: t3', 'tgt run-differs: t4']);
    assert.match(result.unmatched[0].detail, /3 blocks on the source side, 4 on the target side, no anchors in the file/);
  });

  it('pairs nothing when the counts are equal but the elements are not, and says where they differ', () => {
    const result = pairBlocks([b(f, 'title', 'T1'), b(f, 'p', 'P1')], [b(f, 'title', 'T2'), b(f, 'li', 'L2')]);
    assert.deepStrictEqual(result.pairs, []);
    assert.match(result.unmatched[0].detail, /block 2 is p on the source side and li on the target side/);
  });

  it('pairs a run by position when both sides have the same elements in the same order', () => {
    const result = pairBlocks([b(f, 'title', 'T1'), b(f, 'p', 'P1'), b(f, 'li', 'L1')], [b(f, 'title', 'T2'), b(f, 'p', 'P2'), b(f, 'li', 'L2')]);
    assert.deepStrictEqual(texts(result), ['position: T1 | T2', 'position: P1 | P2', 'position: L1 | L2']);
    assert.deepStrictEqual(result.unmatched, []);
  });

  it('does not pair by position blocks whose ids differ, or where only one side has an id, as when one side was filtered', () => {
    const two = pairBlocks([b(f, 'p', 'A1', { id: 'a' })], [b(f, 'p', 'A2', { id: 'b' })]);
    assert.deepStrictEqual(two.pairs, []);
    assert.deepStrictEqual(left(two), ['src run-differs: A1', 'tgt run-differs: A2']);
    assert.match(two.unmatched[0].detail, /block 1 has id "a" on the source side and id "b" on the target side, no anchors in the file/);
    const one = pairBlocks([b(f, 'p', 'A1')], [b(f, 'p', 'A2', { id: 'b' })]);
    assert.deepStrictEqual(one.pairs, []);
    assert.deepStrictEqual(left(one), ['src run-differs: A1', 'tgt run-differs: A2']);
    assert.match(one.unmatched[0].detail, /block 1 has no id on the source side and id "b" on the target side/);
  });

  it('pairs blocks by id even when they are in another order, and still pairs the runs around the ones that are in order', () => {
    const src = [b(f, 'p', 'A1', { id: 'a' }), b(f, 'p', 'B1', { id: 'b' }), b(f, 'p', 'C1', { id: 'c' }), b(f, 'p', 'z1')];
    const tgt = [b(f, 'p', 'B2', { id: 'b' }), b(f, 'p', 'A2', { id: 'a' }), b(f, 'p', 'C2', { id: 'c' }), b(f, 'p', 'z2')];
    const result = pairBlocks(src, tgt);
    assert.deepStrictEqual(texts(result), ['id: A1 | A2', 'id: B1 | B2', 'id: C1 | C2', 'position: z1 | z2']);
  });

  it('lists a block once, and pairs it once, when an anchor is on the other side of another anchor', () => {
    // a and b are swapped: only one of them can be the edge of a run. With both as edges, p2 would be in two runs.
    const result = pairBlocks([b(f, 'p', 'A1', { id: 'a' }), b(f, 'p', 'p1'), b(f, 'p', 'B1', { id: 'b' })], [b(f, 'p', 'B2', { id: 'b' }), b(f, 'p', 'p2'), b(f, 'p', 'A2', { id: 'a' })]);
    assert.deepStrictEqual(texts(result), ['id: A1 | A2', 'id: B1 | B2']);
    assert.deepStrictEqual(left(result), ['src run-differs: p1', 'tgt run-differs: p2']);
  });

  it('refuses a file in which a text was read twice, in two key spaces, since the copies cannot be told apart', () => {
    const result = pairBlocks(
      [b(f, 'p', 'Acme is here', { line: 4, keys: ['product'] }), b(f, 'p', 'Zed is here', { line: 4, keys: ['product'], copy: true })],
      [b(f, 'p', 'Acme 在这里', { line: 4, keys: ['product'] })],
    );
    assert.deepStrictEqual(result.pairs, []);
    assert.deepStrictEqual(left(result), ['src ambiguous-file: Acme is here', 'src ambiguous-file: Zed is here', 'tgt ambiguous-file: Acme 在这里']);
    assert.match(result.unmatched[0].detail, /p at line 4 is there twice on the source side and its text comes from a key/);
  });

  it('does not take blocks that share a line for copies: the cells of a row are paired in order', () => {
    const row = (...cells: string[]): PairBlock[] => cells.map((text) => b(f, 'entry', text, { line: 9 }));
    const result = pairBlocks(row('Name', 'Meaning'), row('名称', '含义'));
    assert.deepStrictEqual(texts(result), ['position: Name | 名称', 'position: Meaning | 含义']);
  });

  it('does not take two blocks with different ids on one line for copies, even when keys are in them', () => {
    const result = pairBlocks([b(f, 'p', 'A1', { line: 2, id: 'a', keys: ['k'] }), b(f, 'p', 'B1', { line: 2, id: 'b', keys: ['k'] })], [b(f, 'p', 'A2', { line: 2, id: 'a' }), b(f, 'p', 'B2', { line: 2, id: 'b' })]);
    assert.deepStrictEqual(texts(result), ['id: A1 | A2', 'id: B1 | B2']);
  });

  it('does not take two different elements that share a line for copies of one text, even when one uses a key', () => {
    const src = [b(f, 'p', 'Group 1: Collect grey water.', { line: 12, keys: ['group'] }), b(f, 'p', 'In the first group it is collected.', { line: 12 }), b(f, 'p', 'Tank volumes vary.', { line: 22 })];
    const tgt = [b(f, 'p', 'Baugruppe 1: Grauwasser sammeln.', { line: 12, keys: ['group'] }), b(f, 'p', 'In der ersten Baugruppe wird es gesammelt.', { line: 12 }), b(f, 'p', 'Die Tankvolumen variieren.', { line: 22 })];
    const result = pairBlocks(src, tgt);
    assert.deepStrictEqual(texts(result), [
      'position: Group 1: Collect grey water. | Baugruppe 1: Grauwasser sammeln.',
      'position: In the first group it is collected. | In der ersten Baugruppe wird es gesammelt.',
      'position: Tank volumes vary. | Die Tankvolumen variieren.',
    ]);
    assert.deepStrictEqual(result.unmatched, []);
  });

  it('pairs two paragraphs written on one line at the end of a file, even when one uses a key', () => {
    const src = [b(f, 'p', 'Group 1: Collect grey water.', { line: 12, keys: ['group'] }), b(f, 'p', 'In the first group it is collected.', { line: 12 })];
    const tgt = [b(f, 'p', 'Baugruppe 1: Grauwasser sammeln.', { line: 12, keys: ['group'] }), b(f, 'p', 'In der ersten Baugruppe wird es gesammelt.', { line: 12 })];
    const result = pairBlocks(src, tgt);
    assert.deepStrictEqual(texts(result), [
      'position: Group 1: Collect grey water. | Baugruppe 1: Grauwasser sammeln.',
      'position: In the first group it is collected. | In der ersten Baugruppe wird es gesammelt.',
    ]);
    assert.deepStrictEqual(result.unmatched, []);
  });

  it('does not refuse a file for a copy whose text differs without a key', () => {
    const result = pairBlocks([b(f, 'p', 'Hello', { line: 4, lang: 'en-US' }), b(f, 'p', 'Bonjour', { line: 4, lang: 'fr-FR', copy: true })], [b(f, 'p', '你好', { line: 4, lang: 'zh-CN' })]);
    assert.ok(result.unmatched.every((u) => u.code !== 'ambiguous-file'));
  });

  it('leaves out a block whose language is another one than its side, and lists it', () => {
    const result = pairBlocks([b(f, 'p', 'Hello', { lang: 'en-US' }), b(f, 'p', 'quote', { lang: 'zh-CN' })], [b(f, 'p', '你好', { lang: 'zh-CN' })], { srcLang: 'en-US', tgtLang: 'zh-CN' });
    assert.deepStrictEqual(texts(result), ['position: Hello | 你好']);
    assert.deepStrictEqual(left(result), ['src language: quote']);
    assert.match(result.unmatched[0].detail, /xml:lang is "zh-CN", the source side is "en-US"/);
  });

  it('does not mind a region, or a block that says no language', () => {
    const result = pairBlocks([b(f, 'p', 'Hello', { lang: 'en-GB' })], [b(f, 'p', '你好', { lang: null })], { srcLang: 'en-US', tgtLang: 'zh-Hans' });
    assert.deepStrictEqual(texts(result), ['position: Hello | 你好']);
  });

  it('flags a pair whose texts differ in length beyond what any language pair does, and does not drop it', () => {
    const long = 'x'.repeat(300);
    const result = pairBlocks([b(f, 'p', long), b(f, 'p', 'fine and ordinary text')], [b(f, 'p', 'short'), b(f, 'p', 'fine and ordinary text')]);
    assert.deepStrictEqual(result.pairs.map((p) => p.flags), [['length-ratio'], []]);
  });

  it('does not flag short texts, whatever their ratio', () => {
    const result = pairBlocks([b(f, 'p', 'OK')], [b(f, 'p', '确定，没有问题的')]);
    assert.deepStrictEqual(result.pairs.map((p) => p.flags), [[]]);
  });

  describe('flagging a pair that may be the wrong one', () => {
    const flags = (src: PairBlock[], tgt: PairBlock[], options?: PairOptions): string[][] => pairBlocks(src, tgt, options).pairs.map((p) => p.flags);

    it('flags a pair whose numbers differ, and keeps it', () => {
      const result = pairBlocks([b(f, 'p', 'Set the limit to 64 threads.')], [b(f, 'p', '将上限设置为 32 个线程。')]);
      assert.deepStrictEqual(result.pairs.map((p) => p.flags), [['numbers-differ']]);
      assert.strictEqual(result.pairs.length, 1);
    });

    it('does not flag the same numbers in another order, or a text with none', () => {
      assert.deepStrictEqual(flags([b(f, 'p', 'From 2 to 10 seconds.'), b(f, 'p', 'No digits here')], [b(f, 'p', '耗时 10 到 2 秒。'), b(f, 'p', '这里没有数字')]), [[], []]);
    });

    it('counts a number as often as it is written: "2 and 2" is not "2"', () => {
      assert.deepStrictEqual(flags([b(f, 'p', 'Use 2 or 2.')], [b(f, 'p', '使用 2。')]), [['numbers-differ']]);
    });

    it('takes a number written out, in either language, for the digits of the other side', () => {
      const same: [string, string][] = [
        ['Start three nodes.', '启动 3 个节点。'],
        ['Use 2 threads.', '使用两个线程。'],
        ['Twelve cores, 2 sockets.', '12 个核心，二个插槽。'],
        ['Wait 12 seconds.', '等待十二秒。'],
      ];
      for (const [en, zh] of same) assert.deepStrictEqual(flags([b(f, 'p', en)], [b(f, 'p', zh)]), [[]], `${en} | ${zh}`);
    });

    it('still flags a word for another number, a larger numeral that only holds it, one word for two digits, and 1', () => {
      const different: [string, string][] = [
        ['Start 3 nodes.', '启动四个节点。'],
        ['Start 3 nodes.', '启动三十个节点。'],
        ['Start 3 nodes.', '启动三百个节点。'],
        ['Use 2 or 2.', '使用两个。'],
        ['Step 1.', '看一下步骤。'],
        ['Set 2 threads.', '设置 3 个线程，分两组。'],
      ];
      for (const [en, zh] of different) assert.deepStrictEqual(flags([b(f, 'p', en)], [b(f, 'p', zh)]), [['numbers-differ']], `${en} | ${zh}`);
    });

    it('reads full-width digits and thousands separators as the same number', () => {
      assert.deepStrictEqual(flags([b(f, 'p', 'Up to 1,000,000 variables and 3.5 GB.')], [b(f, 'p', '最多 １００００００ 个变量和 3.5 GB。')]), [[]]);
      assert.deepStrictEqual(flags([b(f, 'p', 'Up to 1,000,000 variables.')], [b(f, 'p', '最多 1000000 个变量。')]), [[]]);
    });

    it('does not take a version, a range or a decimal apart: 3.5 is not 3 and 5', () => {
      assert.deepStrictEqual(flags([b(f, 'p', 'Needs 3.5 GB.')], [b(f, 'p', '需要 3 和 5 GB。')]), [['numbers-differ']]);
    });

    const fr = { srcLang: 'en-US', tgtLang: 'fr-FR' };
    const de = { srcLang: 'en-US', tgtLang: 'de-DE' };
    const each = (cases: [PairOptions, string, string][], expected: string[]): void => {
      for (const [options, en, other] of cases) assert.deepStrictEqual(flags([b(f, 'p', en)], [b(f, 'p', other)], options), [expected], `${en} | ${other}`);
    };

    it('reads the thousands, decimals and k suffix of each side as its language writes them', () => {
      each(
        [
          [fr, 'Set the Memory to somewhere between 1000-5000 MB.', 'Définissez la mémoire sur une valeur comprise entre 1 000 et 5 000 Mo.'],
          [fr, 'The returned number of components is capped at 10k elements.', 'Le nombre de composants renvoyés est plafonné à 10 000 éléments.'],
          [fr, 'You may expect 1.5K input tokens.', 'Vous pouvez vous attendre à 1,5 K jetons d’entrée.'],
          [fr, 'The default boost factor is 1 (for example, 0.2).', 'Le facteur de pondération par défaut est 1 (par exemple, 0,2).'],
          [fr, 'Use a factor of 0.125 here.', 'Utilisez un facteur de 0,125 ici.'],
          [fr, 'Capacity is 1.001K units.', 'La capacité est de 1 001 unités.'],
          [fr, 'Up to 1.007K items.', 'Jusqu’à 1 007 éléments.'],
          [fr, 'Ships with Windows 7 2019 edition.', 'Livré avec Windows 7, édition 2019.'],
          [fr, 'Codes 200 404 are errors.', 'Les codes 200 404 sont des erreurs.'],
          [de, 'The tank holds 10,000 litres.', 'Der Tank fasst 10.000 Liter.'],
          [de, 'It weighs 1,000.5 kg.', 'Er wiegt 1.000,5 kg.'],
          [de, 'Requires version 1.10 at 192.168.100.200.', 'Erfordert Version 1.10 unter 192.168.100.200.'],
          [de, 'min. 0,5 m', 'min. 0,5 m'],
          [de, 'Heat to 300 K.', 'Auf 300 Kelvin erhitzen.'],
          [{ srcLang: 'en-US', tgtLang: 'es-MX' }, 'Add 1.5 litres, up to 1,000.', 'Añada 1.5 litros, hasta 1,000.'],
        ],
        [],
      );
    });

    it('still flags another number that a looser reading would take for the same one', () => {
      each(
        [
          [de, 'The tank holds 10 litres.', 'Der Tank fasst 10.000 Liter.'],
          [fr, 'Requires version 1.10 or later.', 'Nécessite la version 1.1 ou ultérieure.'],
          [fr, 'Expect 1.5K input tokens.', 'Attendez-vous à 1,6 K jetons.'],
          [fr, 'Capped at 10k elements.', 'Plafonné à 10 éléments.'],
        ],
        ['numbers-differ'],
      );
    });

    it('flags a pair that uses other keys, whatever the order of the keys, and keeps both flags apart', () => {
      assert.deepStrictEqual(flags([b(f, 'p', 'A B', { keys: ['product'] })], [b(f, 'p', '甲乙')]), [['keys-differ']]);
      assert.deepStrictEqual(flags([b(f, 'p', 'A B', { keys: ['unit', 'product'] })], [b(f, 'p', '甲乙', { keys: ['product', 'unit'] })]), [[]]);
      assert.deepStrictEqual(flags([b(f, 'p', 'A 1', { keys: ['unit'] })], [b(f, 'p', '甲 2', { keys: ['product'] })]), [['numbers-differ', 'keys-differ']]);
    });

    it('does not flag blocks that name no keys on either side', () => {
      assert.deepStrictEqual(flags([b(f, 'p', 'A', { keys: [] })], [b(f, 'p', '甲')]), [[]]);
    });

    it('flags pairs made by id too, since the number and the key do not care how the pair was made', () => {
      const result = pairBlocks([b(f, 'p', 'Limit: 64', { id: 'lim' })], [b(f, 'p', '上限：32', { id: 'lim' })]);
      assert.deepStrictEqual(result.pairs.map((p) => `${p.by} ${p.flags.join()}`), ['id numbers-differ']);
    });

    it('catches two paragraphs that the translation put in the other order, when they carry different numbers', () => {
      const result = pairBlocks(
        [b(f, 'p', 'Wait up to 30 seconds.'), b(f, 'p', 'Then retry 3 times.'), b(f, 'p', 'Last paragraph, no digits')],
        [b(f, 'p', '然后重试 3 次。'), b(f, 'p', '最多等待 30 秒。'), b(f, 'p', '最后一段，没有数字')],
      );
      assert.deepStrictEqual(result.pairs.map((p) => p.flags), [['numbers-differ'], ['numbers-differ'], []]);
    });

    it('does NOT catch two paragraphs in the other order that carry no numbers or keys: the known limit of pairing by position', () => {
      const result = pairBlocks(
        [b(f, 'p', 'First check the objective.'), b(f, 'p', 'Then look at the time limit.')],
        [b(f, 'p', '然后查看时间限制。'), b(f, 'p', '首先检查目标函数。')],
      );
      assert.deepStrictEqual(result.pairs.map((p) => p.flags), [[], []]);
    });
  });

  it('hands back the very blocks it was given', () => {
    const s = b(f, 'p', 's');
    const t = b(f, 'p', 't');
    const [pair] = pairBlocks([s], [t]).pairs;
    assert.strictEqual(pair.src, s);
    assert.strictEqual(pair.tgt, t);
  });

  it('pairs nothing, and lists nothing, for two empty sides', () => {
    assert.deepStrictEqual(pairBlocks([], []), { pairs: [], unmatched: [] });
  });
});
