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
  /** The key scopes the definition sits in, each as its names joined with `/`; `''` is the root scope. */
  scopeIds: readonly string[];
  target?: string;
  href?: string;
}

/** One place a topic file is referenced from. `anchor` is the id of the topic in the file, when the reference names one. */
export interface NavPath {
  path: string[];
  anchor?: string;
}

/** A topic around a block of text, as a path names it. */
export interface TopicStep {
  id?: string;
  title: string;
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

/** The key the title of one topic of a file is known by. */
export const anchorKeyOf = (fileKey: string, id: string): string => `${fileKey}#${id}`;

/**
 * The paths of a file, carried down to the topic a block sits in. `chain` is the topics around the block, outermost
 * first; `rootIsTopic` says the file's root is the first of them, and not a `<dita>` that only holds topics. A
 * reference that names a topic by id reaches that topic and the ones nested in it, and no other.
 */
export function pathsTo(found: readonly NavPath[], chain: readonly TopicStep[], rootIsTopic: boolean): string[][] {
  const out: string[][] = [];
  for (const { path, anchor } of found) {
    let at = rootIsTopic ? 0 : -1;
    if (anchor !== undefined) {
      at = chain.findIndex((step) => step.id === anchor);
      if (at < 0) continue;
    }
    const full = [...path, ...chain.slice(at + 1).map((step) => step.title).filter((title) => title !== '')];
    if (!out.some((have) => have.length === full.length && have.every((s, i) => s === full[i]))) out.push(full);
  }
  return out;
}

const names = (...values: (string | undefined)[]): string[] => [...new Set(values.flatMap((v) => (v ?? '').split(/\s+/).filter(Boolean)))];
const nest = (outer: readonly string[][], below: readonly string[]): string[][] =>
  below.length === 0 ? [...outer] : outer.flatMap((chain) => below.map((name) => [...chain, name]));

/** Whether a node is a topic: a topic, a glossary entry or a glossary group (their DTD class is `topic/topic`). */
export const isTopicNode = (node: { baseType?: string }): boolean =>
  node.baseType === 'topic/topic' || node.baseType === 'topic/glossentry' || node.baseType === 'topic/glossgroup';

/** The title of a topic's root node, from its `topic/title` child (a glossary entry's is `glossterm`), with the keys of the map filled in. */
export function topicTitleOf(root: DitaNode, resolveKey?: (key: string) => string | undefined): string {
  const title = root.children.find(
    (c) =>
      c.type === 'element' &&
      (c.baseType === 'topic/title' || c.baseType === 'topic/glossterm' || c.tagName === 'title' || c.tagName === 'glossterm'),
  );
  return title === undefined ? '' : clean(extractText(title, resolveKey));
}

/** The map tree without what the DITAVAL excludes, so a title reads only the branches the publication keeps. */
function keptByFilter(node: DitaNode, filter: DitavalFilter | undefined): DitaNode {
  if (filter === undefined) return node;
  const children: DitaNode[] = [];
  for (const child of node.children) {
    if (child.type === 'element' && filter.excludes(child.attributes ?? {}) === true) continue;
    children.push(child.type === 'element' ? keptByFilter(child, filter) : child);
  }
  return { ...node, children };
}

function mapTitle(root: DitaNode, resolveKey: (key: string) => string | undefined, filter: DitavalFilter | undefined): string {
  const own = clean(getMapTitleText(keptByFilter(root, filter), resolveKey) ?? '');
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
): Promise<Map<string, NavPath[]>> {
  const resolveKey = (key: string): string | undefined => keyMap.get(key);
  const keyOf = (path: string): string => pathKeyOf(host, path);
  const scopedDefs = new Map<string, KeyTarget>();
  for (const def of keyDefs) {
    for (const scope of def.scopeIds) {
      const at = `${scope}\u0000${def.key}`;
      if (!scopedDefs.has(at)) scopedDefs.set(at, def);
    }
  }
  // The precedence of core's `resolveKeyInScope`, which is not exported: the referencing scope first, then each
  // enclosing one; `a.k` is looked up below the scope the search starts from.
  const keyDefIn = (key: string, scopes: readonly string[][]): KeyTarget | undefined => {
    const parts = key.split('.');
    for (const chain of scopes) {
      for (let depth = chain.length; depth >= 0; depth--) {
        for (let j = 0; j < parts.length; j++) {
          const scope = [...chain.slice(0, depth), ...parts.slice(0, j)].join('/');
          const def = scopedDefs.get(`${scope}\u0000${parts.slice(j).join('.')}`);
          if (def !== undefined) return def;
        }
      }
    }
    return undefined;
  };

  const paths = new Map<string, NavPath[]>();
  const add = (file: string, path: readonly string[], anchor: string | undefined): void => {
    if (path.length === 0) return;
    const key = keyOf(file);
    const found = paths.get(key) ?? [];
    const same = (p: NavPath): boolean => p.anchor === anchor && p.path.length === path.length && p.path.every((s, i) => s === path[i]);
    if (!found.some(same)) found.push({ path: [...path], ...(anchor === undefined ? {} : { anchor }) });
    paths.set(key, found);
  };
  const topicTitles = new Map<string, string>();
  const titleOfTopic = async (file: string, anchor: string | undefined): Promise<string> => {
    const key = anchor === undefined ? keyOf(file) : anchorKeyOf(keyOf(file), anchor);
    const known = knownTitles?.get(key) ?? topicTitles.get(key);
    if (known !== undefined) return known;
    let title = '';
    try {
      const parsed = parseDita(preprocessEntities(withoutBom(await host.readFile(file))));
      const find = (node: DitaNode): DitaNode | undefined => {
        if (node.attributes?.id === anchor) return node;
        for (const child of node.children) {
          const hit = find(child);
          if (hit !== undefined) return hit;
        }
        return undefined;
      };
      const topic = anchor === undefined ? parsed.root : find(parsed.root);
      title = topic === undefined ? '' : topicTitleOf(topic, resolveKey);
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

  /** The topic id of `file.dita#topic/element`. */
  const anchorOf = (href: string | undefined): string | undefined => href?.split('#')[1]?.split('/')[0] || undefined;

  const hrefTarget = (file: string, attributes: Record<string, string>, scopes: readonly string[][]): { file: string; anchor?: string } | undefined => {
    const scope = attributes.scope;
    if (scope === 'external' || scope === 'peer') return undefined;
    const keyref = attributes.keyref?.trim();
    if (keyref !== undefined && keyref !== '') {
      const def = keyDefIn(keyref.split('/')[0], scopes);
      if (def?.target !== undefined) return { file: host.path.resolve(def.target), anchor: anchorOf(def.href) };
    }
    const href = attributes.href;
    if (href === undefined || href === '') return undefined;
    if (URL_RE.test(href)) return undefined;
    const pathPart = href.split('#')[0];
    if (pathPart === '') return undefined;
    return { file: host.path.resolve(host.path.dirname(file), decodeHrefPart(pathPart)), anchor: anchorOf(href) };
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

  const walkNode = async (
    node: DitaNode,
    file: string,
    parent: readonly string[],
    chain: readonly string[],
    resourceOnly: boolean,
    outerScopes: readonly string[][],
  ): Promise<void> => {
    if (node.type !== 'element') return;
    const attributes = node.attributes ?? {};
    if (filter?.excludes(attributes) === true) return;
    const isNav = ['map/topicref', 'map/topichead', 'map/topicgroup', 'map/mapref'].includes(node.baseType ?? '');
    if (!isNav) return;
    const role = attributes['processing-role'];
    const ownResourceOnly = role === 'normal' ? false : role === 'resource-only' ? true : resourceOnly;
    const scopes = nest(outerScopes, names(attributes.keyscope));
    const target = hrefTarget(file, attributes, scopes);
    const info = getDisplayNameInfo(node, resolveKey, { keywords: false });
    const given = info.explicit ? clean(info.text) : '';
    const childPath = (label: string): string[] => (!ownResourceOnly && label !== '' ? [...parent, label] : [...parent]);

    if (target !== undefined && isMapTarget(node, target.file)) {
      const path = childPath(given);
      await walkMap(target.file, path, chain, given === '', ownResourceOnly, outerScopes, attributes.keyscope);
      return;
    }

    let path: string[];
    if (target !== undefined) {
      const label = given !== '' ? given : await titleOfTopic(target.file, target.anchor);
      path = childPath(label);
      if (!ownResourceOnly) add(target.file, path, target.anchor);
    } else {
      path = childPath(given);
    }
    for (const child of node.children) await walkNode(child, file, path, chain, ownResourceOnly, scopes);
  };

  const walkMap = async (
    file: string,
    inherited: readonly string[],
    chain: readonly string[],
    includeTitle: boolean,
    resourceOnly: boolean,
    outerScopes: readonly string[][],
    refScope: string | undefined,
  ): Promise<void> => {
    const key = keyOf(file);
    if (chain.includes(key)) return;
    const root = await readMap(file);
    if (root === undefined) return;
    const path = [...inherited];
    if (includeTitle && !resourceOnly) {
      const title = mapTitle(root, resolveKey, filter);
      if (title !== '' && path[path.length - 1] !== title) path.push(title);
    }
    const nextChain = [...chain, key];
    // The root map's own keyscope names no scope; a referenced map's does, together with the one on the reference.
    const scopes = chain.length === 0 ? [...outerScopes] : nest(outerScopes, names(refScope, root.attributes?.keyscope));
    for (const child of root.children) await walkNode(child, file, path, nextChain, resourceOnly, scopes);
  };

  await walkMap(mapFile, [], [], true, false, [[]], undefined);
  return paths;
}
