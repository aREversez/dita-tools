import * as assert from 'node:assert';
import * as api from '../src';

describe('what dita-search exports', () => {
  it('is the index and the chunks, the functions that make them from a project, the format constants and the query error, and nothing else', () => {
    assert.deepStrictEqual(Object.keys(api).sort(), [
      'CHUNKS_FORMAT',
      'CHUNKS_VERSION',
      'DEFAULT_MAX_CHARS',
      'INDEX_FORMAT',
      'INDEX_VERSION',
      'QueryError',
      'SearchIndex',
      'buildChunks',
      'buildSearchIndex',
      'chunksOf',
      'serializeChunks',
    ]);
  });
});
