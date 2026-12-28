// Releases every workspace package whose version is not on npm yet: pushes its tag, which starts its release
// workflow, and waits for the version to appear before tagging a package that depends on it.
//
//   npm run release -- --dry-run     check everything and print the order; nothing is tagged or pushed
//   npm run release                  tag, push and wait
//
// Run it from the commit to release, with nothing uncommitted and the branch pushed. It is safe to run again after a
// failure or a timeout: published packages are left out, and a tag already pushed for this commit is waited for.

const { execFileSync, spawnSync } = require('node:child_process');
const { existsSync, readdirSync, readFileSync } = require('node:fs');
const { join, resolve } = require('node:path');

const POLL_MS = 20_000;
const TIMEOUT_MS = 20 * 60_000;

/** The packages of the workspace, each with the exact versions of the other workspace packages it depends on. */
function readPackages(root) {
  const all = readdirSync(join(root, 'packages'))
    .filter((dir) => existsSync(join(root, 'packages', dir, 'package.json')))
    .map((dir) => ({ dir, ...JSON.parse(readFileSync(join(root, 'packages', dir, 'package.json'), 'utf8')) }))
    .filter((p) => !p.private);
  const names = new Set(all.map((p) => p.name));
  return all.map((p) => ({
    name: p.name,
    dir: p.dir,
    version: p.version,
    deps: Object.entries(p.dependencies ?? {}).filter(([name]) => names.has(name)),
  }));
}

/** `pending` in groups: a package comes after the pending packages it depends on. */
function waves(pending) {
  const groups = [];
  let left = [...pending];
  while (left.length > 0) {
    const waiting = new Set(left.map((p) => p.name));
    const ready = left.filter((p) => p.deps.every(([name]) => !waiting.has(name)));
    if (ready.length === 0) throw new Error(`the packages depend on each other in a circle: ${[...waiting].join(', ')}`);
    groups.push(ready);
    left = left.filter((p) => !ready.includes(p));
  }
  return groups;
}

const tagOf = (p) => `${p.name}-${p.version}`;

/**
 * Everything is checked before the first tag is pushed, so that a problem does not leave a release half done.
 * `world` holds what reaches outside: git, the registry, the clock and the output.
 */
async function release(packages, world, { dryRun = false, pollMs = POLL_MS, timeoutMs = TIMEOUT_MS } = {}) {
  const pending = [];
  for (const p of packages) if (!(await world.published(p.name, p.version))) pending.push(p);
  if (pending.length === 0) {
    world.log('every package version is already on npm');
    return;
  }

  const head = world.head();
  const problems = [...world.treeProblems()];
  const pushed = new Set();
  for (const p of pending) {
    const tag = tagOf(p);
    problems.push(...world.tagProblems(p, tag));
    const remote = world.remoteTag(tag);
    if (remote !== null) pushed.add(tag);
    for (const [where, commit] of [['origin', remote], ['this clone', world.localTag(tag)]]) {
      if (commit !== null && commit !== head) problems.push(`tag ${tag} in ${where} is on another commit (${commit.slice(0, 7)}); delete it there if it was never published`);
    }
    for (const [name, version] of p.deps) {
      const released = pending.some((q) => q.name === name && q.version === version);
      if (released) continue;
      if (!(await world.published(name, version))) problems.push(`${p.name} depends on ${name} ${version}, which is not on npm and is not being released`);
      // The dependent was tested with the workspace's source, but would be installed with what npm has.
      else if (world.changedSince(`${name}-${version}`, packages.find((q) => q.name === name).dir)) {
        problems.push(`${p.name} depends on ${name} ${version}, whose source has changed since that release: give ${name} a new version too`);
      }
    }
  }
  if (problems.length > 0) throw new Error(`nothing was pushed:\n  ${problems.join('\n  ')}`);

  const groups = waves(pending);
  groups.forEach((group, i) => world.log(`group ${i + 1}: ${group.map(tagOf).join(', ')}`));
  if (dryRun) {
    world.log('dry run: nothing was tagged or pushed');
    return;
  }

  for (const group of groups) {
    for (const p of group) {
      const tag = tagOf(p);
      if (pushed.has(tag)) {
        world.log(`${tag} is already pushed; if its workflow failed, rerun it on GitHub`);
        continue;
      }
      // One push for each tag: GitHub starts no workflow when more than three tags arrive in one push.
      world.pushTag(tag, world.localTag(tag) === null);
      world.log(`pushed ${tag}`);
    }
    let waiting = group;
    const deadline = world.now() + timeoutMs;
    while (waiting.length > 0) {
      const still = [];
      for (const p of waiting) {
        // A registry that cannot be reached for a moment must not end a release that is under way.
        const there = await world.published(p.name, p.version).catch(() => false);
        if (there) world.log(`published ${p.name} ${p.version}`);
        else still.push(p);
      }
      waiting = still;
      if (waiting.length === 0) break;
      if (world.now() >= deadline) {
        throw new Error(`not on npm after ${Math.round(timeoutMs / 60_000)} minutes: ${waiting.map(tagOf).join(', ')}. See the Actions tab on GitHub, then run this again.`);
      }
      await world.sleep(pollMs);
    }
  }
  world.log('done');
}

