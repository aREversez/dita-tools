// Checks that `dita-check` and `dita-mcp` add on top of core's completeness checks, and the filter that keeps a duplicate finding
// only when the two sides meet in one publication.
//
//  - A `@conkeyref` names a key and, after a slash, an element (or a topic and an element) in the topic the key
//    resolves to. Core checks the file behind the key exists and resolves the conref, but it does not look for the
//    address in the topic; a direct `@conref` with a wrong address is reported (`invalid-id-reference`). The same
//    finding is made here, from the crawl's key uses and the target file, so the two forms agree.
//  - `@longdescref` names a resource file. Core's crawl reads href/conref/data and leaves `@longdescref` out, so a
//    missing description file was reported by `dita-fix links` and not by `dita-check`. The files the crawl read are
//    scanned for it here, with the run's DITAVAL applied to the content it sits in.
//  - Topic ids and keys are checked for duplicates within a publication. A run of several maps crawls them together
//    (so a link to a topic another map lists is not "unreferenced"), but ids and keys only clash inside one
//    publication: an English map and its Chinese translation legitimately use the same topic ids and key names, and
//    two independent root maps have key spaces of their own. Core reports a duplicate over the whole crawl; here a
//    finding stays only when at least one root map of the run reaches two of the items.
//  - A map or topic that is not UTF-8 (a GBK file, say) parses when every byte that matters to XML is ASCII, so core
//    passes it, while dita-text, dita-search and dita-corpus leave its text out and dita-fix will not rewrite it. It
//    is reported here, as a warning: a file that declares its encoding is valid XML, and a build reads it.
//  - Two elements that `conref` (or `conkeyref`) each other leave both references empty; core's checks report
//    nothing for them, while dita-text warns `(cycle)`. The topics on a cycle of content references are resolved
//    here with core's own resolver, so the two tools name the same references.

import {
  buildKeyMapFromMap,
  collectRefEntries,
  decodeHrefPart,
  formatMessage,
  getKeyDefs,
  MESSAGE_TEMPLATES,
  offsetToLineCol,
  parseDita,
  preprocessEntities,
  resolveTopicXml,
  type AnalysisHost,
  type ConkeyrefTarget,
  type CrawlResult,
  type DitavalFilter,
  type Issue,
} from '@dita-viewer/core';

export const ENCODING_CATEGORY = 'non-utf8-file';
export const ENCODING_MESSAGE = 'File is not valid UTF-8 (a GBK or UTF-16 file, perhaps), so the other dita tools neither read its text nor rewrite it';
export const CONREF_CYCLE_CATEGORY = 'conref-cycle';

/** A finding with a message of its own rather than one of core's templates. */
export interface ConrefCycleIssue {
  file: string;
  line: number;
  severity: 'error';
  category: typeof CONREF_CYCLE_CATEGORY;
  message: string;
}

const REFERENCE_EXTENSIONS = /\.(dita|ditamap|bookmap|xml)$/i;

/** The key a path is compared by, as core compares paths: slashes, and case where the file system does. */
export function normPath(path: string, caseSensitive: boolean): string {
  const slashed = path.replace(/\\/g, '/');
  return caseSensitive ? slashed : slashed.toLowerCase();
}

const issueKey = (i: Issue): string => JSON.stringify([i.file, i.line, i.category, i.message]);
const unique = (issues: Issue[]): Issue[] => {
  const seen = new Map<string, Issue>();
  for (const i of issues) seen.set(issueKey(i), i);
  return [...seen.values()];
};

const missingResource = (file: string, line: number, value: string): Issue => {
  const msg = { code: 'ref.missingResource' as const, args: [value] };
  return { category: 'missing-resource', severity: 'error', file, line, msg, message: formatMessage(msg) };
};

const pathNotFound = (file: string, line: number, path: string): Issue => {
  const msg = { code: 'id.pathNotFound' as const, args: [path] };
  return { category: 'invalid-id-reference', severity: 'error', file, line, msg, message: formatMessage(msg) };
};

/** The fragment part after `#` of a key definition's href, if it has one. */
function hrefFragment(href: string): string | undefined {
  const at = href.indexOf('#');
  if (at < 0) return undefined;
  const part = href.slice(at + 1).split('/')[0];
  return part === '' || part === '.' ? undefined : part;
}

