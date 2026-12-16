// What to say when the root was guessed and the crawl was kept from files it asked for: a topic outside it is not
// read, and a feed that leaves it out looks complete. The rule is `rootNote` of dita-project; the last clause, what
// is missing and the way out, is this tool's own.

import { rootNote as note } from 'dita-project';
import type { Scope } from './scope';

/** The warning, or none: only a root that nothing named, with no repository at it, and only when files were refused. */
export function rootNote(scope: Scope, refused: readonly string[]): string[] {
  return note(scope, refused, 'so the text of the topics among them is not in the feed. Pass --root with the folder of the whole project');
}
