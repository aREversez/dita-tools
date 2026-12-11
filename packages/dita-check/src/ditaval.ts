// A DITAVAL file in the two shapes the engine asks for. `check` needs the one `crawlMaps` takes; reading the
// file with `parseDitaval` first is what rejects a file that is not well-formed, which the crawl filter alone
// would let through as "excludes nothing". Do not build the crawl filter by handing every attribute of an
// element to `isExcluded`: under a file that excludes by default, `href` and `format` would count as
// profiling values and the crawl would drop nearly every reference.

import { readFileSync } from 'node:fs';
import { parseDitaval, parseDitavalFilter, type DitavalFilter } from '@dita-viewer/core';

/** The DITAVAL at `file` as the crawl's filter. Throws, naming the file, when it cannot be read or parsed. */
export function readCrawlFilter(file: string): DitavalFilter {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    throw new Error(`${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  const parsed = parseDitaval(text);
  if (parsed.error) throw new Error(`${file}: ${parsed.error}`);
  return parseDitavalFilter(text);
}
