// Documentation checks that need no build, no network and no dependency beyond Node and the workspace manifests.
//
//   npm run docs:check        (from the repository root)
//
// scripts/docs.test.cjs runs the same checks inside `npm test`, so `npm run verify` and CI run them too. The checks
// cover the contracts that already exist between the docs and the code: relative links and their anchors, the roadmap
// version table, the user manual chapters and their Chinese translations, the root README tool and library tables,
// the MCP tool list against server.ts, and version pins and npx examples in prose. What is not checked yet is listed
// in docs/maintainer/documentation-policy.md.

'use strict';

const { existsSync, readdirSync, readFileSync, statSync } = require('node:fs');
const { dirname, join, relative, resolve } = require('node:path');
const { workspacePackages } = require('./check-pack.cjs');

const root = resolve(__dirname, '..');

const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const rel = (rootDir, file) => relative(rootDir, file).split('\\').join('/');
const lineOf = (text, index) => text.slice(0, index).split('\n').length;

function packagesOf(rootDir) {
  const dir = join(rootDir, 'packages');
  return existsSync(dir) ? workspacePackages(rootDir) : [];
}

function walk(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, found);
    else if (entry.isFile()) found.push(full);
  }
  return found;
}

/** The Markdown files whose links and prose the checks read. */
function markdownFiles(rootDir) {
  const files = new Set();
  for (const name of ['README.md', 'README.zh-CN.md', 'AGENTS.md']) {
    const file = join(rootDir, name);
    if (existsSync(file)) files.add(file);
  }
  const docs = join(rootDir, 'docs');
  if (existsSync(docs)) for (const file of walk(docs)) if (file.endsWith('.md')) files.add(file);
  const packages = join(rootDir, 'packages');
  if (existsSync(packages)) {
    for (const entry of readdirSync(packages, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      for (const name of ['README.md', 'RELEASING.md', 'CHANGELOG.md']) {
        const file = join(packages, entry.name, name);
        if (existsSync(file)) files.add(file);
      }
    }
  }
  return [...files].sort();
}

/** The text of one "## " section without its heading, or null when there is none. */
function sectionOf(text, heading) {
  for (const part of text.split(/^## /m).slice(1)) {
    const lines = part.split('\n');
    if (lines[0].trim() === heading) return lines.slice(1).join('\n');
  }
  return null;
}

/** Fenced code blocks blanked out with spaces, keeping newlines so line numbers and offsets stay valid. */
function stripFences(text) {
  return text.replace(/^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\2[ \t]*(?=\n|$)/gm, (block) => block.replace(/[^\n]/g, ' '));
}

/** Code blocks, inline code and HTML comments blanked out with spaces, keeping newlines and offsets. */
function stripForLinks(text) {
  let out = stripFences(text);
  out = out.replace(/(`+)[^`\n]*?\1/g, (code) => code.replace(/[^\n]/g, ' '));
  out = out.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' '));
  return out;
}

