// Rename one entry, including a case-only rename on a case-insensitive file system.
//
// Some file systems resolve both spellings to the same entry. A direct rename can then be treated as a no-op,
// leaving the old spelling on disk. Moving through a unique sibling makes the spelling change explicit.

import { randomUUID } from 'node:crypto';
import { existsSync, renameSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { isCaseOnlyRename } from './files';

/**
 * A name for a temporary entry beside `path` that nothing has yet. It keeps only the start of the name of `path`, so
 * that a long name does not push it over the file system's name limit.
 */
export function temporarySibling(path: string): string {
  const stem = Array.from(basename(path)).slice(0, 40).join('');
  let temporary: string;
  do {
    temporary = join(dirname(path), `.${stem}.dita-refactor-${randomUUID()}`);
  } while (existsSync(temporary));
  return temporary;
}

export function moveEntry(from: string, to: string): void {
  if (!isCaseOnlyRename(from, to)) {
    renameSync(from, to);
    return;
  }

  const temporary = temporarySibling(from);

  renameSync(from, temporary);
  try {
    renameSync(temporary, to);
  } catch (err) {
    try {
      renameSync(temporary, from);
    } catch (restoreErr) {
      throw new Error(
        `the temporary move to ${temporary} failed to reach ${to} (${err instanceof Error ? err.message : String(err)}), and the original name could not be restored (${restoreErr instanceof Error ? restoreErr.message : String(restoreErr)})`,
      );
    }
    throw err;
  }
}
