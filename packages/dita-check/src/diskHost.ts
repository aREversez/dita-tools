// What `dita-check` reads differently from core's Node host. It lives here and not in core because this tool only
// reads: the tools that rewrite files take "no U+FFFD in the text" to mean that saving it as UTF-8 loses nothing.
import { statSync } from 'node:fs';
import type { AnalysisHost } from '@dita-viewer/core';

/** True for a file that may be there but that the system will not let us look at. */
function deniedAccess(path: string): boolean {
  try {
    statSync(path);
    return false;
  } catch (err) {
    const { code } = err as NodeJS.ErrnoException;
    return code === 'EACCES' || code === 'EPERM';
  }
}

/** `exists` that answers yes where access is denied, so that the file is reported as unreadable and not as missing. */
export function withDenied(host: AnalysisHost, allowed: (path: string) => boolean): AnalysisHost {
  return { ...host, exists: async (path) => (await host.exists(path)) || (allowed(path) && deniedAccess(path)) };
}