/** GitHub-style heading anchors of a Markdown file. */
function headingSlugs(text) {
  const slugs = new Set();
  const counts = new Map();
  for (const line of stripFences(text).split('\n')) {
    const match = /^(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/.exec(line);
    if (!match) continue;
    let heading = match[2].trim();
    heading = heading.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1');
    heading = heading.replace(/<[^>]+>/g, '');
    heading = heading.replace(/[`*~]/g, '');
    heading = heading.toLowerCase();
    heading = heading.replace(/[^\p{L}\p{N}\s_-]/gu, '');
    heading = heading.replace(/\s/g, '-');
    if (!heading) continue;
    const seen = counts.get(heading) ?? 0;
    counts.set(heading, seen + 1);
    slugs.add(seen === 0 ? heading : `${heading}-${seen}`);
  }
  return slugs;
}

const decode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

function checkLinks(rootDir) {
  const errors = [];
  for (const file of markdownFiles(rootDir)) {
    const text = read(file);
    const cleaned = stripForLinks(text);
    const slugsByFile = new Map();
    const slugsOf = (target) => {
      if (!slugsByFile.has(target)) slugsByFile.set(target, headingSlugs(read(target)));
      return slugsByFile.get(target);
    };
    for (const match of cleaned.matchAll(/!?\[[^\]\n]*\]\(([^)\n]+)\)/g)) {
      let target = match[1].trim();
      if (target.startsWith('<')) {
        const end = target.indexOf('>');
        if (end !== -1) target = target.slice(1, end);
      } else {
        target = target.split(/\s+/)[0];
      }
      if (!target || /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/.test(target)) continue;
      const hash = target.indexOf('#');
      const rawPath = hash === -1 ? target : target.slice(0, hash);
      const anchor = hash === -1 ? '' : decode(target.slice(hash + 1));
      const where = `${rel(rootDir, file)}:${lineOf(text, match.index)}`;
      const targetFile = rawPath === '' ? file : resolve(dirname(file), decode(rawPath));
      let stat;
      try {
        stat = statSync(targetFile);
      } catch {
        errors.push(`${where}: link target not found: ${target}`);
        continue;
      }
      if (!anchor) continue;
      if (stat.isFile() && targetFile.endsWith('.md')) {
        if (!slugsOf(targetFile).has(anchor)) errors.push(`${where}: heading "#${anchor}" not found in ${rel(rootDir, targetFile)}`);
      } else if (stat.isDirectory()) {
        const readme = join(targetFile, 'README.md');
        if (!existsSync(readme)) {
          errors.push(`${where}: link target has no README.md for "#${anchor}": ${target}`);
        } else if (anchor !== 'readme' && !slugsOf(readme).has(anchor)) {
          errors.push(`${where}: heading "#${anchor}" not found in ${rel(rootDir, readme)}`);
        }
      }
    }
  }
  return errors;
}

const EVIDENCE_LEVELS = ['source-only', 'unit', 'integration', 'synthetic-fixtures', 'real-project', 'user-feedback'];
const UNRELEASED_CLAIMS = [
  /\bnot yet released\b/i,
  /\bunreleased\b/i,
  /\bnot released\b/i,
  /\bimplemented on `dev`\b/i,
  /\bstill on `dev`\b/i,
  /\bonly on `dev`\b/i,
];
const REAL_PROJECT_CLAIMS = [
  /\breal-project acceptance (?:is|was) (?:closed|done|complete|completed)\b/i,
  /\bverified on a real project\b/i,
  /\bhas real-project evidence\b/i,
];

/** Paragraphs of the roadmap, with table rows as their own paragraphs so one row cannot vouch for another. */
function roadmapParagraphs(text) {
  const paragraphs = [];
  let current = null;
  const flush = () => {
    if (current) {
      paragraphs.push(current);
      current = null;
    }
  };
  text.split('\n').forEach((line, index) => {
    if (line.trim() === '') {
      flush();
    } else if (line.trimStart().startsWith('|')) {
      flush();
      paragraphs.push({ line: index + 1, text: line });
    } else {
      if (!current) current = { line: index + 1, text: '' };
      current.text += `${line}\n`;
    }
  });
  flush();
  return paragraphs;
}

function checkRoadmap(rootDir) {
  const file = join(rootDir, 'docs', 'roadmap.md');
  if (!existsSync(file)) return [];
  const text = read(file);
  const section = sectionOf(text, 'Where the project is');
  if (section === null) return ['docs/roadmap.md: missing section "## Where the project is"'];
  const rows = new Map();
  for (const match of section.matchAll(/^\|\s*`([^`]+)`\s*\|\s*([^\s|]+)\s*\|/gm)) rows.set(match[1], match[2]);
  const packages = packagesOf(rootDir);
  const errors = [];
  for (const pkg of packages) {
    const name = pkg.manifest.name;
    if (!rows.has(name)) errors.push(`docs/roadmap.md: version table is missing ${name}`);
    else if (rows.get(name) !== pkg.manifest.version) {
      errors.push(`docs/roadmap.md: ${name} is ${rows.get(name)}, package.json has ${pkg.manifest.version}`);
    }
  }
  for (const name of rows.keys()) {
    if (!packages.some((pkg) => pkg.manifest.name === name)) errors.push(`docs/roadmap.md: version table lists unknown package ${name}`);
  }

  const statusFile = join(rootDir, 'docs', 'status.json');
  if (!existsSync(statusFile)) {
    errors.push('docs/status.json is missing');
    return errors;
  }
  let status;
  try {
    status = JSON.parse(read(statusFile));
  } catch (error) {
    errors.push(`docs/status.json: invalid JSON: ${error.message}`);
    return errors;
  }
  if (!Array.isArray(status.features)) {
    errors.push('docs/status.json: "features" must be an array');
    return errors;
  }
  const paragraphs = roadmapParagraphs(text);
  const seen = new Set();
  for (const feature of status.features) {
    if (!feature || typeof feature !== 'object') {
      errors.push('docs/status.json: each feature must be an object');
      continue;
    }
    const name = feature.name;
    if (typeof name !== 'string' || name.trim() === '') {
      errors.push('docs/status.json: a feature is missing "name"');
      continue;
    }
    if (seen.has(name)) errors.push(`docs/status.json: feature ${name} is listed more than once`);
    seen.add(name);
    const pkg = packages.find((candidate) => candidate.manifest.name === feature.package);
    if (!pkg) errors.push(`docs/status.json: feature ${name} names unknown package ${feature.package}`);
    if (feature.evidence !== undefined && !EVIDENCE_LEVELS.includes(feature.evidence)) {
      errors.push(`docs/status.json: feature ${name} has unknown evidence "${feature.evidence}"`);
    }
    if (feature.realProjectAcceptance !== undefined && !['open', 'done'].includes(feature.realProjectAcceptance)) {
      errors.push(`docs/status.json: feature ${name} has unknown realProjectAcceptance "${feature.realProjectAcceptance}"`);
    }
    const released = feature.released;
    if (released !== null && released !== undefined) {
      if (typeof released !== 'string') {
        errors.push(`docs/status.json: feature ${name} has an invalid "released" value`);
      } else if (pkg) {
        const changelog = join(rootDir, 'packages', pkg.manifest.name, 'CHANGELOG.md');
        const versions = existsSync(changelog)
          ? read(changelog)
              .split('\n')
              .filter((line) => line.trim().startsWith('## '))
              .map((line) => line.trim().slice(3).split(/\s+/)[0])
          : [];
        if (!versions.includes(released)) {
          errors.push(`docs/status.json: feature ${name} says released ${released}, which is not a version heading in packages/${pkg.manifest.name}/CHANGELOG.md`);
        }
      }
    }
    const terms = [feature.name, feature.label].filter((term) => typeof term === 'string' && term.trim() !== '');
    for (const paragraph of paragraphs) {
      const haystack = paragraph.text.toLowerCase();
      if (!terms.some((term) => haystack.includes(term.toLowerCase()))) continue;
      if (released !== null && released !== undefined && UNRELEASED_CLAIMS.some((pattern) => pattern.test(paragraph.text))) {
        errors.push(`docs/roadmap.md:${paragraph.line}: says ${name} is unreleased, but docs/status.json marks it released in ${released}`);
      }
      if ((feature.evidence !== 'real-project' || feature.realProjectAcceptance === 'open') && REAL_PROJECT_CLAIMS.some((pattern) => pattern.test(paragraph.text))) {
        errors.push(`docs/roadmap.md:${paragraph.line}: claims real-project evidence for ${name}, but docs/status.json says evidence ${feature.evidence ?? 'unknown'} and realProjectAcceptance ${feature.realProjectAcceptance ?? 'unknown'}`);
      }
    }
  }
  return errors;
}

/** Chapter file names a manual index links to: bare ".md" targets, not README.md or links with a folder. */
function chapterLinks(text) {
  const names = new Set();
  for (const match of stripForLinks(text).matchAll(/!?\[[^\]\n]*\]\(([^)\n]+)\)/g)) {
    const target = match[1].trim().split(/\s+/)[0].split('#')[0];
    if (!target || target.includes('/') || !target.endsWith('.md') || target === 'README.md') continue;
    names.add(target);
  }
  return names;
}

const sameNames = (a, b) => [...a].sort().join('\n') === [...b].sort().join('\n');

function checkManual(rootDir) {
  const manual = join(rootDir, 'docs', 'manual');
  if (!existsSync(manual)) return [];
  const errors = [];
  const enReadme = join(manual, 'README.md');
  const zhReadme = join(manual, 'zh-CN', 'README.md');
  if (!existsSync(enReadme)) errors.push('docs/manual/README.md is missing');
  if (!existsSync(zhReadme)) errors.push('docs/manual/zh-CN/README.md is missing');
  const enFiles = readdirSync(manual).filter((name) => name.endsWith('.md') && name !== 'README.md').sort();
  const zhDir = join(manual, 'zh-CN');
  const zhFiles = existsSync(zhDir) ? readdirSync(zhDir).filter((name) => name.endsWith('.md') && name !== 'README.md').sort() : [];
  if (!sameNames(enFiles, zhFiles)) {
    const missing = enFiles.filter((name) => !zhFiles.includes(name));
    const extra = zhFiles.filter((name) => !enFiles.includes(name));
    if (missing.length > 0) errors.push(`docs/manual/zh-CN/: missing chapters: ${missing.join(', ')}`);
    if (extra.length > 0) errors.push(`docs/manual/zh-CN/: chapters not in the English manual: ${extra.join(', ')}`);
  }
  for (const [label, readme, files] of [
    ['docs/manual/README.md', enReadme, enFiles],
    ['docs/manual/zh-CN/README.md', zhReadme, zhFiles],
  ]) {
    if (!existsSync(readme)) continue;
    const linked = chapterLinks(read(readme));
    const unlinked = files.filter((name) => !linked.has(name));
    const missing = [...linked].filter((name) => !files.includes(name));
    if (unlinked.length > 0) errors.push(`${label}: chapters not linked from the index: ${unlinked.join(', ')}`);
    if (missing.length > 0) errors.push(`${label}: links to missing chapters: ${missing.join(', ')}`);
  }
  for (const name of zhFiles) {
    const first = read(join(zhDir, name)).split('\n')[0];
    const match = /^<!-- source: docs\/manual\/(\S+) @ ([0-9a-f]{7,40}) -->$/.exec(first);
    if (!match) {
      errors.push(`docs/manual/zh-CN/${name}: first line must be "<!-- source: docs/manual/<file> @ <commit> -->"`);
    } else if (match[1] !== name || !existsSync(join(manual, match[1]))) {
      errors.push(`docs/manual/zh-CN/${name}: source comment names "${match[1]}", which is not the English chapter`);
    }
  }
  return errors;
}

/** Package names listed in one "## " section's table rows that link to packages/<name>. */
function tablePackages(text, heading) {
  const section = sectionOf(text, heading);
  if (section === null) return null;
  return [...section.matchAll(/^\|\s*\[`([^`]+)`\]\(packages\/[^)]+\)/gm)].map((match) => match[1]);
}

function checkReadmeTables(rootDir) {
  const packages = packagesOf(rootDir);
  if (packages.length === 0) return [];
  const expectedTools = packages.filter((pkg) => pkg.manifest.bin !== undefined).map((pkg) => pkg.manifest.name).sort();
  const expectedLibraries = packages.filter((pkg) => pkg.manifest.bin === undefined).map((pkg) => pkg.manifest.name).sort();
  const errors = [];
  for (const [readmeName, toolHeading, libraryHeading] of [
    ['README.md', 'Tools', 'Libraries'],
    ['README.zh-CN.md', '工具', '库'],
  ]) {
    const file = join(rootDir, readmeName);
    if (!existsSync(file)) continue;
    const text = read(file);
    for (const [heading, expected, kind] of [
      [toolHeading, expectedTools, 'tool'],
      [libraryHeading, expectedLibraries, 'library'],
    ]) {
      const listed = tablePackages(text, heading);
      if (listed === null) {
        errors.push(`${readmeName}: missing section "## ${heading}"`);
        continue;
      }
      const duplicates = listed.filter((name, index) => listed.indexOf(name) !== index);
      for (const name of new Set(duplicates)) errors.push(`${readmeName} ("## ${heading}"): lists ${name} more than once`);
      for (const name of expected) if (!listed.includes(name)) errors.push(`${readmeName} ("## ${heading}"): missing ${kind} ${name}`);
      for (const name of listed) if (!expected.includes(name)) errors.push(`${readmeName} ("## ${heading}"): ${name} is not a ${kind} of this workspace`);
    }
  }
  return errors;
}

function checkMcpTools(rootDir) {
  const server = join(rootDir, 'packages', 'dita-mcp', 'src', 'server.ts');
  const readme = join(rootDir, 'packages', 'dita-mcp', 'README.md');
  if (!existsSync(server) || !existsSync(readme)) return [];
  const source = read(server);
  const registered = [...source.matchAll(/registerTool\(\s*'([a-z_]+)'/g)].map((match) => match[1]);
  if (registered.length === 0) return ['packages/dita-mcp/src/server.ts: no registerTool names found'];
  const errors = [];
  const declared = /export const TOOL_NAMES = \[([^\]]+)\]/.exec(source);
  if (declared) {
    for (const match of declared[1].matchAll(/'([^']+)'/g)) {
      if (!registered.includes(match[1])) errors.push(`packages/dita-mcp/src/server.ts: TOOL_NAMES lists ${match[1]}, which is not registered`);
    }
  }
  const section = sectionOf(read(readme), 'Tools');
  if (section === null) {
    errors.push('packages/dita-mcp/README.md: missing section "## Tools"');
  } else {
    const documented = [...section.matchAll(/^### `([a-z_]+)`/gm)].map((match) => match[1]);
    for (const name of registered) if (!documented.includes(name)) errors.push(`packages/dita-mcp/README.md: no "### \`${name}\`" section for a registered tool`);
    for (const name of documented) if (!registered.includes(name)) errors.push(`packages/dita-mcp/README.md: documents ${name}, which server.ts does not register`);
  }
  for (const relFile of ['docs/manual/05-ai-agent.md', 'docs/manual/zh-CN/05-ai-agent.md']) {
    const file = join(rootDir, relFile);
    if (!existsSync(file)) continue;
    const text = read(file);
    for (const name of registered) if (!text.includes(`\`${name}\``)) errors.push(`${relFile}: MCP tool ${name} is not mentioned`);
  }
  return errors;
}

