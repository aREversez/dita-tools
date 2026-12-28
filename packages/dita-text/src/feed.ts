// The text feed of a project: every topic the maps reach, resolved against that map's keys, as text blocks.
//
// Each map of the run is crawled on its own, so that a map with a DITAVAL of its own gets its own content, and a
// topic is read in the key space of the map that publishes it. A topic that two maps publish is read twice; a
// block that comes out the same both times is reported once, and one that differs (a key that means another word
// in the other map) is reported for both.

import { extname } from 'node:path';
import { buildKeyMapFromMap, parseDita, preprocessEntities, resolveTopicXml, setReadRoots, type DitavalFilter, type ResolvedNode } from '@dita-viewer/core';
import { anchorKeyOf, isTopicNode, navigationPaths, pathKeyOf, topicTitleOf, type NavPath } from './breadcrumb';
import { crawlProject } from './crawl';
import { extractBlocks, type TextBlock } from './extract';
import { byCode } from './order';
import { decodedWithoutLoss, reportPath } from 'dita-project';
import { rootNote } from './rootNote';
import type { Scope } from './scope';

export interface FeedOptions {
  /** The language of text that no `@xml:lang` of the topic or its map covers. */
  lang?: string;
  /**
   * `keep` (the default): code-like inline elements (`codeph`, `filepath`, `cmdname`, `varname`, `apiname`, `option`)
   * are part of the sentence. `omit`: they are left out, as code blocks are, for a term check that would otherwise
   * read a file name, command name or option name as prose. The feed's default does not change.
   */
  inlineCode?: 'keep' | 'omit';
}

/** A block as it is reported: the file is relative to the root and written with "/". */
export interface FeedRecord extends Omit<TextBlock, 'file'> {
  file: string;
  /**
   * `true` on a block kept from a second or later reading of its topic, when its text differs from the first reading
   * (a key that means another word in that map); absent on the first reading.
   */
  copy?: true;
}

export interface Feed {
  records: FeedRecord[];
  /** How many topic files were read. */
  topics: number;
  /** Topics that were not read, and why. The feed is incomplete when this is not empty. */
  skipped: string[];
  /** References that filled in nothing, so some text may be missing from the block that holds them. */
  unresolved: string[];
  /** Why the feed may lack text without a topic that was skipped: a root that was only guessed. Empty when there is none. */
  notes: string[];
}

/** The files that can be topics; the maps among them are told apart by the crawl. */
const TOPIC_EXTENSIONS = new Set(['.dita', '.xml']);

const withoutBom = (text: string): string => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

/** The `@xml:lang` of a map, which topics without one inherit; null when it has none or the map cannot be read. */
function mapLang(text: string): string | null {
  try {
    const lang = parseDita(preprocessEntities(text)).root.attributes?.['xml:lang'];
    return lang === undefined || lang === '' ? null : lang;
  } catch {
    return null;
  }
}

const refKey = (file: string, line: number, kind: string, value: string): string => JSON.stringify([file, line, kind, value]);

/**
 * The references written only inside elements the DITAVAL excludes. Their text is in nothing that is made of the
 * topic, so one that filled in nothing is not missing text: a key that only the excluded product defines is the
 * ordinary case. A reference that a kept element writes too, on the same line, is not in the set.
 */
function excludedRefs(root: ResolvedNode, filter: DitavalFilter): Set<string> {
  const excluded = new Set<string>();
  const kept = new Set<string>();
  const walk = (node: ResolvedNode, inExcluded: boolean): void => {
    if (node.type !== 'element') return;
    const out = inExcluded || filter.excludes(node.attributes ?? {});
    for (const kind of ['conref', 'conkeyref', 'keyref']) {
      const value = node.attributes?.[kind];
      if (value !== undefined) (out ? excluded : kept).add(refKey(node.file, node.sourceRange.startLine + 1, kind, value));
    }
    for (const child of node.children) walk(child, out);
  };
  walk(root, false);
  for (const key of kept) excluded.delete(key);
  return excluded;
}

