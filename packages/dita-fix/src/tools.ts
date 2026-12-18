// What dita-refactor takes from this tool: the crawl it runs and the words of its root warning.

import type { RefactorTools } from 'dita-refactor';
import { crawlProject } from './crawl';
import { rootNote } from './rootNote';
import type { Scope } from './scope';

export const tools: RefactorTools<Scope> = { crawlProject, rootNote };