interface TopicIds {
  /** In document order: the root topic first, a nested topic where it is written. */
  topics: Array<{ id: string; line: number }>;
  /** topic id -> every element id written inside that topic, the topic's own id included. */
  elements: Map<string, Set<string>>;
  /** Elements the DITAVAL excluded, by topic id and element id. */
  excluded: Set<string>;
}

/** Topic ids and element ids of the files the crawl read, by normalized path. */
function idsByFile(crawl: CrawlResult, norm: (p: string) => string): Map<string, TopicIds> {
  const files = new Map<string, TopicIds>();
  const of = (file: string): TopicIds => {
    const k = norm(file);
    let entry = files.get(k);
    if (!entry) files.set(k, (entry = { topics: [], elements: new Map(), excluded: new Set() }));
    return entry;
  };
  for (const t of crawl.topicIds) {
    const entry = of(t.topicFile);
    entry.topics.push({ id: t.id, line: t.line });
    let ids = entry.elements.get(t.id);
    if (!ids) entry.elements.set(t.id, (ids = new Set()));
    ids.add(t.id);
  }
  for (const el of crawl.reusable) {
    if (el.topicId === undefined) continue;
    of(el.topicFile).elements.get(el.topicId)?.add(el.id);
  }
  for (const el of crawl.excludedElements) {
    if (el.topicId !== undefined) of(el.file).excluded.add(`${el.topicId}\u0000${el.id}`);
  }
  return files;
}

/**
 * A `@conkeyref`'s address after the key: the element (or topic and element) must exist in the topic the key
 * resolves to, as a direct `@conref` target must. A target file the crawl did not read as a topic is left to the
 * checks that report why.
 */
export function conkeyrefIssues(crawl: CrawlResult, caseSensitive: boolean): Issue[] {
  const norm = (p: string): string => normPath(p, caseSensitive);
  const files = idsByFile(crawl, norm);
  const targets = new Map<string, ConkeyrefTarget[]>();
  for (const t of crawl.conkeyrefTargets) {
    const key = `${norm(t.file)}\u0000${t.line}`;
    const list = targets.get(key);
    if (list) list.push(t);
    else targets.set(key, [t]);
  }

  const out: Issue[] = [];
  for (const shape of crawl.conrefShapes) {
    const raw = shape.conkeyref;
    if (raw === undefined) continue;
    const value = raw.trim();
    const slash = value.indexOf('/');
    if (slash < 0) continue;
    const suffix = value.slice(slash + 1);
    if (suffix === '') continue;
    const hits = targets.get(`${norm(shape.file)}\u0000${shape.line}`);
    if (hits === undefined) continue;
    for (const hit of hits) {
      if (!hit.dita) continue;
      const ids = files.get(norm(hit.target));
      if (ids === undefined || ids.topics.length === 0) continue;
      const fragment = hrefFragment(hit.href);
      // A key whose href names a topic id that the target does not declare is not this finding: the topic is
      // resolved by name here, and a wrong name is reported elsewhere (or is a key definition's own problem).
      const anchor = fragment === undefined ? ids.topics[0].id : ids.topics.some((t) => t.id === fragment) ? fragment : undefined;
      if (anchor === undefined) continue;
      // `key/topic/element` names the topic after the key as well: both spellings reach the same element.
      const segments = suffix.split('/');
      const namedTopic = segments.length > 1 && ids.topics.some((t) => t.id === segments[0]) ? segments[0] : undefined;
      const topicId = namedTopic ?? anchor;
      const path = namedTopic === undefined ? suffix : segments.slice(1).join('/');
      if (path === '') continue;
      const known = ids.elements.get(topicId);
      if (known === undefined) continue;
      if (path.includes('/')) {
        out.push(pathNotFound(shape.file, shape.line, `${topicId}/${path}`));
      } else if (!known.has(path)) {
        // An element the filter drops is not a missing one; content references into excluded content are core's
        // `filtered-reference` finding for links, and are left alone here.
        if (!ids.excluded.has(`${topicId}\u0000${path}`)) out.push(pathNotFound(shape.file, shape.line, `${topicId}/${path}`));
      }
    }
  }
  return unique(out);
}