/** Markdown files describing current usage: root READMEs, the user manual and package READMEs. Plans, changelogs and
 *  process docs are history and may keep the versions they were written with. */
function usageDocs(rootDir) {
  const files = new Set();
  for (const name of ['README.md', 'README.zh-CN.md']) {
    const file = join(rootDir, name);
    if (existsSync(file)) files.add(file);
  }
  const manual = join(rootDir, 'docs', 'manual');
  if (existsSync(manual)) for (const file of walk(manual)) if (file.endsWith('.md')) files.add(file);
  const packages = join(rootDir, 'packages');
  if (existsSync(packages)) {
    for (const entry of readdirSync(packages, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = join(packages, entry.name, 'README.md');
      if (existsSync(file)) files.add(file);
    }
  }
  return [...files].sort();
}

function checkExamples(rootDir) {
  const byName = new Map(packagesOf(rootDir).map((pkg) => [pkg.manifest.name, pkg]));
  const errors = [];
  for (const file of usageDocs(rootDir)) {
    const text = read(file);
    const name = rel(rootDir, file);
    for (const match of text.matchAll(/([a-z][a-z0-9-]*)@(\d+\.\d+\.\d+)/g)) {
      const pkg = byName.get(match[1]);
      if (pkg && pkg.manifest.version !== match[2]) {
        errors.push(`${name}:${lineOf(text, match.index)}: pins ${match[1]}@${match[2]}, package.json has ${pkg.manifest.version}`);
      }
    }
    for (const match of text.matchAll(/\bnpx\s+(?:-y\s+|--yes\s+)?([a-z][a-z0-9-]*)/g)) {
      const pkg = byName.get(match[1]);
      if (pkg && pkg.manifest.bin === undefined) {
        errors.push(`${name}:${lineOf(text, match.index)}: npx ${match[1]} names a library without a command`);
      }
    }
  }
  return errors;
}

const checks = [
  { id: 'links', name: 'Markdown links and heading anchors resolve', run: checkLinks },
  { id: 'roadmap', name: 'Roadmap and docs/status.json agree on versions, releases and evidence', run: checkRoadmap },
  { id: 'manual', name: 'User manual chapters and Chinese translations are complete', run: checkManual },
  { id: 'readme-tables', name: 'README tool and library tables match workspace packages', run: checkReadmeTables },
  { id: 'mcp-tools', name: 'dita-mcp tool list matches server.ts and the user manual', run: checkMcpTools },
  { id: 'examples', name: 'Version pins and npx examples in current usage docs match workspace packages', run: checkExamples },
];

function runDocsChecks(rootDir = root) {
  return checks.map((check) => ({ id: check.id, name: check.name, errors: check.run(rootDir) }));
}

function main() {
  const results = runDocsChecks(root);
  let failures = 0;
  for (const result of results) {
    if (result.errors.length === 0) {
      console.log(`ok   ${result.id}: ${result.name}`);
    } else {
      failures += result.errors.length;
      console.error(`FAIL ${result.id}: ${result.name}`);
      for (const error of result.errors) console.error(`  - ${error}`);
    }
  }
  if (failures > 0) {
    console.error(`\ndocs:check failed: ${failures} problem(s)`);
    process.exit(1);
  }
  console.log(`\ndocs:check passed: ${results.length} checks on ${markdownFiles(root).length} Markdown files`);
}

if (require.main === module) main();

module.exports = { checks, runDocsChecks, markdownFiles, usageDocs, headingSlugs, checkLinks, checkRoadmap, checkManual, checkReadmeTables, checkMcpTools, checkExamples };
