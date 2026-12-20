// A DITA file is read as UTF-8 text. A file that is not UTF-8 (a GBK or Latin-1 topic from before the project moved to
// UTF-8, a UTF-16 file with its byte order mark) is still read: every byte that is not UTF-8 becomes U+FFFD. Reading
// is harmless, but what is made of that text is not: writing it back replaces the bytes for good, and a feed or an
// index built from it holds the replacement characters as if they were the text.

import { isUtf8 } from 'node:buffer';
import { readFileSync } from 'node:fs';

/**
 * Whether `text`, which was read from `file` as UTF-8, is exactly what the file holds. A byte that is not UTF-8 is
 * always read as U+FFFD, so text without one cannot have lost anything, and the file is read again only when the text
 * has one: a file that really contains U+FFFD, written as UTF-8, passes. A file that cannot be read again is not
 * vouched for.
 */
export function decodedWithoutLoss(text: string, file: string): boolean {
  if (!text.includes('\uFFFD')) return true;
  try {
    return isUtf8(readFileSync(file));
  } catch {
    return false;
  }
}
