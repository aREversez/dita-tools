// The navigation paths of a map: for every topic it publishes, the titles from the map down to the topic, one path for
// each place the topic is reached. A topic may be referenced more than once in one map, and a map may reference another
// (`mapref`), so the result is a list per topic and never one path. Pure of core's crawl: the map is read through the
// host that the crawl used, with the same DITAVAL filter and the keys of the map.

import {
  decodeHrefPart,
  extractText,
  getDisplayNameInfo,
  getMapTitleText,
  parseDita,
  parseDitamap,
  preprocessEntities,
  type AnalysisHost,
  type DitavalFilter,
  type DitaNode,
} from '@dita-viewer/core';

/** A key definition as the crawl records it: the target is the absolute file the key points at. */
export interface KeyTarget {
  key: string;
  qualified?: readonly string[];
  target?: string;
}

const URL_RE = /^[a-z][a-z0-9+.-]*:/i;
const MAP_EXT = /\.(ditamap|bookmap)$/i;

const withoutBom = (text: string): string => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** The key a topic path is looked up by in the paths of a map: absolute, and lower-cased where paths are not case-sensitive. */
export function pathKeyOf(host: AnalysisHost, path: string): string {
  const resolved = host.path.resolve(path);
  return host.path.caseSensitive ? resolved : resolved.toLowerCase();
}

/** The title of a topic's root node, from its `topic/title` child, with the keys of the map filled in. */
export function topicTitleOf(root: DitaNode, resolveKey?: (key: string) => string | undefined): string {
  const title = root.children.find((c) => c.type === 'element' && (c.baseType === 'topic/title' || c.tagName === 'title'));
  return title === undefined ? '' : clean(extractText(title, resolveKey));
}

function mapTitle(root: DitaNode, resolveKey: (key: string) => string | undefined): string {
  const own = clean(getMapTitleText(root, resolveKey) ?? '');
  if (own !== '') return own;
  const attr = root.attributes?.title ?? root.attributes?.navtitle;
  if (attr !== undefined && clean(attr) !== '') return clean(attr);
  const info = getDisplayNameInfo(root, resolveKey, { keywords: false });
  return info.explicit ? clean(info.text) : '';
}

/**
 * The paths of every topic the map publishes, keyed by the topic's absolute path (lower-cased where the host's paths
 * are not case-sensitive). A path starts with the map's own title when it has one, then each `topichead` or `topicref`
 * label (the topic's title when the reference gives none); a `mapref` is followed, and a topic referenced several
 * times has several paths. `filter` leaves out the branches a DITAVAL excludes, and a `processing-role` of
 * `resource-only` adds no level, as it publishes nothing.
 */
export async function navigationPaths(
  mapFile: string,
  host: AnalysisHost,
  filter: DitavalFilter | undefined,
  keyMap: Map<string, string>,
  keyDefs: readonly KeyTarget[],
  knownTitles?: ReadonlyMap<string, string>,
): Promise<Map<string, string[][]>> {
  const resolveKey = (key: string): string | undefined => keyMap.get(key);
  const keyOf = (path: string): string => pathKeyOf(host, path);
  const keyTargets = new Map<string, string>();
  for (const def of keyDefs) {
    if (def.target === undefined) continue;
    const target = host.path.resolve(def.target);
    for (const name of [def.key, ...(def.qualified ?? [])]) if (!keyTargets.has(name)) keyTargets.set(name, target);
  }

  const paths = new Map<string, string[][]>();
  const add = (file: string, path: readonly string[]): void => {
    if (path.length === 0) return;
    const key = keyOf(file);
    const found = paths.get(key) ?? [];
    if (!found.some((p) => p.length === path.length && p.every((s, i) => s === path[i]))) found.push([...path]);
    paths.set(key, found);
  };
  const topicTitles = new Map<string, string>();
  const titleOfTopic = async (file: string): Promise<string> => {
    const key = keyOf(file);
    const known = knownTitles?.get(key) ?? topicTitles.get(key);
    if (known !== undefined) return known;
    let title = '';
    try {
      const parsed = parseDita(preprocessEntities(withoutBom(await host.readFile(file))));
      title = topicTitleOf(parsed.root, resolveKey);
    } catch {
      // the crawl reports a topic that cannot be read; it has no path title here
    }
    topicTitles.set(key, title);
    return title;
  };

  const readMap = async (file: string): Promise<DitaNode | undefined> => {
    try {
      return parseDitamap(preprocessEntities(withoutBom(await host.readFile(file)))).root;
    } catch {
      return undefined;
    }
  };

  const hrefTarget = (file: string, attributes: Record<string, string>): string | undefined => {
    const scope = attributes.scope;
    if (scope === 'external' || scope === 'peer') return undefined;
    const keyref = attributes.keyref?.trim();
    if (keyref !== undefined && keyref !== '') {
      const target = keyTargets.get(keyref.split('/')[0]);
      if (target !== undefined) return target;
    }
    const href = attributes.href;
    if (href === undefined || href === '') return undefined;
    if (URL_RE.test(href)) return undefined;
    const pathPart = href.split('#')[0];
    if (pathPart === '') return undefined;
    return host.path.resolve(host.path.dirname(file), decodeHrefPart(pathPart));
  };

  const isMapTarget = (node: DitaNode, target: string): boolean => {
    const attributes = node.attributes ?? {};
    return (
      node.baseType === 'map/mapref' ||
      attributes.format === 'ditamap' ||
      MAP_EXT.test(target) ||
      /\bmap\/mapref\b/.test(attributes.class ?? '')
    );
  };

  const walkNode = async (node: DitaNode, file: string, parent: readonly string[], chain: readonly string[], resourceOnly: boolean): Promise<void> => {
    if (node.type !== 'element') return;
    const attributes = node.attributes ?? {};
    if (filter?.excludes(attributes) === true) return;
    const isNav = ['map/topicref', 'map/topichead', 'map/topicgroup', 'map/mapref'].includes(node.baseType ?? '');
    if (!isNav) return;
    const role = attributes['processing-role'];
    const ownResourceOnly = role === 'normal' ? false : role === 'resource-only' ? true : resourceOnly;
    const target = hrefTarget(file, attributes);
    const info = getDisplayNameInfo(node, resolveKey, { keywords: false });
    const given = info.explicit ? clean(info.text) : '';
    const childPath = (label: string): string[] => (!ownResourceOnly && label !== '' ? [...parent, label] : [...parent]);

    if (target !== undefined && isMapTarget(node, target)) {
      const path = childPath(given);
      await walkMap(target, path, chain, given === '');
      return;
    }

    let path: string[];
    if (target !== undefined) {
      const label = given !== '' ? given : await titleOfTopic(target);
      path = childPath(label);
      if (!ownResourceOnly) add(target, path);
    } else {
      path = childPath(given);
    }
    for (const child of node.children) await walkNode(child, file, path, chain, ownResourceOnly);
  };

  const walkMap = async (file: string, inherited: readonly string[], chain: readonly string[], includeTitle: boolean): Promise<void> => {
    const key = keyOf(file);
    if (chain.includes(key)) return;
    const root = await readMap(file);
    if (root === undefined) return;
    const path = [...inherited];
    if (includeTitle) {
      const title = mapTitle(root, resolveKey);
      if (title !== '' && path[path.length - 1] !== title) path.push(title);
    }
    const nextChain = [...chain, key];
    for (const child of root.children) await walkNode(child, file, path, nextChain, false);
  };

  await walkMap(mapFile, [], [], true);
  return paths;
}
