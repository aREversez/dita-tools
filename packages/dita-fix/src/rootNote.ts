// What to say when the root was guessed and the analysis was kept from files it asked for. The rule is
// `rootNote` of dita-project; the last clause, what is missing and the way out, is this tool's own.

import { rootNote as note } from 'dita-project';
import type { Scope } from './scope';

/** The warning, or none: only a root that nothing named, with no repository at it, and only when files were refused. */
export function rootNote(scope: Scope, refused: readonly string[]): string[] {
  return note(scope, refused, 'so a repair or a rename that needs them is missed. Pass --root with the folder of the whole project');
}
