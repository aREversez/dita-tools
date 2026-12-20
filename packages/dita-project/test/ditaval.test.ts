import * as assert from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readCrawlFilter } from '../src/ditaval';

describe('readCrawlFilter', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'dita-project-val-'));
  });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  const write = (name: string, text: string): string => {
    const file = join(tmp, name);
    writeFileSync(file, text);
    return file;
  };

  it('reads the rules of a DITAVAL into the filter of a crawl', () => {
    const filter = readCrawlFilter(write('a.ditaval', '<val><prop att="audience" val="admin" action="exclude"/></val>'));
    assert.strictEqual(filter.excludes({ audience: 'admin' }), true);
    assert.strictEqual(filter.excludes({ audience: 'user' }), false);
  });

  it('does not treat href and format as profiling values under a file that excludes by default', () => {
    const filter = readCrawlFilter(write('d.ditaval', '<val><prop action="exclude"/><prop att="audience" val="user" action="include"/></val>'));
    assert.strictEqual(filter.excludes({ audience: 'user' }), false);
    assert.strictEqual(filter.excludes({ audience: 'admin' }), true);
    assert.strictEqual(filter.excludes({ href: 'a.dita', format: 'dita' }), false);
  });

  it('accepts a byte order mark, an XML declaration and a comment before the root', () => {
    readCrawlFilter(write('bom.ditaval', '\uFEFF<?xml version="1.0"?><!-- rules --><val/>'));
  });

  it('refuses a map named by mistake, and says what its root is', () => {
    const file = write('m.ditaval', '<map/>');
    assert.throws(() => readCrawlFilter(file), (err: Error) => err.message.startsWith(file) && /not a DITAVAL file.*<map>/.test(err.message));
  });

  it('refuses a file that is not well-formed, naming the file', () => {
    const file = write('bad.ditaval', '<val><prop');
    assert.throws(() => readCrawlFilter(file), (err: Error) => err.message.startsWith(file));
  });

  it('refuses an empty file and a file that is not XML', () => {
    assert.throws(() => readCrawlFilter(write('empty.ditaval', '')), /empty\.ditaval/);
    assert.throws(() => readCrawlFilter(write('text.ditaval', 'hello')), /text\.ditaval/);
  });

  it('names the file that is missing, and the folder that is not a file', () => {
    const missing = join(tmp, 'nope.ditaval');
    assert.throws(() => readCrawlFilter(missing), (err: Error) => err.message.startsWith(missing) && /ENOENT/.test(err.message));
    assert.throws(() => readCrawlFilter(tmp), (err: Error) => err.message.startsWith(tmp) && /EISDIR/.test(err.message));
  });

  it('does not follow an external entity', () => {
    const outside = write('secret.txt', 'SECRET');
    const file = write('x.ditaval', `<!DOCTYPE val [<!ENTITY x SYSTEM "file://${outside}">]><val>&x;</val>`);
    assert.throws(() => readCrawlFilter(file), (err: Error) => !err.message.includes('SECRET'));
  });
});
