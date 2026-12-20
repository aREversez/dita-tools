import * as assert from 'node:assert';
import { win32 } from 'node:path';
import { ancestorHolding } from '../src/fitRoot';

// Windows, as core's `isPathInside` reads it: a path on another drive comes back from `relative` as an absolute path.
const contains = (folder: string, path: string): boolean => {
  const rel = win32.relative(folder, path);
  return rel === '' || (rel !== '..' && !rel.startsWith('..\\') && !win32.isAbsolute(rel));
};

describe('ancestorHolding', () => {
  it('is the folder itself when it already holds the path', () => {
    assert.strictEqual(ancestorHolding('C:\\repo\\maps', 'C:\\repo\\maps\\a.dita', contains, win32.dirname), 'C:\\repo\\maps');
  });

  it('is the nearest folder above that holds the path', () => {
    assert.strictEqual(ancestorHolding('C:\\repo\\maps', 'C:\\repo\\topics\\a.dita', contains, win32.dirname), 'C:\\repo');
  });

  it('is undefined for a file on another drive, instead of climbing forever', () => {
    assert.strictEqual(ancestorHolding('C:\\repo\\maps', 'D:\\shared\\a.dita', contains, win32.dirname), undefined);
  });

  it('is undefined for a file on another share', () => {
    assert.strictEqual(ancestorHolding('\\\\srv\\one\\maps', '\\\\srv\\two\\a.dita', contains, win32.dirname), undefined);
  });
});
