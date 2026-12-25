// A broken link repaired in two steps. `links_preview` shows the plan dita-fix would write: which missing file each
// broken reference is pointed at, what is left for a person to decide and the edits. `links_apply` (only with
// --allow-write) makes the plan again on the server, from the files as they are now, and writes it only when it is
// the plan the preview showed: the digest of the complete plan and of the text of every file it changes has to be the
// one the caller holds. The edits come from the server and never from the caller.
//
// The plan is dita-refactor's, the plan `dita-fix links` writes; this tool brings its own crawl and the words of its
// root warning.

import { makeCrawlTitleResolver } from '@dita-viewer/core';
import { createHash } from 'node:crypto';
import { planLinks, writePlan, type EditLine, type LinkFix, type LinkLeft, type LinksPlan, type RefactorTools } from 'dita-refactor';
import type { Config } from './config';
import { crawlProject } from './crawl';
import { exclusive } from './exclusive';
import { pageOf, type Page } from './paging';
import { resolveScope, type Scope, type ScopeArgs } from './project';
import { rootNote } from './rootNote';
import { withTitles, type TitleOf } from './titles';

const tools: RefactorTools<Scope> = { crawlProject, rootNote };

export interface LinksArgs extends ScopeArgs {
  /** Repair a reference whose file differs in the case of its name only. */
  acceptCase?: boolean;
  /** Paging of each list in the answer. */
  offset?: number;
  limit?: number;
}

export interface LinksPreview {
  /** Absolute. */
  root: string;
  filesScanned: number;
  /** References to a missing file, and the distinct missing files they name. */
  brokenReferences: number;
  brokenTargets: number;
  /** What would be repaired. `topicTitle` is the title of `to`. */
  fixes: Page<LinkFix & { topicTitle?: string }>;
  /** What needs a decision, or cannot be repaired. Never written. */
  left: Page<LinkLeft>;
  /** Files that would be edited. */
  filesAffected: number;
  /** `topicTitle` is the title of `file`. */
  edits: Page<EditLine & { topicTitle?: string }>;
  warnings: string[];
  /** SHA-256 of the complete plan and of the text of every file it changes; absent when there is nothing to write. */
  planDigest?: string;
}

/** The digest covers what a write depends on: where, from which text, which edits. Not the order the plan was found in. */
function digestOf(plan: LinksPlan): string {
  const payload = { root: plan.root, files: plan.files.map((f) => ({ path: f.path, source: f.source, edits: f.edits })) };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export async function linksPreview(args: LinksArgs, config: Config | undefined, cwd: string): Promise<LinksPreview> {
  const scope = resolveScope(args, config, cwd);
  let titleOf: TitleOf | undefined;
  const titledTools: RefactorTools<Scope> = {
    ...tools,
    crawlProject: async (s) => {
      const found = await crawlProject(s);
      titleOf = makeCrawlTitleResolver(found.crawl);
      return found;
    },
  };
  const plan = await planLinks(scope, titledTools, { acceptCase: args.acceptCase });
  const fixes = pageOf(plan.fixes, args.offset, args.limit);
  const edits = pageOf(plan.edits, args.offset, args.limit);
  const fixItems = await withTitles(plan.root, fixes.items, (f) => f.to, () => titleOf);
  const editItems = await withTitles(plan.root, edits.items, (e) => e.file, () => titleOf);
  return {
    root: plan.root,
    filesScanned: plan.filesScanned,
    brokenReferences: plan.brokenReferences,
    brokenTargets: plan.brokenTargets,
    fixes: { ...fixes, items: fixItems },
    left: pageOf(plan.left, args.offset, args.limit),
    filesAffected: plan.files.length,
    edits: { ...edits, items: editItems },
    warnings: plan.warnings,
    ...(plan.files.length === 0 ? {} : { planDigest: digestOf(plan) }),
  };
}

export interface LinksApplyArgs extends ScopeArgs {
  acceptCase?: boolean;
  planDigest: string;
}

/**
 * Plan the repair again on the server, compare it with the preview, and write it. The lock is held from the plan to the
 * write, so no other call of this server changes the project, or the roots the crawl reads under, in between.
 */
export async function linksApply(args: LinksApplyArgs, config: Config | undefined, cwd: string) {
  const scope = resolveScope(args, config, cwd);
  return exclusive(async () => {
    const plan = await planLinks(scope, tools, { acceptCase: args.acceptCase });
    if (plan.files.length === 0) throw new Error('there is nothing to repair now; nothing was written');
    if (digestOf(plan) !== args.planDigest) {
      throw new Error('the project or the repair plan changed since the preview; run links_preview again and confirm the new plan');
    }
    const written = writePlan(scope.root, plan.files);
    return { root: scope.root, fixes: plan.fixes.length, ...written, planDigest: args.planDigest };
  });
}