/** One resolved topic of one map of the run, as `readTopics` hands it over. */
export interface ReadTopic {
  /** The map of the run whose crawl reached the topic: absolute. */
  map: string;
  /** Absolute. */
  file: string;
  root: ResolvedNode;
  /** The language of text that no `@xml:lang` covers: the map's, else the run's. */
  language: string | null;
  /** The DITAVAL of the run, as the crawl applied it. */
  filter?: DitavalFilter;
  /** False for a file the map reaches only to reuse from it (a conref, a resource-only reference): no reader gets it as a topic. */
  published: boolean;
  /** Where the key of a `keyref` is defined, when the run asked for it (`keySources`). */
  keyAt?: (keyref: string) => { file: string; line: number } | undefined;
}

/** What `readTopics` says of the run: the parts of a `Feed` that do not depend on what is made of the text. */
export type ReadReport = Pick<Feed, 'topics' | 'skipped' | 'unresolved' | 'notes'>;

/**
 * Crawls each map of the scope on its own and resolves every topic it reaches, in the order of the paths within the map.
 * Both the feed and the search blocks are made of this, so they read the same files in the same keys and under the same
 * DITAVAL. `visit` is called once per topic and map.
 */
export interface ReadNavigation {
  /** Filled with each topic's title, so that a path needs no second read of a topic. */
  titles: Map<string, string>;
  /** Given the navigation paths of one map, keyed by the topic's path relative to the root. */
  onMap: (mapFile: string, byTopic: Map<string, NavPath[]>) => void;
}

export async function readTopics(
  scope: Scope,
  lang: string | null,
  visit: (topic: ReadTopic) => void,
  { keySources = false, navigation }: { keySources?: boolean; navigation?: ReadNavigation } = {},
): Promise<ReadReport> {
  const skipped: string[] = [];
  const unresolved = new Set<string>();
  const topicFiles = new Set<string>();
  const refused = new Set<string>();

  for (const entry of scope.entries) {
    const { crawl, host, filter, refused: left } = await crawlProject({ ...scope, entries: [entry] });
    for (const path of left) refused.add(path);

    let keyAt: ReadTopic['keyAt'];
    if (keySources) {
      const sources = new Map<string, { file: string; line: number }>();
      // In document order, and the first definition of a name wins, as in the key map.
      for (const def of crawl.keyDefs) {
        for (const name of def.qualified) {
          if (!sources.has(name)) sources.set(name, { file: def.file, line: def.line });
        }
      }
      keyAt = (keyref) => sources.get(keyref.trim().split('/')[0]);
    }

    let language: string | null = lang;
    try {
      language = mapLang(withoutBom(await host.readFile(entry.map))) ?? language;
    } catch {
      // The crawl read this map; a read that fails now leaves the language to the run's.
    }

    // The read roots of core are process-wide state; they hold for the keys and for every conref of the entry.
    setReadRoots([scope.root]);
    try {
      let keyMap: Map<string, string>;
      try {
        keyMap = buildKeyMapFromMap(entry.map, { filter });
      } catch (err) {
        skipped.push(`${reportPath(scope.root, entry.map)}: its keys cannot be read (${err instanceof Error ? err.message : String(err)}), so no topic of it is read`);
        continue;
      }

      // The files the crawl opened, not `crawl.topics`: a topic that does not parse is a finding there and not a
      // topic, and a feed that left it out would look complete.
      const maps = new Set([...crawl.rootMaps, ...[...crawl.maps].map((p) => crawl.visited.get(p) ?? p)]);
      const topics = [...new Set(crawl.visited.values())].filter((p) => TOPIC_EXTENSIONS.has(extname(p).toLowerCase()) && !maps.has(p)).sort(byCode);
      // A reference that publishes: any but a conref or a resource-only one. A file that only refers to itself does not count.
      const published = new Set(crawl.refs.filter((r) => r.kind !== 'conref' && !r.resourceOnly && !r.remote && r.target !== undefined && r.target !== r.file).map((r) => r.target));
      for (const topic of topics) {
        const rel = reportPath(scope.root, topic);
        let xml: string;
        try {
          if (!(await host.exists(topic))) continue; // a reference to a missing file is dita-check's finding, not text
          xml = withoutBom(await host.readFile(topic));
        } catch (err) {
          skipped.push(`${rel}: cannot be read (${err instanceof Error ? err.message : String(err)})`);
          continue;
        }
        // A topic that is not UTF-8 (GBK, UTF-16) reads as U+FFFD in place of its text; a feed made of that would
        // hold the replacement characters as if they were the words, and look complete.
        if (!decodedWithoutLoss(xml, topic)) {
          skipped.push(`${rel}: is not valid UTF-8 (a GBK or UTF-16 file, perhaps), so its text is not read`);
          continue;
        }

        const resolved = resolveTopicXml({ xml, docFile: topic, keyMap });
        if (resolved.root === undefined) {
          skipped.push(`${rel}: ${resolved.error ?? 'cannot be parsed'}`);
          continue;
        }
        topicFiles.add(topic);
        const keyText = (key: string): string | undefined => keyMap.get(key);
        if (navigation !== undefined) {
          const fileKey = pathKeyOf(host, topic);
          navigation.titles.set(fileKey, topicTitleOf(resolved.root, keyText));
          const noteTitles = (node: ResolvedNode): void => {
            const id = node.attributes?.id;
            if (isTopicNode(node) && id !== undefined) navigation.titles.set(anchorKeyOf(fileKey, id), topicTitleOf(node, keyText));
            for (const child of node.children) noteTitles(child);
          };
          noteTitles(resolved.root);
        }
        const hidden = filter === undefined ? undefined : excludedRefs(resolved.root, filter);
        for (const ref of resolved.unresolved) {
          if (hidden?.has(refKey(ref.file, ref.line, ref.kind, ref.value))) continue;
          unresolved.add(`${reportPath(scope.root, ref.file)}:${ref.line}: ${ref.kind} "${ref.value}" filled in nothing (${ref.reason})`);
        }
        visit({
          map: entry.map,
          file: topic,
          root: resolved.root,
          language,
          filter,
          published: published.has(topic),
          keyAt,
        });
      }
      if (navigation !== undefined) {
        const paths = await navigationPaths(entry.map, host, filter, keyMap, crawl.keyDefs, navigation.titles);
        const byTopic = new Map<string, NavPath[]>();
        for (const topic of topics) {
          const found = paths.get(pathKeyOf(host, topic));
          if (found !== undefined) byTopic.set(reportPath(scope.root, topic), found);
        }
        navigation.onMap(entry.map, byTopic);
      }
    } finally {
      setReadRoots(undefined);
    }
  }
  return { topics: topicFiles.size, skipped, unresolved: [...unresolved].sort(byCode), notes: rootNote(scope, [...refused]) };
}

