import * as assert from 'node:assert';
import { parseArgs, UsageError } from '../src/args';

const bad = (message: RegExp, ...argv: string[]): void => assert.throws(() => parseArgs(argv), (e: unknown) => e instanceof UsageError && message.test(e.message), argv.join(' '));

describe('parseArgs', () => {
  it('takes the words of a query as one query, and the maps as a list', () => {
    const a = parseArgs(['query', 'save', 'as', '--map', 'a.ditamap', '--map', 'b.ditamap']);
    assert.strictEqual(a.command, 'query');
    assert.strictEqual(a.query, 'save as');
    assert.deepStrictEqual(a.maps, ['a.ditamap', 'b.ditamap']);
  });

  it('keeps a quoted phrase, which the shell passes as one word, with its quotes', () => {
    assert.strictEqual(parseArgs(['query', '"save as"']).query, '"save as"');
  });

  it('reads every filter of a query', () => {
    const a = parseArgs(['query', 'x', '--index', 'i.json', '--lang', ' en-US ', '--in', 'topics/', '--kind', 'code', '--element', 'p', '--element', 'li', '--limit', '5', '--offset', '10', '--json']);
    assert.deepStrictEqual(
      [a.index, a.lang, a.in, a.kind, a.elements, a.limit, a.offset, a.json],
      ['i.json', 'en-US', 'topics/', 'code', ['p', 'li'], 5, 10, true],
    );
  });

  it('takes the options before or after the command', () => {
    assert.strictEqual(parseArgs(['--json', 'query', 'x']).json, true);
  });

  it('reads index with --out and the scope options', () => {
    const a = parseArgs(['index', '--out', 'i.json', '--root', '.', '--ditaval', 'a.ditaval', '--config', 'c.json']);
    assert.deepStrictEqual([a.command, a.out, a.root, a.ditaval, a.config], ['index', 'i.json', '.', 'a.ditaval', 'c.json']);
  });

  it('answers --help and --version without a command', () => {
    assert.strictEqual(parseArgs(['--help']).help, true);
    assert.strictEqual(parseArgs(['-v']).version, true);
  });

  it('refuses what it cannot take', () => {
    bad(/say what to do/, '--json');
    bad(/unknown command "find"/, 'find', 'x');
    bad(/needs the words/, 'query');
    bad(/unknown option --nope/, 'query', 'x', '--nope');
    bad(/--map needs a value/, 'query', 'x', '--map');
    bad(/--root given more than once/, 'query', 'x', '--root', 'a', '--root', 'b');
    bad(/--kind is prose or code/, 'query', 'x', '--kind', 'text');
    bad(/--limit needs a whole number/, 'query', 'x', '--limit', '-1');
    bad(/--limit needs a whole number/, 'query', 'x', '--limit', 'many');
    bad(/--lang needs a language code/, 'query', 'x', '--lang', ' ');
  });

  it('refuses an option that belongs to the other command', () => {
    bad(/--out is not an option of query/, 'query', 'x', '--out', 'i.json');
    bad(/--limit is not an option of index/, 'index', '--out', 'i.json', '--limit', '3');
    bad(/--json is not an option of index/, 'index', '--out', 'i.json', '--json');
    bad(/index needs --out/, 'index');
    bad(/unexpected argument "x"/, 'index', 'x', '--out', 'i.json');
  });

  it('reads chunks with a size, a file to write and the scope options, and needs none of them', () => {
    const a = parseArgs(['chunks', '--max-chars', '800', '--out', 'c.jsonl', '--map', 'a.ditamap', '--root', '.', '--ditaval', 'a.ditaval']);
    assert.deepStrictEqual([a.command, a.maxChars, a.out, a.maps, a.root, a.ditaval], ['chunks', 800, 'c.jsonl', ['a.ditamap'], '.', 'a.ditaval']);
    const plain = parseArgs(['chunks']);
    assert.deepStrictEqual([plain.command, plain.maxChars, plain.out], ['chunks', undefined, undefined]);
  });

  it('refuses for chunks what is for a query, and --max-chars anywhere else', () => {
    bad(/--limit is not an option of chunks/, 'chunks', '--limit', '3');
    bad(/--json is not an option of chunks/, 'chunks', '--json');
    bad(/--lang is not an option of chunks/, 'chunks', '--lang', 'en');
    bad(/--index is not an option of chunks/, 'chunks', '--index', 'i.json');
    bad(/--max-chars is not an option of query/, 'query', 'x', '--max-chars', '500');
    bad(/--max-chars is not an option of index/, 'index', '--out', 'i.json', '--max-chars', '500');
    bad(/--max-chars needs a whole number of 1 or more/, 'chunks', '--max-chars', '0');
    bad(/--max-chars needs a whole number of 1 or more/, 'chunks', '--max-chars', '1.5');
    bad(/--max-chars given more than once/, 'chunks', '--max-chars', '5', '--max-chars', '6');
    bad(/unexpected argument "x"; chunks takes only options/, 'chunks', 'x');
  });

  it('refuses a saved index together with options that say where to read the project', () => {
    bad(/--map and --index together/, 'query', 'x', '--index', 'i.json', '--map', 'a.ditamap');
    bad(/--root and --index together/, 'query', 'x', '--index', 'i.json', '--root', '.');
  });
});
