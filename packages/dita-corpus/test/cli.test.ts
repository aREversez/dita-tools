import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { guide, MAP_HEAD, map, project, read, topic, tree } from './helpers';

const cli = resolve(__dirname, '..', '..', 'dist', 'cli.js');
const run = (cwd: string, ...args: string[]): { code: number | null; out: string; err: string } => {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const SIDES = ['--src-map', 'en/guide.ditamap', '--src-root', 'en', '--src-lang', 'en-US', '--tgt-map', 'zh/guide.ditamap', '--tgt-root', 'zh', '--tgt-lang', 'zh-CN'];
const lines = (out: string): Record<string, unknown>[] => out.split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);

describe('dita-corpus', () => {
  it('prints the pairs feed to standard output and a summary to standard error', () => {
    const r = run(guide(), ...SIDES);
    assert.strictEqual(r.code, 0, r.err);
    const all = lines(r.out);
    assert.deepStrictEqual(all[0], { format: 'dita-pairs', version: 1, src: 'en-US', tgt: 'zh-CN' });
    assert.deepStrictEqual(
      all.slice(1).map((x) => [(x.src as { text: string }).text, (x.tgt as { text: string }).text, x.by]),
      [['Install', '安装', 'position'], ['Run the installer.', '运行安装程序。', 'id'], ['Restart the computer.', '重新启动计算机。', 'position']],
    );
    assert.match(r.err, /^3 pairs \(1 by id, 2 by position\); 2 blocks not paired \(2 source, 0 target\) in 1 file$/m);
  });

  it('writes the feed and the report to the files it is told to, and standard output stays empty', () => {
    const dir = guide();
    const r = run(dir, ...SIDES, '--out', 'pairs.jsonl', '--report', 'unmatched.csv');
    assert.strictEqual(r.code, 0, r.err);
    assert.strictEqual(r.out, '');
    assert.strictEqual(lines(read(dir, 'pairs.jsonl')).length, 4);
    const rows = read(dir, 'unmatched.csv').slice(1).split('\r\n').filter(Boolean);
    assert.deepStrictEqual(rows, [
      'side,file,line,element,code,reason,text',
      'src,topics/b.dita,3,title,file-only,the file is on the source side only,Only in English',
      'src,topics/b.dita,3,p,file-only,the file is on the source side only,Not translated yet.',
    ]);
  });

  it('writes nothing but what it is told to write', () => {
    const dir = guide();
    const before = tree(dir);
    run(dir, ...SIDES);
    assert.deepStrictEqual(tree(dir), before, 'no file without --out and --report');
    run(dir, ...SIDES, '--out', 'pairs.jsonl', '--report', 'unmatched.csv');
    assert.deepStrictEqual(tree(dir), [...before, 'pairs.jsonl', 'unmatched.csv'].sort());
  });

  it('exits with 0 when something is not paired, and with 3 when it was asked to fail on that', () => {
    const dir = guide();
    assert.strictEqual(run(dir, ...SIDES).code, 0);
    const r = run(dir, ...SIDES, '--fail-on-unmatched');
    assert.strictEqual(r.code, 3);
    assert.ok(lines(r.out).length > 1, 'the feed is still written');
    assert.strictEqual(run(project({ 'en/guide.ditamap': map(), 'zh/guide.ditamap': map() }), ...SIDES, '--fail-on-unmatched').code, 0, 'nothing left over is not a failure');
  });

  it('exits with 1, with the pairs it could make, when a topic of either side cannot be read; that wins over 3', () => {
    const dir = guide({ 'zh/topics/a.dita': '<topic id="a"><title>安装' });
    const r = run(dir, ...SIDES, '--fail-on-unmatched');
    assert.strictEqual(r.code, 1, r.err);
    assert.match(r.err, /^error: target: topics\/a\.dita: /m);
  });

  it('warns, with what to check, when no file is on both sides', () => {
    const dir = project({ 'en/guide.ditamap': map('topics/a.dita'), 'en/topics/a.dita': topic('a', 'T', '<p>x</p>'), 'zh/guide.ditamap': map('a.dita'), 'zh/a.dita': topic('a', '题', '<p>甲</p>') });
    const r = run(dir, ...SIDES);
    assert.strictEqual(r.code, 0, r.err);
    assert.match(r.err, /^warning: no file is on both sides; are --src-root and --tgt-root the folders whose paths match\?$/m);
  });

  it('applies the DITAVAL of a side to that side only', () => {
    const ditaval = '<?xml version="1.0"?>\n<val><prop att="audience" val="internal" action="exclude"/></val>\n';
    const body = (secret: string): string => `<p id="pub">Public.</p><p audience="internal">${secret}</p>`;
    const dir = project({
      'en/guide.ditamap': map('a.dita'),
      'en/a.dita': topic('a', 'T', body('Secret.')),
      'en/a.ditaval': ditaval,
      'zh/guide.ditamap': map('a.dita'),
      'zh/a.dita': topic('a', '题', body('秘密。')),
      'zh/a.ditaval': ditaval,
    });
    const both = run(dir, ...SIDES, '--src-ditaval', 'en/a.ditaval', '--tgt-ditaval', 'zh/a.ditaval');
    assert.match(both.err, /^2 pairs \(1 by id, 1 by position\); 0 blocks not paired/m, both.err);
    // The paragraph with an id is the anchor, so only what the DITAVAL left on one side stays unpaired.
    const one = run(dir, ...SIDES, '--src-ditaval', 'en/a.ditaval', '--report', 'r.csv');
    assert.match(one.err, /^2 pairs \(1 by id, 1 by position\); 1 block not paired \(0 source, 1 target\) in 1 file$/m, one.err);
    assert.match(read(dir, 'r.csv'), /^tgt,a\.dita,\d+,p,run-differs,"0 blocks on the source side, 1 on the target side, after anchor ""pub""",秘密。/m);
  });

  it('does not pair a topic that one side read in two key spaces, and says so', () => {
    const keymap = (title: string, name: string): string => `${MAP_HEAD}<map><title>${title}</title>\n<keydef keys="pn"><topicmeta><keywords><keyword>${name}</keyword></keywords></topicmeta></keydef>\n<topicref href="a.dita"/></map>\n`;
    const page = (title: string, before: string, after: string): string => topic('a', title, `\n<p>${before}<ph keyref="pn"/>${after}</p>\n`);
    const dir = project({
      'en/m1.ditamap': keymap('M1', 'Acme'),
      'en/m2.ditamap': keymap('M2', 'Zed'),
      'en/a.dita': page('T', 'Use ', ' now.'),
      'zh/m1.ditamap': keymap('M1', 'Acme'),
      'zh/a.dita': page('题', '现在使用', '。'),
    });
    const sides = ['--src-map', 'en/m1.ditamap', '--src-map', 'en/m2.ditamap', '--src-root', 'en', '--src-lang', 'en-US', '--tgt-map', 'zh/m1.ditamap', '--tgt-root', 'zh', '--tgt-lang', 'zh-CN'];
    const r = run(dir, ...sides, '--report', 'r.csv');
    assert.strictEqual(r.code, 0, r.err);
    assert.strictEqual(lines(r.out).length, 1, 'no pair: the format record only');
    assert.match(r.err, /^warning: 1 file not paired because a text was read in two key spaces; the report says which$/m);
    assert.match(read(dir, 'r.csv'), /ambiguous-file,"p at line 4 is there twice on the source side/);
  });

  it('prefixes what it says about a side with the side', () => {
    const dir = guide({ 'zh/topics/a.dita': topic('a', '安装', '<p conref="nowhere.dita#x/y"/><p>x</p>') });
    const r = run(dir, ...SIDES);
    assert.match(r.err, /^warning: target: topics\/a\.dita:\d+: conref /m, r.err);
  });

  it('refuses what it cannot run: no roots, a missing file, a root that is not there', () => {
    const dir = guide();
    const noRoot = run(dir, '--src-map', 'en/guide.ditamap', '--src-lang', 'en-US', '--tgt-map', 'zh/guide.ditamap', '--tgt-lang', 'zh-CN');
    assert.strictEqual(noRoot.code, 2);
    assert.match(noRoot.err, /--src-root is needed/);
    assert.match(noRoot.err, /run dita-corpus --help/);
    assert.strictEqual(run(dir, ...SIDES.map((a) => (a === 'en/guide.ditamap' ? 'en/none.ditamap' : a))).code, 2);
    assert.strictEqual(run(dir, ...SIDES.map((a) => (a === 'zh' ? 'nowhere' : a))).code, 2);
  });

  it('says what it is and its version', () => {
    const dir = guide();
    assert.match(run(dir, '--help').out, /^usage: dita-corpus/);
    assert.match(run(dir, '--version').out, /^\d+\.\d+\.\d+$/m);
  });
});
