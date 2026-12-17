// The text feed of a project: every topic the maps reach, resolved against that map's keys, as text blocks.
//
// Each map of the run is crawled on its own, so that a map with a DITAVAL of its own gets its own content, and a
// topic is read in the key space of the map that publishes it. A topic that two maps publish is read twice; a
// block that comes out the same both times is reported once, and one that differs (a key that means another word
// in the other map) is reported for both.

import { extname } from 'node:path';
import { buildKeyMapFromMap, parseDita, preprocessEntities, resolveTopicXml, setReadRoots } from '@dita-viewer/core';
import { crawlProject } from './crawl';
import { extractBlocks, type TextBlock } from './extract';
import { byCode } from './order';
import { reportPath } from 'dita-project';
import { rootNote } from './rootNote';
import type { Scope } from './scope';

export interface FeedOptions {
  /** The language of text that no `@xml:lang` of the topic or its map covers. */
  lang?: string;
}

/** A block as it is reported: the file is relative to the root and written with "/". */
export interface FeedRecord extends Omit<TextBlock, 'file'> {
  file: string;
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

export async function buildFeed(scope: Scope, options: FeedOptions = {}): Promise<Feed> {
  const records: FeedRecord[] = [];
  const skipped: string[] = [];
  const unresolved = new Set<string>();
  const seen = new Set<string>();
  const topicFiles = new Set<string>();
  const refused = new Set<string>();

  for (const entry of scope.entries) {
    const { crawl, host, filter, refused: left } = await crawlProject({ ...scope, entries: [entry] });
    for (const path of left) refused.add(path);

    let language: string | null = options.lang ?? null;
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
        keyMap = buildKeyMapFromMap(entry.map);
      } catch (err) {
        skipped.push(`${reportPath(scope.root, entry.map)}: its keys cannot be read (${err instanceof Error ? err.message : String(err)}), so no topic of it is read`);
        continue;
      }

      // The files the crawl opened, not `crawl.topics`: a topic that does not parse is a finding there and not a
      // topic, and a feed that left it out would look complete.
      const maps = new Set([...crawl.rootMaps, ...[...crawl.maps].map((p) => crawl.visited.get(p) ?? p)]);
      const topics = [...new Set(crawl.visited.values())].filter((p) => TOPIC_EXTENSIONS.has(extname(p).toLowerCase()) && !maps.has(p)).sort(byCode);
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

        const resolved = resolveTopicXml({ xml, docFile: topic, keyMap });
        if (resolved.root === undefined) {
          skipped.push(`${rel}: ${resolved.error ?? 'cannot be parsed'}`);
          continue;
        }
        topicFiles.add(topic);
        for (const ref of resolved.unresolved) {
          unresolved.add(`${reportPath(scope.root, ref.file)}:${ref.line}: ${ref.kind} "${ref.value}" filled in nothing (${ref.reason})`);
        }
        for (const block of extractBlocks(resolved.root, { defaultLang: language, filter })) {
          const record: FeedRecord = { ...block, file: reportPath(scope.root, block.file) };
          const key = JSON.stringify(record);
          if (seen.has(key)) continue;
          seen.add(key);
          records.push(record);
        }
      }
    } finally {
      setReadRoots(undefined);
    }
  }
  // Each map was read on its own, so the records are in the order of the maps first. The feed is promised in the order
  // of the paths; the sort is stable, so the text of one file stays in the order it is written in.
  records.sort((a, b) => byCode(a.file, b.file));
  return { records, topics: topicFiles.size, skipped, unresolved: [...unresolved].sort(byCode), notes: rootNote(scope, [...refused]) };
}

/** The feed as JSON Lines: one record per line, with a line feed after the last. Empty for a feed without records. */
export const formatFeed = (records: readonly FeedRecord[]): string => records.map((r) => `${JSON.stringify(r)}\n`).join('');

/** What the first line of every feed says it is. `version` goes up when a frozen field (see the README) changes. */
export const FEED_FORMAT = 'dita-text';
export const FEED_VERSION = 1;
const META_LINE = `${JSON.stringify({ format: FEED_FORMAT, version: FEED_VERSION })}\n`;

/** A feed as it is written out: the meta record, then the records. The meta line is there for a feed without records too. */
export const formatFeedFile = (records: readonly FeedRecord[]): string => META_LINE + formatFeed(records);
