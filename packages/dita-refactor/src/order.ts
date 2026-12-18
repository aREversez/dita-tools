/** By character code: localeCompare follows the language of the machine, which orders Chinese names differently. */
export const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
