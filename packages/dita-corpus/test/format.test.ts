import * as assert from 'node:assert';
import { formatPairsFeed, formatReport } from '../src/format';
import type { Pair, PairBlock, Unmatched } from '../src/pair';

const block = (extra: Partial<PairBlock> = {}): PairBlock => ({ file: 'topics/a.dita', line: 3, element: 'p', text: 'Hello', lang: 'en-US', ...extra });
const pair = (src: PairBlock, tgt: PairBlock, by: Pair['by'] = 'position', flags: string[] = []): Pair => ({ src, tgt, by, flags });

describe('the pairs feed', () => {
  it('opens with a format record that names the two languages, so the sides cannot be read swapped', () => {
    const text = formatPairsFeed([], { src: 'en-US', tgt: 'zh-CN' });
    assert.strictEqual(text, '{"format":"dita-pairs","version":1,"src":"en-US","tgt":"zh-CN"}\n');
  });

  it('has one line per pair: both sides with their place and text, how they were paired, and flags', () => {
    const text = formatPairsFeed([pair(block({ id: 'intro', keys: ['product'] }), block({ id: 'intro', text: '你好', lang: 'zh-CN', line: 5 }), 'id', ['length-ratio'])], { src: 'en-US', tgt: 'zh-CN' });
    const lines = text.split('\n');
    assert.strictEqual(lines.length, 3);
    assert.deepStrictEqual(JSON.parse(lines[1]), {
      src: { file: 'topics/a.dita', line: 3, element: 'p', id: 'intro', text: 'Hello', keys: ['product'] },
      tgt: { file: 'topics/a.dita', line: 5, element: 'p', id: 'intro', text: '你好' },
      by: 'id',
      flags: ['length-ratio'],
    });
    assert.strictEqual(lines[2], '');
  });

  it('leaves out an id or keys that a block has not, and the language, which the format record says', () => {
    const [, line] = formatPairsFeed([pair(block(), block({ text: '你好' }))], { src: 'en-US', tgt: 'zh-CN' }).split('\n');
    const record = JSON.parse(line) as { src: Record<string, unknown> };
    assert.deepStrictEqual(Object.keys(record.src), ['file', 'line', 'element', 'text']);
  });
});

describe('the report of what was not paired', () => {
  const left = (extra: Partial<Unmatched> = {}): Unmatched => ({ side: 'src', block: block(), code: 'run-differs', detail: '2 blocks on the source side, 1 on the target side', ...extra });

  it('is a CSV that a spreadsheet opens as UTF-8, with a header and one row per block', () => {
    const text = formatReport([left(), left({ side: 'tgt', block: block({ text: '你好', line: 9 }) })]);
    assert.ok(text.startsWith('\uFEFFside,file,line,element,code,reason,text\r\n'));
    assert.deepStrictEqual(text.slice(1).split('\r\n'), [
      'side,file,line,element,code,reason,text',
      'src,topics/a.dita,3,p,run-differs,"2 blocks on the source side, 1 on the target side",Hello',
      'tgt,topics/a.dita,9,p,run-differs,"2 blocks on the source side, 1 on the target side",你好',
      '',
    ]);
  });

  it('has only the header for nothing left over', () => {
    assert.strictEqual(formatReport([]), '\uFEFFside,file,line,element,code,reason,text\r\n');
  });

  it('quotes a field that holds a comma, a quote or a line break', () => {
    const text = formatReport([left({ block: block({ text: 'He said "go",\nthen left' }) })]);
    assert.ok(text.includes('"He said ""go"",\nthen left"'));
  });

  it('keeps the first 200 characters of a text, by character and not by byte, and says that it cut', () => {
    const text = formatReport([left({ block: block({ text: '😀'.repeat(250) }) })]);
    const row = text.split('\r\n')[1];
    assert.ok(row.endsWith(`${'😀'.repeat(200)}…`), row.slice(-40));
  });

  it('does not let a spreadsheet take a text for a formula', () => {
    for (const lead of ['=1+1', '+1', '-1', '@sum', '\tx']) {
      const row = formatReport([left({ block: block({ text: lead }) })]).split('\r\n')[1];
      assert.ok(row.endsWith(`,'${lead}`) || row.endsWith(`,"'${lead}"`), `${lead}: ${row}`);
    }
  });
});
