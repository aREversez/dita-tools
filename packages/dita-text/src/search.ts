// The text of a project as a reader of the published topics meets it, for search: every block with where it appears,
// where it is written when that is somewhere else, and what it sits in (topic, sections, table or list).
//
// It is not the feed. The feed says each text once, where it is written, and leaves code out (see the README); search
// needs the opposite, so this is a second export that shares the crawl, the keys and the DITAVAL of the feed
// (`readTopics`) and the walker of `extractBlocks`, and does not touch what the feed reports.

import { reportPath } from 'dita-project';
import type { ResolvedNode } from '@dita-viewer/core';
import { isTopicNode, pathsTo, type NavPath, type TopicStep } from './breadcrumb';
import { extractBlocks, type BlockContext } from './extract';
import { readTopics, type Feed } from './feed';
import { byCode } from './order';
import type { Scope } from './scope';

/** What a block sits in, nearest first: a table, a simple table, a list, the steps of a task, a definition list. */
export type GroupKind = 'table' | 'simpletable' | 'list' | 'steps' | 'dl';

/**
 * A block of text for search. `file` and `line` are where the block appears: for reused text, the topic that reuses it
 * and the line of the element that does. Paths are relative to the root and written with "/".
 */
export interface SearchBlock {
  file: string;
  line: number;
  /** The tag as written. */
  element: string;
  id?: string;
  lang: string | null;
  /** `code` for a code block, whose line breaks stay in `text`; `prose` for the rest. */
  kind: 'prose' | 'code';
  text: string;
  keys?: string[];
  /** The nearest topic the block is in (a nested topic when it is in one). */
  topic: { id?: string; title: string };
  /** Titles of what encloses the block below the file's root, outermost first: outer topics, then sections and examples. Empty at the top of a body. */
  section: string[];
  /** How many of the first entries of `section` are titles of topics around this one; the rest are sections and examples. */
  outerTopics: number;
  /** The navigation paths of the map that reach the topic: titles from the map down to the topic, outermost first. One path for each place in the map that references the topic, or a topic around it; empty when no navigation element reaches it. */
  breadcrumbs: string[][];
  /** The nearest table, list, steps or definition list; `line` is its identity, counted as `line` is. */
  /** `item` tells the rows, list items, steps and definition entries of the group apart; absent for its title and the like. */
  group?: { kind: GroupKind; line: number; item?: number };
  /** Where the text is written, when that is not where it appears: the conref's source, else the definition of the first key. Absent for text written in place. */
  reuse?: { file: string; line: number };
  /** Where the words of each key are in `text` (offsets, end excluded) and where that key is defined. Absent without keys. */
  keyed?: { key: string; start: number; end: number; file: string; line: number }[];
  /** The root map of the run whose crawl reached the topic. A topic two maps publish is read once per map. */
  map: string;
}

export interface BlocksOptions {
  /** The language of text that no `@xml:lang` of the topic or its map covers. */
  lang?: string;
}

/** The parts of a `Feed` that do not depend on what is made of the text, with the blocks. */
export interface Blocks extends Pick<Feed, 'topics' | 'skipped' | 'unresolved' | 'notes'> {
  blocks: SearchBlock[];
}

const hasToken = (node: ResolvedNode, token: string): boolean => node.classTokens?.includes(token) ?? false;

/** The same reading of `@class` as the extractor's: written tokens when there are any, else the tag. */
function groupKind(node: ResolvedNode): GroupKind | undefined {
  if (hasToken(node, 'task/steps') || hasToken(node, 'task/steps-unordered')) return 'steps';
  if (node.classTokens === undefined && (node.tagName === 'steps' || node.tagName === 'steps-unordered')) return 'steps';
  switch (node.baseType) {
    case 'topic/table':
      return 'table';
    case 'topic/simpletable':
      return 'simpletable';
    case 'topic/ul':
    case 'topic/ol':
    case 'topic/sl':
      return 'list';
    case 'topic/dl':
      return 'dl';
    default:
      return undefined;
  }
}

const ITEMS = new Set(['topic/row', 'topic/strow', 'topic/sthead', 'topic/li', 'topic/sli', 'topic/dlentry', 'topic/dlhead']);

/** The line a group is at, as the line of a block is: the element that reuses it, when it was brought in. */
const lineOf = (node: ResolvedNode): number => (node.reusedAt ?? node.sourceRange).startLine + 1;

