// Outside a repository a map's own folder is often not the whole project (maps/ beside topics/), and a root that
// stops there reports every topic as missing. The rule that grows the root is `fitRoot` of dita-project; this gives
// it this tool's scope and crawl.
//
// The crawl that looks for those files applies no DITAVAL. One crawl takes one, so maps under different DITAVAL
// files could not be fitted at all, and a malformed DITAVAL would fail here before the tool could report it. What a
// filter leaves out is still part of the project, so the root should hold it too.

import { fitRoot as fit } from 'dita-project';
import type { Config } from './config';
import { crawlProject } from './crawl';
import { resolveScope, type ScopeArgs } from './project';

export const fitRoot = (args: ScopeArgs, config: Config | undefined, cwd: string): Promise<ScopeArgs> =>
  fit(args, config, cwd, {
    resolveScope,
    crawlProject: (scope) => crawlProject({ ...scope, entries: scope.entries.map(({ map }) => ({ map })) }),
  });
