// The `topicTitle` of an answer that comes from a crawl: the title as the publication of that crawl shows it
// (keys filled in, content references resolved, its DITAVAL applied; core does all of that), and the raw title of
// the one file (dita-project) where the crawl has none. An answer that no crawl stands behind (`unreferenced`)
// keeps the raw title.

import { resolve } from 'node:path';
import { setReadRoots } from '@dita-viewer/core';
import { titleAdder } from 'dita-project';
import { exclusive } from './exclusive';

/** A lookup of `makeCrawlTitleResolver`. One per crawl: another crawl can have another title for the same file. */
export type TitleOf = (absPath: string) => string | undefined;

/**
 * The items with `topicTitle`, as their last property, where the file they are about has a title. `titleOfFor`
 * gives the lookup of the crawl an item came from, or undefined for an item that came from none.
 *
 * The lookups read files inside core's read roots, which are process-wide, so they are set here for the time of
 * the lookups and cleared afterwards: do not call this between a `setReadRoots` of your own and its clearing.
 */
export function withTitles<T extends object>(
  root: string,
  items: readonly T[],
  fileOf: (item: T) => string | undefined,
  titleOfFor: (item: T) => TitleOf | undefined,
): Promise<Array<T & { topicTitle?: string }>> {
  return exclusive(async () => {
    const raw = titleAdder(root);
    setReadRoots([root]);
    try {
      return items.map((item): T & { topicTitle?: string } => {
        const file = fileOf(item);
        if (file === undefined) return item;
        const title = titleOfFor(item)?.(resolve(root, file));
        return title === undefined ? raw(item, file) : { ...item, topicTitle: title };
      });
    } finally {
      setReadRoots(undefined);
    }
  });
}
