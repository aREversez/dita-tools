import * as assert from 'node:assert';
import { parseQuery, QueryError } from '../src/query';

describe('the query language', () => {
  it('reads bare words as items of one term each', () => {
    assert.deepStrictEqual(parseQuery('Save  As'), [{ terms: ['save'], prefix: false }, { terms: ['as'], prefix: false }]);
  });

  it('reads quoted words as one item, in order, with curly quotes too', () => {
    assert.deepStrictEqual(parseQuery('"save as" file'), [{ terms: ['save', 'as'], prefix: false }, { terms: ['file'], prefix: false }]);
    assert.deepStrictEqual(parseQuery('\u201csave as\u201d'), [{ terms: ['save', 'as'], prefix: false }]);
    assert.deepStrictEqual(parseQuery('"save as'), [{ terms: ['save', 'as'], prefix: false }]);
  });

  it('reads a trailing star as a prefix of the last term', () => {
    assert.deepStrictEqual(parseQuery('synchron*'), [{ terms: ['synchron'], prefix: true }]);
    assert.deepStrictEqual(parseQuery('"save a"*'), [{ terms: ['save', 'a'], prefix: true }]);
    assert.deepStrictEqual(parseQuery('dita-o*'), [{ terms: ['dita', 'o'], prefix: true }]);
  });

  it('splits a bare word the way the text is split, so that a hyphenated word is a phrase', () => {
    assert.deepStrictEqual(parseQuery('DITA-OT'), [{ terms: ['dita', 'ot'], prefix: false }]);
    assert.deepStrictEqual(parseQuery('file_name.dita'), [{ terms: ['file_name.dita'], prefix: false }]);
  });

  it('drops what has no word in it, and refuses a query that is all of that', () => {
    assert.deepStrictEqual(parseQuery('save ... as'), [{ terms: ['save'], prefix: false }, { terms: ['as'], prefix: false }]);
    for (const q of ['', '   ', '"" *', '-- ..']) assert.throws(() => parseQuery(q), QueryError);
  });
});