const LOCAL_ABSOLUTE = /^([a-zA-Z]:[\\/]|\\\\|\/)/;
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** The local file a `@longdescref` value names, or undefined when it names no local file (URL, absolute, fragment). */
function localTargetOf(value: string, scope: string | undefined, fromFile: string, host: AnalysisHost): string | undefined {
  if (!value || scope === 'external' || scope === 'peer') return undefined;
  if (value.includes('&') || LOCAL_ABSOLUTE.test(value) || URL_SCHEME.test(value)) return undefined;
  const hash = value.indexOf('#');
  const filePart = hash < 0 ? value : value.slice(0, hash);
  if (filePart === '') return undefined;
  const decoded = decodeHrefPart(filePart);
  if (!decoded) return undefined;
  return host.path.resolve(host.path.dirname(fromFile), decoded);
}

/**
 * `@longdescref` values of the files the crawl read whose target is not there, reported as a missing resource. The
 * DITAVAL of the run leaves out the content it excludes, as it does for every other reference.
 */
export async function longdescrefIssues(
  crawl: CrawlResult,
  host: AnalysisHost,
  filter: DitavalFilter | undefined,
  /** Texts of the files that hold `longdescref`, collected while the crawl read them, by normalized path. */
  texts?: ReadonlyMap<string, string>,
): Promise<Issue[]> {
  const out: Issue[] = [];
  const norm = (p: string): string => normPath(p, host.path.caseSensitive);
  const files = [...new Set(crawl.visited.values())].filter((f) => REFERENCE_EXTENSIONS.test(f)).sort();
  // Both spellings DITA knows: the `@longdescref` attribute on an image or xref, and a `<longdescref href=…>`
  // element. The element's `href` is not a tag core's crawl knows, so both are read from the file here.
  const attr = new Set(['longdescref', 'href']);
  const isLongDesc = (e: { attr: string; tagName: string }): boolean => e.attr === 'longdescref' || e.tagName === 'longdescref';
  for (const file of files) {
    if (crawl.cancelled) break;
    let text: string | undefined;
    if (texts !== undefined) {
      text = texts.get(norm(file));
    } else {
      try {
        text = await host.readFile(file);
      } catch {
        continue; // a file that could not be read is core's finding, not this one
      }
    }
    if (text === undefined || !/longdescref/i.test(text)) continue;
    const entries = collectRefEntries(text, attr).filter(isLongDesc);
    if (entries.length === 0) continue;

    // Which occurrences a DITAVAL leaves out, paired by attr and value in document order, as dita-fix does.
    let excluded: boolean[] | undefined;
    if (filter !== undefined) {
      try {
        const doc = parseDita(preprocessEntities(text));
        if (doc?.root !== undefined) {
          const flags: Array<{ element: boolean; value: string; excluded: boolean }> = [];
          const visit = (node: typeof doc.root, parentExcluded: boolean): void => {
            const attrs = node.attributes;
            const here = parentExcluded || (attrs !== undefined && filter.excludes(attrs));
            if (attrs?.longdescref !== undefined) flags.push({ element: false, value: attrs.longdescref, excluded: here });
            if (node.tagName === 'longdescref' && attrs?.href !== undefined) flags.push({ element: true, value: attrs.href, excluded: here });
            for (const child of node.children ?? []) visit(child, here);
          };
          visit(doc.root, false);
          excluded = entries.map(() => false);
          let at = 0;
          for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            const element = entry.attr === 'href';
            for (let j = at; j < flags.length; j++) {
              if (flags[j].element === element && flags[j].value === entry.value) {
                excluded[i] = flags[j].excluded;
                at = j + 1;
                break;
              }
            }
          }
        }
      } catch {
        // A file that does not parse is reported by validation; its references are scanned unfiltered.
      }
    }

    for (let i = 0; i < entries.length; i++) {
      if (excluded?.[i] === true) continue;
      const entry = entries[i];
      const target = localTargetOf(entry.value, entry.scope, file, host);
      if (target === undefined) continue;
      if (await host.exists(target)) continue;
      out.push(missingResource(file, offsetToLineCol(text, entry.valueStart).line + 1, entry.value));
    }
  }
  return unique(out);
}

/** A root map index -> the normalized files its references reach, itself included. */
function reachability(crawl: CrawlResult, norm: (p: string) => string): Array<Set<string>> {
  const edges = new Map<string, Set<string>>();
  for (const ref of crawl.refs) {
    if (ref.target === undefined || ref.remote) continue;
    const from = norm(ref.file);
    let set = edges.get(from);
    if (set === undefined) edges.set(from, (set = new Set()));
    set.add(norm(ref.target));
  }
  return crawl.rootMaps.map((root) => {
    const seen = new Set<string>();
    const stack = [norm(root)];
    while (stack.length > 0) {
      const at = stack.pop() as string;
      if (seen.has(at)) continue;
      seen.add(at);
      for (const next of edges.get(at) ?? []) if (!seen.has(next)) stack.push(next);
    }
    return seen;
  });
}

