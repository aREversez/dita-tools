// What to say when the root was guessed and the analysis was kept from files it asked for. Outside a repository the
// root is the folder of the first map, and a project often reaches beyond it (maps/ beside topics/): a reference
// to a file there is then reported as broken, and a repair or a rename never looks there, with nothing to say why.
//
// The warning is the same in every tool but its last clause, which says what is missing and what to do in the
// tool's own terms (a command line asks for `--root`, an agent is told to call again with "root"), so the tool
// passes that clause in.

import { reportPath } from './paths';

/** How many of the refused files are named; the rest are counted. */
const NAMED = 3;

/** What `rootNote` needs of a tool's scope. */
export interface GuessableScope {
  root: string;
  /** True when nothing named the root and there is no repository at it. */
  rootGuessed: boolean;
}

/**
 * The warning, or none: only a root that nothing named, with no repository at it, and only when files were refused.
 * `consequence` is the end of the sentence, starting with "so": what is missing from the answer and what to do.
 */
export function rootNote(scope: GuessableScope, refused: readonly string[], consequence: string): string[] {
  if (!scope.rootGuessed || refused.length === 0) return [];
  const names = refused.slice(0, NAMED).map((p) => reportPath(scope.root, p));
  const more = refused.length - names.length;
  const what = `${refused.length} file${refused.length === 1 ? '' : 's'}`;
  return [
    `no repository was found above the map and no root was named, so the root is ${scope.root}, worked out from the map; ` +
      `${what} the project names lie outside it and ${refused.length === 1 ? 'was' : 'were'} not read (${names.join(', ')}${more > 0 ? `, and ${more} more` : ''}), ` +
      consequence,
  ];
}
