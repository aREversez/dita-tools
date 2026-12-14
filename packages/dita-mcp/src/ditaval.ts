// A DITAVAL file in the shape `crawlMaps` takes. Reading the file with `parseDitaval` first is what rejects a
// file that is not well-formed, which the crawl filter alone would let through as "excludes nothing". Do not
// build the crawl filter by handing every attribute of an element to `isExcluded`: under a file that excludes
// by default, `href` and `format` would count as profiling values and the crawl would drop nearly every
// reference.
//
// Same code as packages/dita-check/src/ditaval.ts; see root.ts on why it is copied.

import { readFileSync } from 'node:fs';
import { parseDita, parseDitaval, parseDitavalFilter, preprocessEntities, type DitavalFilter } from '@dita-viewer/core';

/** The DITAVAL at `file` as the crawl's filter. Throws, naming the file, when it cannot be read, parsed or is not a DITAVAL. */
export function readCrawlFilter(file: string): DitavalFilter {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    throw new Error(`${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  const parsed = parseDitaval(text);
  if (parsed.error) throw new Error(`${file}: ${parsed.error}`);
  // parseDitaval reads any well-formed XML as "no rules", so a map named here by mistake would filter nothing.
  let rootName: string | undefined;
  try {
    rootName = parseDita(preprocessEntities(text)).root.tagName;
  } catch (err) {
    throw new Error(`${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (rootName !== 'val') throw new Error(`${file}: not a DITAVAL file (its root element is <${rootName}>)`);
  return parseDitavalFilter(text);
}