/** An argument of a core message, matched back through the template rather than its wording. */
function messageArg(message: string, template: string, index: number): string | undefined {
  const pieces = template.split(/\{\d+\}/);
  const pattern = pieces.map((piece) => piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)');
  return message.match(new RegExp(`^${pattern}$`))?.[index + 1];
}

/**
 * Two findings of the pinned core that the DITA rules do not call for:
 *  - `conrefend` without `conref` on an element that uses `conkeyref`: DITA 1.3 lets either attribute name the
 *    first element of the range;
 *  - `link-key-without-target` for a key whose definition has an `href`: a web page or a mail address is the target.
 * A core that stops reporting them leaves this filter with nothing to remove.
 */
export function coreFalsePositiveFilter(crawl: CrawlResult, caseSensitive: boolean): (issues: readonly Issue[]) => Issue[] {
  const norm = (p: string): string => normPath(p, caseSensitive);
  const conkeyrefRanges = new Set<string>();
  for (const shape of crawl.conrefShapes) {
    if (shape.conrefend !== undefined && shape.conref === undefined && shape.conkeyref !== undefined) {
      conkeyrefRanges.add(`${norm(shape.file)}\u0000${shape.line}`);
    }
  }
  const defsByKey = new Map<string, Array<CrawlResult['keyDefs'][number]>>();
  for (const def of crawl.keyDefs) {
    for (const name of new Set([def.key, ...def.qualified])) {
      const list = defsByKey.get(name);
      if (list === undefined) defsByKey.set(name, [def]);
      else if (!list.includes(def)) list.push(def);
    }
  }
  const linksWithHref = new Set<string>();
  for (const use of crawl.keyLinksWithoutTarget) {
    const defs = defsByKey.get(use.key);
    if (defs !== undefined && defs.length > 0 && defs.every((def) => def.href !== undefined && def.href !== '' && def.keyref === undefined)) {
      linksWithHref.add(`${norm(use.file)}\u0000${use.line}\u0000${use.key}`);
    }
  }
  const endNoStart = MESSAGE_TEMPLATES['conref.endNoStart'];
  const linkNoTarget = MESSAGE_TEMPLATES['key.linkNoTarget'];
  return (issues) =>
    issues.filter((issue) => {
      if (issue.category === 'invalid-conref-form' && messageArg(issue.message, endNoStart, 0) !== undefined) {
        return !conkeyrefRanges.has(`${norm(issue.file)}\u0000${issue.line}`);
      }
      if (issue.category === 'link-key-without-target') {
        const key = messageArg(issue.message, linkNoTarget, 0);
        return key === undefined || !linksWithHref.has(`${norm(issue.file)}\u0000${issue.line}\u0000${key}`);
      }
      return true;
    });
}

