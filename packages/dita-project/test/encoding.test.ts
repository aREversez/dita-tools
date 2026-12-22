import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodedWithoutLoss } from '../src/encoding';

describe('whether text read from a file is what the file holds', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-project-encoding-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const decoded = (bytes: Buffer): boolean => {
    const file = join(dir, 'topic.dita');
    writeFileSync(file, bytes);
    return decodedWithoutLoss(bytes.toString('utf8'), file);
  };

  it('is so for UTF-8, with Chinese text and with a byte order mark', () => {
    assert.ok(decoded(Buffer.from('<p>测试标题</p>', 'utf8')));
    assert.ok(decoded(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('<p>x</p>')])));
  });

  it('is so for a file that really contains U+FFFD, written as UTF-8', () => {
    assert.ok(decoded(Buffer.from('<p>a \uFFFD b</p>', 'utf8')));
  });

  it('is not so for GBK: its bytes are not UTF-8 and were read as U+FFFD', () => {
    // 测试 in GBK: B2 E2 CA D4
    assert.ok(!decoded(Buffer.concat([Buffer.from('<p>'), Buffer.from([0xb2, 0xe2, 0xca, 0xd4]), Buffer.from('</p>')])));
  });

  it('is not so for UTF-16, whose byte order mark is not UTF-8', () => {
    assert.ok(!decoded(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('<p>x</p>', 'utf16le')])));
  });

  it('is not vouched for when the file cannot be read again', () => {
    mkdirSync(join(dir, 'a-folder'));
    assert.strictEqual(decodedWithoutLoss('a \uFFFD b', join(dir, 'a-folder')), false);
    assert.strictEqual(decodedWithoutLoss('a \uFFFD b', join(dir, 'missing.dita')), false);
  });

  it('does not touch the disk for text that has no U+FFFD', () => {
    assert.ok(decodedWithoutLoss('<p>x</p>', join(dir, 'never-read.dita')));
  });
});
