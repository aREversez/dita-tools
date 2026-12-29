// Reading a term file from disk. Apart from terminology.ts, which stays free of the file system for embedders.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseTerms, TermsError, type TermRule } from './terminology';

export function loadTerms(file: string): TermRule[] {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    throw new TermsError(`${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return parseTerms(text, resolve(file));
}