export async function buildFeed(scope: Scope, options: FeedOptions = {}): Promise<Feed> {
  const records: FeedRecord[] = [];
  const seen = new Set<string>();
  const readings = new Map<string, number>();
  const report = await readTopics(scope, options.lang ?? null, ({ root, language, filter, file }) => {
    const reading = (readings.get(file) ?? 0) + 1;
    readings.set(file, reading);
    for (const block of extractBlocks(root, { defaultLang: language, filter, ...(options.inlineCode === undefined ? {} : { inlineCode: options.inlineCode }) })) {
      const record: FeedRecord = { ...block, file: reportPath(scope.root, block.file) };
      const key = JSON.stringify(record);
      if (seen.has(key)) continue;
      seen.add(key);
      records.push(reading === 1 ? record : { ...record, copy: true });
    }
  });
  // Each map was read on its own, so the records are in the order of the maps first. The feed is promised in the order
  // of the paths; the sort is stable, so the text of one file stays in the order it is written in.
  records.sort((a, b) => byCode(a.file, b.file));
  return { records, ...report };
}

/** The feed as JSON Lines: one record per line, with a line feed after the last. Empty for a feed without records. */
export const formatFeed = (records: readonly FeedRecord[]): string => records.map((r) => `${JSON.stringify(r)}\n`).join('');

/** What the first line of every feed says it is. `version` goes up when a frozen field (see the README) changes. */
export const FEED_FORMAT = 'dita-text';
export const FEED_VERSION = 1;
const META_LINE = `${JSON.stringify({ format: FEED_FORMAT, version: FEED_VERSION })}\n`;

/** A feed as it is written out: the meta record, then the records. The meta line is there for a feed without records too. */
export const formatFeedFile = (records: readonly FeedRecord[]): string => META_LINE + formatFeed(records);