function realWorld(root) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const tryGit = (...args) => {
    try {
      return git(...args);
    } catch {
      return null;
    }
  };
  return {
    async published(name, version) {
      // The registry, not `npm view`: the same on every platform, and nothing is cached.
      const res = await fetch(`https://registry.npmjs.org/${name}/${version}`);
      if (res.status === 200) return true;
      if (res.status === 404) return false;
      throw new Error(`the npm registry answered ${res.status} for ${name} ${version}`);
    },
    head: () => git('rev-parse', 'HEAD'),
    treeProblems() {
      const found = [];
      if (git('status', '--porcelain', '--untracked-files=no') !== '') found.push('there are uncommitted changes');
      git('fetch', '--quiet', 'origin');
      if (tryGit('rev-parse', '@{upstream}') !== git('rev-parse', 'HEAD')) found.push('HEAD is not the pushed head of this branch: pull or push first');
      return found;
    },
    /** The release workflow runs the same check, after the tag is pushed. */
    tagProblems(p, tag) {
      const script = join(root, 'packages', p.dir, 'scripts', 'release-tag.cjs');
      const run = spawnSync(process.execPath, [script], { cwd: root, env: { ...process.env, GITHUB_REF_NAME: tag }, encoding: 'utf8' });
      return run.status === 0 ? [] : [`${tag}: ${(run.stderr || run.stdout).trim()}`];
    },
    remoteTag(tag) {
      // An annotated tag has a second line, ending in ^{}, with the commit it points at.
      const lines = git('ls-remote', 'origin', `refs/tags/${tag}`, `refs/tags/${tag}^{}`).split('\n').filter((l) => l !== '');
      const line = lines.find((l) => l.endsWith('^{}')) ?? lines[0];
      return line === undefined ? null : line.split('\t')[0];
    },
    localTag: (tag) => tryGit('rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`),
    changedSince(tag, dir) {
      const commit = this.remoteTag(tag);
      if (commit === null) throw new Error(`tag ${tag} is not in origin, so its source cannot be compared`);
      // Exit 1 is a difference; anything else, such as a commit this clone does not have, is a failure.
      const run = spawnSync('git', ['diff', '--quiet', commit, 'HEAD', '--', `packages/${dir}/src`], { cwd: root, encoding: 'utf8' });
      if (run.status === 0 || run.status === 1) return run.status === 1;
      throw new Error(`cannot compare with tag ${tag}: ${run.stderr.trim()}`);
    },
    pushTag(tag, create) {
      if (create) git('tag', tag);
      git('push', '--quiet', 'origin', `refs/tags/${tag}`);
    },
    now: () => Date.now(),
    sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
    log: (line) => console.log(line),
  };
}

module.exports = { readPackages, waves, release };

if (require.main === module) {
  const args = process.argv.slice(2);
  const unknown = args.filter((a) => a !== '--dry-run');
  const root = resolve(__dirname, '..');
  const run = unknown.length > 0 ? Promise.reject(new Error(`unknown option ${unknown[0]} (only --dry-run)`)) : release(readPackages(root), realWorld(root), { dryRun: args.includes('--dry-run') });
  run.catch((err) => {
    console.error(`release: ${err.message}`);
    process.exitCode = 1;
  });
}