/** Parse the key out of core's duplicate-key message, with the template of the message rather than its wording. */
function duplicateKeyOf(message: string): string | undefined {
  const template = MESSAGE_TEMPLATES['key.duplicate'];
  const pieces = template.split(/\{([01])\}/);
  let pattern = '^';
  for (let i = 0; i < pieces.length; i++) {
    if (i % 2 === 0) pattern += pieces[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    else pattern += pieces[i] === '0' ? '(.+?)' : '(\\d+)';
  }
  pattern += '$';
  const match = message.match(new RegExp(pattern));
  return match?.[1];
}

/**
 * Core's `duplicate-id` and `duplicate-key` findings, kept only where a publication really has two of the items.
 * Everything else is returned as it was.
 */
export function publicationDuplicateFilter(crawl: CrawlResult, caseSensitive: boolean): (issues: readonly Issue[]) => Issue[] {
  const norm = (p: string): string => normPath(p, caseSensitive);
  const reached = reachability(crawl, norm);
  const pubsOf = new Map<string, Set<number>>();
  reached.forEach((files, root) => {
    for (const file of files) {
      let set = pubsOf.get(file);
      if (set === undefined) pubsOf.set(file, (set = new Set()));
      set.add(root);
    }
  });
  const sharesPublication = (a: string, b: string): boolean => {
    const pa = pubsOf.get(norm(a));
    if (pa === undefined) return false;
    const pb = pubsOf.get(norm(b));
    if (pb === undefined) return false;
    for (const root of pa) if (pb.has(root)) return true;
    return false;
  };

  // Duplicate topic ids: a topic stays reported when one publication reaches it and another topic of its id.
  const topicsById = new Map<string, Array<{ file: string; line: number }>>();
  for (const t of crawl.topicIds) {
    const list = topicsById.get(t.id);
    if (list) list.push({ file: t.topicFile, line: t.line });
    else topicsById.set(t.id, [{ file: t.topicFile, line: t.line }]);
  }
  const keptTopics = new Set<string>();
  for (const list of topicsById.values()) {
    if (list.length < 2) continue;
    for (const t of list) {
      if (list.some((o) => o !== t && (o.file === t.file ? o.line !== t.line : sharesPublication(t.file, o.file)))) {
        keptTopics.add(`${norm(t.file)}\u0000${t.line}`);
      }
    }
  }

  // Duplicate keys: a definition stays reported when one publication, in one key scope it lives in, reaches another
  // definition of the same key.
  const keptKeys = new Set<string>();
  for (const d of crawl.keyDefs) {
    const others = crawl.keyDefs.filter((o) => o !== d && o.key === d.key && o.scopeIds.some((s) => d.scopeIds.includes(s)));
    if (others.some((o) => sharesPublication(d.file, o.file))) keptKeys.add(`${norm(d.file)}\u0000${d.line}\u0000${d.key}`);
  }

  return (issues) =>
    issues.filter((issue) => {
      if (issue.category === 'duplicate-id') {
        const topic = crawl.topicIds.find((t) => norm(t.topicFile) === norm(issue.file) && t.line === issue.line);
        if (topic === undefined) return true; // not a topic core listed: leave the finding as it is
        return keptTopics.has(`${norm(topic.topicFile)}\u0000${topic.line}`);
      }
      if (issue.category === 'duplicate-key') {
        const key = duplicateKeyOf(issue.message);
        if (key === undefined) return true;
        return keptKeys.has(`${norm(issue.file)}\u0000${issue.line}\u0000${key}`);
      }
      return true;
    });
}

/**
 * The files that take part in a cycle of content references: a `@conref`, `@conrefend` or resolved `@conkeyref`
 * edge to another file, or to the same one. Every loop of content references needs one of these files, so the rest
 * are left to the checks that report a missing or wrong target. The `@conkeyref` targets come from one
 * publication's key map; `reachable` is the files that publication reaches, and undefined when the run has no root
 * map to tell publications apart.
 */
function filesOnConrefCycles(
  crawl: CrawlResult,
  norm: (p: string) => string,
  keyTargets: ReadonlyMap<string, readonly string[]>,
  reachable: ReadonlySet<string> | undefined,
): Map<string, string> {
  const edges = new Map<string, Set<string>>();
  const pathOf = new Map<string, string>();
  const addEdge = (from: string, to: string): void => {
    let set = edges.get(from);
    if (set === undefined) edges.set(from, (set = new Set()));
    set.add(to);
  };
  for (const shape of crawl.conrefShapes) {
    const from = norm(shape.file);
    pathOf.set(from, shape.file);
    const targets: string[] = [];
    if (shape.conref !== undefined) {
      if (shape.targetFile !== undefined) targets.push(shape.targetFile);
      if (shape.conrefend !== undefined && shape.endTargetFile !== undefined) targets.push(shape.endTargetFile);
    }
    if (shape.conkeyref !== undefined) targets.push(...(keyTargets.get(`${from}\u0000${shape.line}`) ?? []));
    for (const target of targets) {
      const to = norm(target);
      pathOf.set(to, target);
      addEdge(from, to);
    }
  }

  // Strongly connected components, so that only files on a cycle are resolved.
  const nodes = new Set<string>();
  for (const [from, tos] of edges) {
    nodes.add(from);
    for (const to of tos) nodes.add(to);
  }
  if (reachable !== undefined) {
    const kept = new Set<string>();
    const stack = [...reachable];
    while (stack.length > 0) {
      const at = stack.pop() as string;
      if (kept.has(at)) continue;
      kept.add(at);
      for (const next of edges.get(at) ?? []) if (!kept.has(next)) stack.push(next);
    }
    for (const node of [...nodes]) {
      if (kept.has(node)) continue;
      nodes.delete(node);
      edges.delete(node);
    }
  }
  const reverse = new Map<string, Set<string>>();
  for (const [from, tos] of edges) {
    for (const to of tos) {
      let set = reverse.get(to);
      if (set === undefined) reverse.set(to, (set = new Set()));
      set.add(from);
    }
  }
  const order: string[] = [];
  const seen = new Set<string>();
  for (const start of nodes) {
    if (seen.has(start)) continue;
    seen.add(start);
    const stack: Array<{ node: string; next: Iterator<string> }> = [
      { node: start, next: (edges.get(start) ?? new Set<string>()).values() },
    ];
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const step = top.next.next();
      if (step.done) {
        order.push(top.node);
        stack.pop();
        continue;
      }
      if (!seen.has(step.value)) {
        seen.add(step.value);
        stack.push({ node: step.value, next: (edges.get(step.value) ?? new Set<string>()).values() });
      }
    }
  }
  const component = new Map<string, number>();
  const sizes: number[] = [];
  for (let i = order.length - 1; i >= 0; i--) {
    const start = order[i];
    if (component.has(start)) continue;
    const id = sizes.length;
    let count = 0;
    const stack = [start];
    component.set(start, id);
    while (stack.length > 0) {
      const node = stack.pop() as string;
      count++;
      for (const prev of reverse.get(node) ?? []) {
        if (!component.has(prev)) {
          component.set(prev, id);
          stack.push(prev);
        }
      }
    }
    sizes.push(count);
  }
  const onCycle = new Map<string, string>();
  for (const node of nodes) {
    const id = component.get(node);
    const selfLoop = edges.get(node)?.has(node) === true;
    if (selfLoop || (id !== undefined && sizes[id] > 1)) {
      const path = pathOf.get(node);
      if (path !== undefined) onCycle.set(node, path);
    }
  }
  return onCycle;
}

