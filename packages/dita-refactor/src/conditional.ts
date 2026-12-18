// The DITAVAL of a run, applied to the references of one file.
//
// The crawl prunes the map tree, so a topic that only conditional content reaches is not read at all. A topic that
// is read is scanned whole, its excluded elements included, so a reference written in content the DITAVAL leaves
// out would be reported broken here and not by `dita-check`, which prunes before it looks. This puts the two back
// on one project: the reference is kept out of the plan, and a warning says how many there were.
//
// The filter is core's `DitavalFilter`, the one `crawlMaps` takes, so the answer is the same one the crawl gives:
// core's own pruning asks an element's attributes the same question (`pruneExcludedXNodes`).

import { parseDita, preprocessEntities, type BrokenRef, type DitaNode, type DitavalFilter } from '@dita-viewer/core';

/** The attributes `findBrokenRefs` follows. It is core's `FILE_REF_ATTRS`, which the package does not export. */
const REF_ATTRS = new Set(['href', 'conref', 'conrefend', 'data', 'longdescref']);

/** One reference of a file's text, in document order, and whether the DITAVAL leaves it out. */
interface RefInText {
  attr: string;
  value: string;
  excluded: boolean;
}

/** Whether an element or one of its ancestors is excluded: a pruned element takes its whole subtree with it. */
function refsInOrder(root: DitaNode, excludes: (attrs: Record<string, string>) => boolean): RefInText[] {
  const refs: RefInText[] = [];
  const visit = (node: DitaNode, ancestorExcluded: boolean): void => {
    const attributes = node.attributes;
    const excluded = ancestorExcluded || (attributes !== undefined && excludes(attributes));
    if (attributes !== undefined) {
      // The order the attributes are written in, so that a file with the same reference twice is paired correctly.
      for (const attr of Object.keys(attributes)) {
        if (REF_ATTRS.has(attr)) refs.push({ attr, value: attributes[attr], excluded });
      }
    }
    for (const child of node.children) visit(child, excluded);
  };
  visit(root, false);
  return refs;
}

export interface ConditionalRefs {
  /**
   * The references of `text` that stay in the output. A reference the tree cannot place is kept: a reference is
   * never hidden on a guess, only when the element that holds it is known and is excluded.
   */
  keep(text: string, refs: readonly BrokenRef[]): BrokenRef[];
}

export function conditionalRefs(filter: DitavalFilter): ConditionalRefs {
  return {
    keep(text, refs) {
      if (refs.length === 0) return [];
      let inText: RefInText[];
      try {
        const doc = parseDita(preprocessEntities(text));
        if (doc === undefined || doc.root === undefined) return [...refs];
        inText = refsInOrder(doc.root, (attrs) => filter.excludes(attrs));
      } catch {
        return [...refs]; // a file that cannot be parsed is reported as it is, not filtered on a guess
      }
      const kept: BrokenRef[] = [];
      let at = 0;
      for (const ref of refs) {
        let found = -1;
        for (let i = at; i < inText.length; i++) {
          if (inText[i].attr === ref.attr && inText[i].value === ref.value) {
            found = i;
            break;
          }
        }
        if (found === -1 || !inText[found].excluded) kept.push(ref);
        if (found !== -1) at = found + 1;
      }
      return kept;
    },
  };
}
