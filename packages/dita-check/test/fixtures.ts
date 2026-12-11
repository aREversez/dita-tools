import { resolve } from 'node:path';

/** A path under packages/dita-check/fixtures, from either the source or the compiled test folder. */
export function fixture(...parts: string[]): string {
  return resolve(__dirname, '..', '..', 'fixtures', ...parts);
}
