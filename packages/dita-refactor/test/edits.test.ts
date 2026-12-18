import * as assert from 'node:assert';
import { join } from 'node:path';
import { applyEdits, describeEdits, planEdits } from '../src';
import { map, project, read, topic } from './helpers';

describe('the edits of a rename', () => {
  const files = (): Record<string, string> => ({
    'guide.ditamap': map('intro.dita', 'usage.dita'),
    'intro.dita': topic('intro', '<xref href="usage.dita"/>'),
    'usage.dita': topic('usage', '<xref href="intro.dita"/>'),
  });

  it('plans one entry per file that changes, in path order, with the text each was computed from', () => {
    const dir = project(files());
    const texts = new Map(['guide.ditamap', 'intro.dita', 'usage.dita'].map((f) => [join(dir, f), { text: read(dir, f), bom: false }]));
    const plans = planEdits(texts, [{ oldPath: join(dir, 'usage.dita'), newPath: join(dir, 'sub', 'usage.dita') }]);
    assert.deepStrictEqual(plans.map((p) => p.path), [join(dir, 'guide.ditamap'), join(dir, 'intro.dita'), join(dir, 'usage.dita')]);
    assert.strictEqual(plans[2].after, join(dir, 'sub', 'usage.dita'));
    assert.strictEqual(plans[0].after, undefined);
    for (const plan of plans) assert.strictEqual(plan.source, texts.get(plan.path));
  });

  it('describes the edits as lines of 1-based line and column, in the order of the files', () => {
    const dir = project(files());
    const texts = new Map([[join(dir, 'intro.dita'), { text: read(dir, 'intro.dita'), bom: false }]]);
    const plans = planEdits(texts, [{ oldPath: join(dir, 'usage.dita'), newPath: join(dir, 'using.dita') }]);
    const [line] = describeEdits(dir, plans);
    assert.deepStrictEqual([line.file, line.oldText, line.newText], ['intro.dita', 'usage.dita', 'using.dita']);
    assert.strictEqual(line.line, 3);
    assert.strictEqual(read(dir, 'intro.dita').split('\n')[line.line - 1].slice(line.column - 1, line.column - 1 + line.oldText.length), 'usage.dita');
  });
});

describe('applying edits', () => {
  it('puts each new text in the place of the old one, whatever the order they come in', () => {
    assert.strictEqual(
      applyEdits('abcdef', [
        { start: 4, end: 6, newText: 'Z' },
        { start: 0, end: 1, newText: 'XY' },
      ]),
      'XYbcdZ',
    );
  });

  it('refuses edits that overlap, and an edit that reaches past the text, rather than guess', () => {
    assert.throws(() => applyEdits('abcdef', [{ start: 0, end: 3, newText: '' }, { start: 2, end: 4, newText: '' }]), /overlaps another edit or lies outside/);
    assert.throws(() => applyEdits('abc', [{ start: 2, end: 9, newText: '' }]), /lies outside the file/);
  });
});
