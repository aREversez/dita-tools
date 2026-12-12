import * as assert from 'node:assert';
import { MAX_LIMIT, pageOf } from '../src/paging';

describe('a page of a list', () => {
  const items = Array.from({ length: 120 }, (_, i) => i);

  it('holds what was asked for and says how much there is', () => {
    assert.deepStrictEqual(pageOf(items, 0, 10), { items: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], total: 120, offset: 0, limit: 10, hasMore: true, nextOffset: 10 });
  });

  it('takes the rest from an offset', () => {
    const page = pageOf(items, 115, 10);
    assert.deepStrictEqual(page.items, [115, 116, 117, 118, 119]);
    assert.strictEqual(page.hasMore, false);
    assert.strictEqual(page.nextOffset, undefined);
  });

  it('is empty and has no next page when the offset is past the end', () => {
    const page = pageOf(items, 500, 10);
    assert.deepStrictEqual(page.items, []);
    assert.strictEqual(page.total, 120);
    assert.strictEqual(page.offset, 120, 'the offset is where the page starts, and there is nothing after 120');
    assert.strictEqual(page.hasMore, false);
  });

  it('defaults to 50 items and never hands out more than the maximum', () => {
    assert.strictEqual(pageOf(items).limit, 50);
    const huge = Array.from({ length: MAX_LIMIT + 100 }, (_, i) => i);
    assert.strictEqual(pageOf(huge, 0, 100000).limit, MAX_LIMIT);
    assert.strictEqual(pageOf(huge, 0, 100000).items.length, MAX_LIMIT);
  });

  it('treats a negative offset as the start and a limit of zero as one item', () => {
    assert.deepStrictEqual(pageOf([1, 2, 3], -5, 0).items, [1]);
  });
});