/** The `conref`/`conkeyref` values written only inside elements the DITAVAL excludes, as dita-text leaves them out. */
function excludedConrefs(text: string, filter: DitavalFilter): Set<string> {
  const excluded = new Set<string>();
  const kept = new Set<string>();
  try {
    const doc = parseDita(preprocessEntities(text));
    if (doc?.root === undefined) return excluded;
    const walk = (node: typeof doc.root, inExcluded: boolean): void => {
      const attrs = node.attributes;
      const out = inExcluded || (attrs !== undefined && filter.excludes(attrs));
      const line = node.sourceRange.startLine + 1;
      for (const kind of ['conref', 'conkeyref'] as const) {
        const value = attrs?.[kind];
        if (value !== undefined) (out ? excluded : kept).add(JSON.stringify([line, kind, value]));
      }
      for (const child of node.children ?? []) walk(child, out);
    };
    walk(doc.root, false);
  } catch {
    return excluded; // a file that does not parse is validation's finding, not this one
  }
  for (const key of kept) excluded.delete(key);
  return excluded;
}

/**
 * The `@conkeyref` edges one publication's key map gives: `${norm(file)}\u0000${line}` -> target files. The crawl
 * resolves keys over all its root maps together (first definition wins), so a file published by two maps with
 * different definitions of a key would otherwise carry the other publication's target into the cycle graph.
 */
function conkeyrefTargetsOf(
  crawl: CrawlResult,
  keyMap: Map<string, string>,
  norm: (p: string) => string,
  resolvePath: (from: string, to: string) => string,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const defs = getKeyDefs(keyMap);
  if (defs === undefined) return out;
  for (const use of crawl.keyUses) {
    if (use.attribute !== 'conkeyref' || use.keySyntax) continue;
    const def = defs.get(use.key);
    if (def?.href === undefined) continue;
    const pathPart = def.href.split('#')[0];
    if (pathPart === '' || URL_SCHEME.test(def.href) || LOCAL_ABSOLUTE.test(pathPart)) continue;
    const decoded = decodeHrefPart(pathPart);
    if (!decoded) continue;
    const key = `${norm(use.file)}\u0000${use.line}`;
    const list = out.get(key);
    const target = resolvePath(def.baseDir, decoded);
    if (list) list.push(target);
    else out.set(key, [target]);
  }
  return out;
}

/**
 * Every target any key definition the crawl read gives a `@conkeyref`: a superset of what one publication's key
 * map resolves, assembled without parsing maps again. A cycle missing from this graph cannot exist in any
 * publication, so the per-publication key maps need not be built for a project with no loops.
 */
