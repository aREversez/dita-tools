import type { IndexBlock } from '../src/searchIndex';

/** A block with the fields a test does not care about filled in. */
export function block(text: string, over: Partial<IndexBlock> = {}): IndexBlock {
  return { file: 'a.dita', line: 1, element: 'p', kind: 'prose', lang: 'en', text, topic: { id: 't', title: 'Topic' }, section: [], map: 'guide.ditamap', ...over };
}