export async function buildBlocks(scope: Scope, options: BlocksOptions = {}): Promise<Blocks> {
  const blocks: SearchBlock[] = [];
  const rel = (path: string): string => reportPath(scope.root, path);
  const pathsByMap = new Map<string, Map<string, NavPath[]>>();
  const chains = new Map<SearchBlock, { chain: TopicStep[]; rootIsTopic: boolean }>();

  const report = await readTopics(scope, options.lang ?? null, ({ map, root, language, filter, published, keyAt }) => {
    // What is only reused from is met in the topics that reuse it; a block of its own would be a second hit no reader has.
    if (!published) return;
    const mapPath = rel(map);
    const titles = new Map<ResolvedNode, string>();
    // Numbered and not told by line: a table written on one line has every row on it.
    const items = new Map<ResolvedNode, number>();
    const titleOf = (node: ResolvedNode, c: BlockContext): string => {
      let title = titles.get(node);
      if (title === undefined) {
        const t = node.children.find(
          (child) => child.type === 'element' && (child.baseType === 'topic/title' || child.baseType === 'topic/glossterm'),
        );
        title = t === undefined ? '' : c.textOf(t);
        titles.set(node, title);
      }
      return title;
    };

    // The topics around each block, by the `topic` object `context` hands to it.
    const around = new WeakMap<SearchBlock['topic'], { chain: TopicStep[]; outerTopics: number }>();
    const found = extractBlocks(root, {
      defaultLang: language,
      filter,
      reused: 'include',
      code: 'include',
      keyAt,
      context: (c: BlockContext) => {
        let nearest = -1;
        c.ancestors.forEach((a, i) => {
          if (isTopicNode(a)) nearest = i;
        });
        const topicNode = c.ancestors[nearest];
        const section: string[] = [];
        const chain: TopicStep[] = [];
        let outerTopics = 0;
        c.ancestors.forEach((a) => {
          if (isTopicNode(a)) chain.push({ id: a.attributes?.id, title: titleOf(a, c) });
        });
        c.ancestors.forEach((a, i) => {
          if (i === nearest) return;
          if (!isTopicNode(a) && a.baseType !== 'topic/section' && a.baseType !== 'topic/example') return;
          const title = titleOf(a, c);
          if (title === '') return;
          section.push(title);
          if (isTopicNode(a)) outerTopics++;
        });
        let group: SearchBlock['group'];
        for (let i = c.ancestors.length - 1; i >= 0 && group === undefined; i--) {
          const kind = groupKind(c.ancestors[i]);
          if (kind === undefined) continue;
          group = { kind, line: lineOf(c.ancestors[i]) };
          const item = [...c.ancestors.slice(i + 1), c.node].find((a) => ITEMS.has(a.baseType ?? ''));
          if (item !== undefined) {
            if (!items.has(item)) items.set(item, items.size + 1);
            group.item = items.get(item);
          }
        }
        const keyed = c.keySpans.flatMap((span) => {
          const at = keyAt?.(span.key);
          return at === undefined ? [] : [{ ...span, file: rel(at.file), line: at.line }];
        });
        const topicId = topicNode?.attributes?.id;
        const topic = { ...(topicId === undefined || topicId === '' ? {} : { id: topicId }), title: topicNode === undefined ? '' : titleOf(topicNode, c) };
        around.set(topic, { chain, outerTopics });
        return {
          kind: c.kind,
          topic,
          section,
          ...(group === undefined ? {} : { group }),
          ...(c.reuse === undefined ? {} : { reuse: { file: rel(c.reuse.file), line: c.reuse.line } }),
          ...(keyed.length === 0 ? {} : { keyed }),
        };
      },
    });
    for (const b of found) {
      const at = around.get(b.topic);
      // Field order is the order of the output.
      const block: SearchBlock = {
        file: rel(b.file),
        line: b.line,
        element: b.element,
        ...(b.id === undefined ? {} : { id: b.id }),
        lang: b.lang,
        kind: b.kind,
        text: b.text,
        ...(b.keys === undefined ? {} : { keys: b.keys }),
        topic: b.topic,
        section: b.section,
        outerTopics: at?.outerTopics ?? 0,
        breadcrumbs: [],
        ...(b.group === undefined ? {} : { group: b.group }),
        ...(b.reuse === undefined ? {} : { reuse: b.reuse }),
        ...(b.keyed === undefined ? {} : { keyed: b.keyed }),
        map: mapPath,
      };
      blocks.push(block);
      chains.set(block, { chain: at?.chain ?? [], rootIsTopic: isTopicNode(root) });
    }
  }, {
    keySources: true,
    navigation: { titles: new Map(), onMap: (mapFile, byTopic) => pathsByMap.set(rel(mapFile), byTopic) },
  });
  // The breadcrumbs are read after the topics, from their titles, so no topic is parsed a second time.
  for (const b of blocks) {
    const paths = pathsByMap.get(b.map)?.get(b.file);
    const at = chains.get(b);
    if (paths !== undefined && at !== undefined) b.breadcrumbs = pathsTo(paths, at.chain, at.rootIsTopic);
  }
  // Maps were read one after the other; order by path, and the stable sort keeps a file's text in the order it appears.
  blocks.sort((a, b) => byCode(a.file, b.file));
  return { blocks, ...report };
}