function candidateConkeyrefTargets(crawl: CrawlResult, norm: (p: string) => string): Map<string, string[]> {
  const targetsByKey = new Map<string, Set<string>>();
  for (const def of crawl.keyDefs) {
    if (def.target === undefined) continue;
    for (const name of [def.key, ...def.qualified]) {
      let set = targetsByKey.get(name);
      if (set === undefined) targetsByKey.set(name, (set = new Set()));
      set.add(def.target);
    }
  }
  const out = new Map<string, string[]>();
  for (const use of crawl.keyUses) {
    if (use.attribute !== 'conkeyref' || use.keySyntax) continue;
    const targets = targetsByKey.get(use.key);
    if (targets === undefined) continue;
    out.set(`${norm(use.file)}\u0000${use.line}`, [...targets]);
  }
  return out;
}

/**
 * Content reference loops: a reference that leads back to itself leaves its content out, and the crawl reports
 * nothing for it. Each root map is one publication: only the files it reaches are resolved, with its own key map,
 * through core's own resolver — the case `dita-text` warns as `(cycle)`. A topic two publications share is resolved
 * with each publication's keys, so a key defined to different targets in another publication neither hides nor
 * invents a loop. References inside content the run's DITAVAL excludes are left out, as they are there.
 */
export async function conrefCycleIssues(
  crawl: CrawlResult,
  host: AnalysisHost,
  filter: DitavalFilter | undefined,
): Promise<ConrefCycleIssue[]> {
  const norm = (p: string): string => normPath(p, host.path.caseSensitive);
  if (filesOnConrefCycles(crawl, norm, candidateConkeyrefTargets(crawl, norm), undefined).size === 0) return [];

  const reached = reachability(crawl, norm);
  const publications: Array<{ keyMap: Map<string, string>; reachable: ReadonlySet<string> | undefined }> = [];
  crawl.rootMaps.forEach((map, root) => {
    let keyMap: Map<string, string>;
    try {
      keyMap = buildKeyMapFromMap(map, { filter });
    } catch {
      // A root map whose keys cannot be read is reported by the crawl; an empty key map still finds direct loops.
      keyMap = new Map();
    }
    publications.push({ keyMap, reachable: reached[root] });
  });
  if (publications.length === 0) publications.push({ keyMap: new Map(), reachable: undefined });

  const texts = new Map<string, string | undefined>();
  const readXml = async (path: string): Promise<string | undefined> => {
    const key = norm(path);
    if (texts.has(key)) return texts.get(key);
    let text: string | undefined;
    try {
      text = await host.readFile(path);
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    } catch {
      text = undefined; // an unreadable file is reported by the crawl
    }
    texts.set(key, text);
    return text;
  };
  const hiddenOf = new Map<string, Set<string>>();
  const hiddenIn = async (path: string): Promise<Set<string> | undefined> => {
    if (filter === undefined) return undefined;
    const key = norm(path);
    let set = hiddenOf.get(key);
    if (set === undefined) {
      const text = await readXml(path);
      set = text === undefined ? new Set() : excludedConrefs(text, filter);
      hiddenOf.set(key, set);
    }
    return set;
  };

  const out: ConrefCycleIssue[] = [];
  const seen = new Set<string>();
  const report = async (file: string, keyMap: Map<string, string>): Promise<void> => {
    const xml = await readXml(file);
    if (xml === undefined) return;
    const resolved = resolveTopicXml({ xml, docFile: file, keyMap });
    if (resolved.root === undefined) return;
    for (const ref of resolved.unresolved) {
      if (ref.reason !== 'cycle') continue;
      const hidden = await hiddenIn(ref.file);
      if (hidden?.has(JSON.stringify([ref.line, ref.kind, ref.value]))) continue;
      const id = JSON.stringify([norm(ref.file), ref.line, ref.kind, ref.value]);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({
        file: ref.file,
        line: ref.line,
        severity: 'error',
        category: CONREF_CYCLE_CATEGORY,
        message: `Content reference closes a cycle: ${ref.value}`,
      });
    }
  };

  for (const publication of publications) {
    if (crawl.cancelled) break;
    const keyTargets = conkeyrefTargetsOf(crawl, publication.keyMap, norm, (from, to) => host.path.resolve(from, to));
    const files = filesOnConrefCycles(crawl, norm, keyTargets, publication.reachable);
    for (const file of files.values()) {
      if (crawl.cancelled) break;
      await report(file, publication.keyMap);
    }
  }
  return out;
}
