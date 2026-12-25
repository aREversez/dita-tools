import * as assert from 'node:assert';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { titleAdder, topicTitle } from '../src';

describe('topicTitle', () => {
  let dir: string;
  const file = (name: string, text: string | Buffer): string => {
    const path = join(dir, name);
    writeFileSync(path, text);
    return path;
  };
  const topic = (title: string): string => `<topic id="a"><title>${title}</title></topic>`;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-title-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reads a Chinese title, behind a byte order mark and a DOCTYPE with an entity', () => {
    const path = file('a.dita', `\uFEFF<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE topic [<!ENTITY p "产品">]>\n${topic('&p;安装指南')}`);
    assert.strictEqual(topicTitle(path), '产品安装指南');
  });

  it('strips inline markup, leaves comments out and collapses whitespace', () => {
    const path = file('a.dita', topic('\n  安装 <b>数据库</b><!-- note -->\n   <![CDATA[<v2>]]>\u3000 '));
    assert.strictEqual(topicTitle(path), '安装 数据库 <v2>');
  });

  it('does not resolve a keyref', () => {
    assert.strictEqual(topicTitle(file('a.dita', topic('安装 <ph keyref="product"/> 客户端'))), '安装 客户端');
  });

  it('reads the title of a map, and the main title of a bookmap', () => {
    assert.strictEqual(topicTitle(file('a.ditamap', '<map><title>用户手册</title></map>')), '用户手册');
    const bookmap = '<bookmap><booktitle><booklibrary>丛书</booklibrary><mainbooktitle>管理员手册</mainbooktitle></booktitle></bookmap>';
    assert.strictEqual(topicTitle(file('b.bookmap', bookmap)), '管理员手册');
    assert.strictEqual(topicTitle(file('c.bookmap', '<bookmap><title>直接标题</title></bookmap>')), '直接标题');
  });

  it('takes only a direct child of the root', () => {
    assert.strictEqual(topicTitle(file('a.dita', '<topic id="a"><body><section><title>节</title></section></body></topic>')), undefined);
  });

  it('gives nothing, and does not throw, for what it cannot read', () => {
    assert.strictEqual(topicTitle(file('bad.dita', '<topic><title>坏</title><body></topic>')), undefined);
    assert.strictEqual(topicTitle(file('empty.dita', topic('  '))), undefined);
    assert.strictEqual(topicTitle(file('gbk.dita', Buffer.from([...Buffer.from('<topic><title>'), 0xd6, 0xd0, ...Buffer.from('</title></topic>')]))), undefined);
    assert.strictEqual(topicTitle(file('logo.svg', '<svg><title>logo</title></svg>')), undefined);
    assert.strictEqual(topicTitle(join(dir, 'missing.dita')), undefined);
    assert.strictEqual(topicTitle(dir), undefined);
  });

  it('reads a file once for repeated questions, a file without a title too', () => {
    const paths = [file('a.dita', topic('同名')), file('b.dita', topic('同名')), file('c.dita', '<topic/>')];
    const reads: string[] = [];
    const titled = titleAdder(dir, (path) => {
      reads.push(path);
      return readFileSync(path);
    });
    for (let i = 0; i < 3; i++) {
      assert.deepStrictEqual(titled({ n: 1 }, 'a.dita'), { n: 1, topicTitle: '同名' });
      assert.deepStrictEqual(titled({ n: 2 }, 'b.dita'), { n: 2, topicTitle: '同名' });
      assert.deepStrictEqual(titled({ n: 3 }, 'c.dita'), { n: 3 });
    }
    assert.deepStrictEqual(reads, paths);
  });

  it('does not read outside the root', () => {
    const outside = file('out.dita', topic('外部'));
    const root = mkdtempSync(join(dir, 'root-'));
    assert.deepStrictEqual(titleAdder(root)({}, '../out.dita'), {});
    assert.deepStrictEqual(titleAdder(root)({}, outside), {});
  });
});
