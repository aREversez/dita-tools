// What to say when the root was guessed and the crawl was kept from files it asked for. Outside a repository the
// root is the folder of the first map, and a project often reaches beyond it (maps/ beside topics/): a topic there
// is then not read, and a feed that leaves it out looks complete.
//
// Same rule as packages/dita-fix/src/rootNote.ts.

import { reportPath } from './paths';
import type { Scope } from './scope';

/** How many of the refused files are named; the rest are counted. */
const NAMED = 3;

/** The warning, or none: only a root that nothing named, with no repository at it, and only when files were refused. */
export function rootNote(scope: Scope, refused: readonly string[]): string[] {
  if (!scope.rootGuessed || refused.length === 0) return [];
  const names = refused.slice(0, NAMED).map((p) => reportPath(scope.root, p));
  const more = refused.length - names.length;
  const what = `${refused.length} file${refused.length === 1 ? '' : 's'}`;
  return [
    `no repository was found above the map and no root was named, so the root is ${scope.root}, worked out from the map; ` +
      `${what} the project names lie outside it and ${refused.length === 1 ? 'was' : 'were'} not read (${names.join(', ')}${more > 0 ? `, and ${more} more` : ''}), ` +
      'so the text of the topics among them is not in the feed. Pass --root with the folder of the whole project',
  ];
}
