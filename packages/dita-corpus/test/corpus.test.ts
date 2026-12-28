import * as assert from 'node:assert';
import { join } from 'node:path';
import { buildFeed, resolveScope, type Feed, type Scope } from 'dita-text';
import { buildCorpus } from '../src/corpus';
import { guide, project } from './helpers';

const scopeOf = (dir: string, side: string): Scope => resolveScope({ root: join(dir, side), maps: [join(dir, side, 'guide.ditamap')] }, undefined, dir);
const empty = (): Feed => ({ records: [], topics: 0, skipped: [], unresolved: [], notes: [] });

describe('the corpus of two sides', () => {
  it('reads the sides one after the other, because the read roots of core are process-wide', async () => {
    let active = 0;
    let most = 0;
    const calls: (string | undefined)[] = [];
    const build = async (_scope: Scope, options?: { lang?: string }): Promise<Feed> => {
      calls.push(options?.lang);
      active++;
      most = Math.max(most, active);
      await new Promise((resolve) => setImmediate(resolve));
      active--;
      return empty();
    };
    const dir = guide();
    await buildCorpus({ scope: scopeOf(dir, 'en'), lang: 'en-US' }, { scope: scopeOf(dir, 'zh'), lang: 'zh-CN' }, build);
    assert.strictEqual(most, 1);
    assert.deepStrictEqual(calls, ['en-US', 'zh-CN']);
  });

  it('pairs what the two real projects have in common, and lists the rest with its file', async () => {
    const dir = guide();
    const corpus = await buildCorpus({ scope: scopeOf(dir, 'en'), lang: 'en-US' }, { scope: scopeOf(dir, 'zh'), lang: 'zh-CN' });
    assert.deepStrictEqual(
      corpus.pairs.map((p) => `${p.by}: ${p.src.file} ${p.src.text} | ${p.tgt.text}`),
      ['position: topics/a.dita Install | 安装', 'id: topics/a.dita Run the installer. | 运行安装程序。', 'position: topics/a.dita Restart the computer. | 重新启动计算机。'],
    );
    assert.deepStrictEqual(
      corpus.unmatched.map((u) => `${u.side} ${u.code} ${u.block.file}: ${u.block.text}`),
      ['src file-only topics/b.dita: Only in English', 'src file-only topics/b.dita: Not translated yet.'],
    );
    assert.deepStrictEqual(corpus.files, { both: ['topics/a.dita'], srcOnly: ['topics/b.dita'], tgtOnly: [] });
  });

  it('gives a block that no xml:lang covers the language of its side, and lists a block of another language', async () => {
    const dir = guide({ 'zh/topics/a.dita': '<?xml version="1.0"?>\n<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n<topic id="a"><title>安装</title><body><p id="intro">运行安装程序。</p><p xml:lang="en-US">Restart the computer.</p></body></topic>\n' });
    const corpus = await buildCorpus({ scope: scopeOf(dir, 'en'), lang: 'en-US' }, { scope: scopeOf(dir, 'zh'), lang: 'zh-CN' });
    assert.deepStrictEqual(corpus.unmatched.filter((u) => u.code === 'language').map((u) => `${u.side}: ${u.block.text}`), ['tgt: Restart the computer.']);
    assert.strictEqual(corpus.pairs.length, 2, 'the title and the paragraph with an id');
  });

  it('carries what each side could not read, and what its references filled in nothing, to the caller', async () => {
    const build = async (scope: Scope): Promise<Feed> => ({ ...empty(), skipped: [`skipped ${scope.root}`], unresolved: ['u'], notes: ['n'], topics: 3 });
    const dir = guide();
    const corpus = await buildCorpus({ scope: scopeOf(dir, 'en'), lang: 'en-US' }, { scope: scopeOf(dir, 'zh'), lang: 'zh-CN' }, build);
    assert.deepStrictEqual(corpus.sides.src.skipped, [`skipped ${join(dir, 'en')}`]);
    assert.deepStrictEqual(corpus.sides.tgt.skipped, [`skipped ${join(dir, 'zh')}`]);
    assert.deepStrictEqual([corpus.sides.src.unresolved, corpus.sides.src.notes, corpus.sides.src.topics], [['u'], ['n'], 3]);
  });

  it('refuses a file that two maps read with other keys, from the maps through to the pairs', async () => {
    const map = (word: string): string =>
      `<map><title>M</title><keydef keys="product"><topicmeta><keywords><keyword>${word}</keyword></keywords></topicmeta></keydef><topicref href="a.dita"/></map>`;
    const topic = '<topic id="a"><title>T</title><body><p>Open <ph keyref="product"/>.</p><p>Same.</p></body></topic>';
    const files = Object.fromEntries(['en', 'zh'].flatMap((side) => [[`${side}/guide.ditamap`, map('Acme')], [`${side}/other.ditamap`, map('Bolt')], [`${side}/a.dita`, topic]]));
    const dir = project(files);
    const side = (name: string): Scope => resolveScope({ root: join(dir, name), maps: ['guide', 'other'].map((m) => join(dir, name, `${m}.ditamap`)) }, undefined, dir);
    const corpus = await buildCorpus({ scope: side('en'), lang: 'en-US' }, { scope: side('zh'), lang: 'zh-CN' });
    assert.deepStrictEqual(corpus.pairs, []);
    assert.deepStrictEqual([...new Set(corpus.unmatched.map((u) => u.code))], ['ambiguous-file']);
  });

  it('is the feed of the library that the command of dita-text prints, not another reading of the project', async () => {
    const dir = guide();
    const feed = await buildFeed(scopeOf(dir, 'en'), { lang: 'en-US' });
    const corpus = await buildCorpus({ scope: scopeOf(dir, 'en'), lang: 'en-US' }, { scope: scopeOf(dir, 'zh'), lang: 'zh-CN' });
    assert.strictEqual(corpus.sides.src.records, feed.records.length);
  });
});
