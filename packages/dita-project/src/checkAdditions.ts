// What `dita-check` and `dita-mcp` still add on top of core's completeness checks: the filter that keeps a
// duplicate finding only when the two sides meet in one publication. The conkeyref address check, the
// `@longdescref` target check and the non-UTF-8 warning now live in core, so the editor and the CLI agree on them.
//
// Topic ids and keys are checked for duplicates within a publication. A run of several maps crawls them together
// (so a link to a topic another map lists is not "unreferenced"), but ids and keys only clash inside one
// publication: an English map and its Chinese translation legitimately use the same topic ids and key names, and
// two independent root maps have key spaces of their own. Core reports a duplicate over the whole crawl; here a
// finding stays only when at least one root map of the run reaches two of the items.

import { MESSAGE_TEMPLATES, type CrawlResult, type Issue } from '@dita-viewer/core';

export const ENCODING_CATEGORY = 'non-utf8-file';
export const ENCODING_MESSAGE = 'File is not valid UTF-8 (a GBK or UTF-16 file, perhaps), so the other dita tools neither read its text nor rewrite it';
/** Core's category for a content reference that closes a loop. */
export const CONREF_CYCLE_CATEGORY = 'conref-cycle';

/** The key a path is compared by, as core compares paths: slashes, and case where the file system does. */
export function normPath(path: string, caseSensitive: boolean): string {
  const slashed = path.replace(/\\/g, '/');
  return caseSensitive ? slashed : slashed.toLowerCase();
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
