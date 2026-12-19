// The blocks of a project, read by `dita-text`, made into an index. This is the one place the two packages meet.

import { buildBlocks, type Blocks, type BlocksOptions } from 'dita-text';
import type { Scope } from 'dita-text';
import { SearchIndex } from './searchIndex';

/** What `buildBlocks` reports besides the blocks, with the index made of them. */
export interface Built extends Pick<Blocks, 'topics' | 'skipped' | 'unresolved' | 'notes'> {
  index: SearchIndex;
}

/**
 * Reads the project `scope` names and indexes its text. `skipped` lists the topics a map reaches that could not be
 * read: the index lacks their text, so it is incomplete when the list is not empty.
 */
export async function buildSearchIndex(scope: Scope, options: BlocksOptions = {}): Promise<Built> {
  const { blocks, ...report } = await buildBlocks(scope, options);
  return { index: SearchIndex.build(blocks), ...report };
}
