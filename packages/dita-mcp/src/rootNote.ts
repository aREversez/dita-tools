// What to say when the root was guessed and the crawl was kept from files it asked for: a topic outside it is not
// read, and an answer that leaves it out looks complete. An agent that is told can call again with a root that holds
// the whole project. The rule is `rootNote` of dita-project; the last clause, what is missing and the way out, is
// this tool's own.

import { rootNote as note } from 'dita-project';
import type { Scope } from './project';

/** The warning, or none: only a root that nothing named, with no repository at it, and only when files were refused. */
export function rootNote(scope: Scope, refused: readonly string[]): string[] {
  return note(scope, refused, 'so what they hold is missing from this answer. Call again with "root" set to the folder of the whole project');
}
