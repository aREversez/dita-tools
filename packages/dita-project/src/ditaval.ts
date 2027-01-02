// A DITAVAL file in the shape `crawlMaps` takes. The strict reading itself — well-formed XML with a `<val>` root,
// else an error naming the file — is core's `parseCheckDitaval`, the same one the editor's check run uses, so a
// file that is not a DITAVAL can never filter nothing in one product and fail in the other (core's CHECK-PARITY.md).

import { readFileSync } from 'node:fs';
import { parseCheckDitaval, type DitavalFilter } from '@dita-viewer/core';

/** The DITAVAL at `file` as the crawl's filter. Throws, naming the file, when it cannot be read, parsed or is not a DITAVAL. */
export function readCrawlFilter(file: string): DitavalFilter {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    throw new Error(`${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return parseCheckDitaval(text, file);
}
