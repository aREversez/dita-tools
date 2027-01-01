// What `dita-check` and `dita-mcp` still name on top of core's completeness checks: the categories and messages
// they report in their own reports, and the path key they compare by. The publication duplicate filter itself
// moved to core (analysis/checks/publicationDuplicates.ts), so the editor and the build tools keep a duplicate
// finding under the same rule; the conkeyref address check, the `@longdescref` target check and the non-UTF-8
// warning live in core too.

export const ENCODING_CATEGORY = 'non-utf8-file';
export const ENCODING_MESSAGE = 'File is not valid UTF-8 (a GBK or UTF-16 file, perhaps), so the other dita tools neither read its text nor rewrite it';
/** Core's category for a content reference that closes a loop. */
export const CONREF_CYCLE_CATEGORY = 'conref-cycle';

/** The key a path is compared by, as core compares paths: slashes, and case where the file system does. */
export function normPath(path: string, caseSensitive: boolean): string {
  const slashed = path.replace(/\\/g, '/');
  return caseSensitive ? slashed : slashed.toLowerCase();
}
