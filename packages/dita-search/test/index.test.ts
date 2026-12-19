import * as assert from 'node:assert';
import * as api from '../src';

describe('what dita-search exports', () => {
  it('is the index, the function that makes one from a project, the format constants and the query error, and nothing else', () => {
    assert.deepStrictEqual(Object.keys(api).sort(), ['INDEX_FORMAT', 'INDEX_VERSION', 'QueryError', 'SearchIndex', 'buildSearchIndex']);
  });
});
