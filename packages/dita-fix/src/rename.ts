// Rename or move a file or a folder. The plan is dita-refactor's; this gives it this tool's crawl and root warning.

import { planRename as plan, type RenamePlan } from 'dita-refactor';
import type { Scope } from './scope';
import { tools } from './tools';

export type { RenamePlan } from 'dita-refactor';

export const planRename = (scope: Scope, fromArg: string, toArg: string, cwd: string): Promise<RenamePlan> =>
  plan(scope, tools, fromArg, toArg, cwd);
