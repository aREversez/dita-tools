// Repair of broken links. The plan is dita-refactor's; this gives it this tool's crawl and root warning.

import { planLinks as plan, type LinksOptions, type LinksPlan } from 'dita-refactor';
import type { Scope } from './scope';
import { tools } from './tools';

export type { LinkFix, LinkLeft, LinksOptions, LinksPlan } from 'dita-refactor';

export const planLinks = (scope: Scope, options: LinksOptions = {}): Promise<LinksPlan> => plan(scope, tools, options);
