// Outside a repository a map's own folder is often not the whole project (maps/ beside topics/), and a root that
// stops there reports every topic as missing. The rule that grows the root is `fitRoot` of dita-project; this gives
// it this tool's scope and crawl.

import { fitRoot as fit } from 'dita-project';
import type { Config } from './config';
import { crawlProject } from './crawl';
import { resolveScope, type ScopeArgs } from './project';

export const fitRoot = (args: ScopeArgs, config: Config | undefined, cwd: string): Promise<ScopeArgs> =>
  fit(args, config, cwd, { resolveScope, crawlProject });
