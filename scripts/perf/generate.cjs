'use strict';

// A DITA project made of nothing but a seed, for `npm run perf`. The same seed and sizes give the same files, byte
// for byte, on every machine: the random numbers come from the small generator below and never from Math.random,
// the clock or the file system, and every file is written with "\n". What it writes is described by the manifest it
// returns, which is where the perf run takes the counts it checks.
//
// The project: a root map that includes one map per group of topics, topics in a folder per group, keys (one set
// per map) used from topics, conrefs into one shared topic, cross references between topics, and a fixed set of
// defects: references that can be repaired, references that cannot, a name that exists twice, undefined keys.

const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = { seed: 20260101, topics: 3000, maps: 50 };
const KEYS_PER_MAP = 10;
const SHARED_PARAGRAPHS = 20;
/** The defects, whatever the size of the project; a project too small to hold them is refused. */
const DEFECTS = { moved: 8, nowhere: 4, ambiguous: 2, undefinedKeys: 5 };

const WORDS = (
  'alpha beam cable dial engine frame gauge hinge input joint kernel lever mesh node orbit panel query relay solver ' +
  'torque unit valve wave axis yield zone boundary contact damping element flux grid load mode normal pressure'
).split(' ');

/** mulberry32: a 32-bit generator that is the same in every JavaScript engine, as it is made of integer steps only. */
function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (n) => Math.floor(next() * n), chance: (p) => next() < p };
}

const pad = (n, width) => String(n).padStart(width, '0');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

function generate(dir, options = {}) {
  const { seed, topics, maps } = { ...DEFAULTS, ...options };
  const perMap = Math.floor(topics / maps);
  const needed = DEFECTS.moved + DEFECTS.nowhere + DEFECTS.ambiguous + DEFECTS.undefinedKeys;
  if (!Number.isInteger(topics) || !Number.isInteger(maps) || maps < 2 || perMap < 2 || maps * perMap < needed) {
    throw new Error(`a project of ${topics} topics in ${maps} maps is too small: it needs at least 2 maps, 2 topics in each, and ${needed} topics in all`);
  }
  const total = maps * perMap;
  const random = rng(seed);
  const sentence = () => `${Array.from({ length: 6 + random.int(8) }, () => WORDS[random.int(WORDS.length)]).join(' ')}.`;
  const topicName = (m, i) => `t${pad(m * perMap + i, 5)}`;
  const topicPath = (m, i) => `topics/g${pad(m, 3)}/${topicName(m, i)}.dita`;

  // Which topics carry which defect: distinct topics, chosen by the seed, so that a topic holds at most one.
  const order = Array.from({ length: total }, (_, i) => i);
  for (let i = total - 1; i > 0; i--) {
    const j = random.int(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  let taken = 0;
  const pick = (n) => order.slice(taken, (taken += n));
  const moved = pick(DEFECTS.moved);
  const nowhere = pick(DEFECTS.nowhere);
  const ambiguous = pick(DEFECTS.ambiguous);
  const undefinedKeys = pick(DEFECTS.undefinedKeys);
  const defect = new Map();
  for (const [n, list] of [['moved', moved], ['nowhere', nowhere], ['ambiguous', ambiguous], ['undefined', undefinedKeys]]) {
    list.forEach((index, k) => defect.set(index, { kind: n, k }));
  }

  const files = new Map();
  const put = (rel, text) => files.set(rel, text.endsWith('\n') ? text : `${text}\n`);
  const head = (root) => `<?xml version="1.0" encoding="UTF-8"?>\n${root}`;

  let blocks = 0; // the text blocks that dita-text should find, counted as they are written
  let conrefs = 0; // text brought in from the shared topic: not in the feed of dita-text, but in the index of dita-search
  const manifestDefects = { moved: [], nowhere: [], ambiguous: [], undefinedKeys: [] };

  for (let m = 0; m < maps; m++) {
    const g = pad(m, 3);
    const keys = Array.from({ length: KEYS_PER_MAP }, (_, k) => `k${g}-${k}`);
    const refs = [];
    for (let i = 0; i < perMap; i++) {
      const index = m * perMap + i;
      const id = topicName(m, i);
      const d = defect.get(index);
      const body = [];
      // A paragraph that is only a conref has no text of its own: dita-text leaves what it brings in where it is written.
      const addBlock = (xml, counts = true) => {
        body.push(`    ${xml}`);
        if (counts) blocks++;
      };
      blocks += 2; // the title and the short description
      for (let p = 0, n = 2 + random.int(3); p < n; p++) addBlock(`<p class="- topic/p ">${esc(sentence())}</p>`);
      if (random.chance(0.3)) {
        const key = keys[random.int(KEYS_PER_MAP)];
        addBlock(`<p class="- topic/p ">Set <ph class="- topic/ph " keyref="${key}"/> before you start.</p>`);
      }
      if (random.chance(0.1)) {
        addBlock(`<p class="- topic/p " conref="../../shared/shared.dita#shared/p${random.int(SHARED_PARAGRAPHS)}"/>`, false);
        conrefs++;
      }
      if (random.chance(0.3)) {
        // A reference to a topic that is there: the next one of the same map, or the first of the next map.
        const to = i + 1 < perMap ? topicPath(m, i + 1) : topicPath((m + 1) % maps, 0);
        addBlock(`<p class="- topic/p ">${esc(sentence())} See <xref class="- topic/xref " href="../../${to}">next</xref>.</p>`);
      }
      if (random.chance(0.2)) {
        body.push('    <ul class="- topic/ul ">');
        for (let l = 0, n = 2 + random.int(3); l < n; l++) {
          body.push(`      <li class="- topic/li ">${esc(sentence())}</li>`);
          blocks++;
        }
        body.push('    </ul>');
      }
      if (d) {
        const where = topicPath(m, i);
        if (d.kind === 'moved') {
          // The topic is in this map's folder; the reference names another folder, so the name is found once elsewhere.
          const target = d.k === 0 ? (index + 1) % total : (index + 7) % total;
          const tm = Math.floor(target / perMap);
          const wrong = `g${pad((tm + 1) % maps, 3)}`;
          addBlock(`<p class="- topic/p ">Moved: <xref class="- topic/xref " href="../${wrong}/${topicName(tm, target % perMap)}.dita">there</xref>.</p>`);
          manifestDefects.moved.push({ file: where, target: `topics/${wrong}/${topicName(tm, target % perMap)}.dita`, to: topicPath(tm, target % perMap) });
        } else if (d.kind === 'nowhere') {
          const name = `never-${d.k}.dita`;
          addBlock(`<p class="- topic/p ">Gone: <xref class="- topic/xref " href="../g000/${name}">gone</xref>.</p>`);
          manifestDefects.nowhere.push({ file: where, target: `topics/g000/${name}` });
        } else if (d.kind === 'ambiguous') {
          const name = `twice-${d.k}.dita`;
          for (const side of ['g000', 'g001']) put(`topics/${side}/${name}`, head(`<topic class="- topic/topic " id="twice-${d.k}">\n  <title class="- topic/title ">Twice ${d.k}</title>\n</topic>`));
          addBlock(`<p class="- topic/p ">Twice: <xref class="- topic/xref " href="../g002/${name}">twice</xref>.</p>`);
          manifestDefects.ambiguous.push({ file: where, target: `topics/g002/${name}`, candidates: [`topics/g000/${name}`, `topics/g001/${name}`] });
        } else {
          addBlock(`<p class="- topic/p ">Needs <ph class="- topic/ph " keyref="undefined-${d.k}"/>.</p>`);
          manifestDefects.undefinedKeys.push({ file: where, key: `undefined-${d.k}` });
        }
      }
      put(
        topicPath(m, i),
        head(
          `<topic class="- topic/topic " id="${id}" xml:lang="en">\n  <title class="- topic/title ">${esc(sentence())}</title>\n` +
            `  <shortdesc class="- topic/shortdesc ">${esc(sentence())}</shortdesc>\n  <body class="- topic/body ">\n${body.join('\n')}\n  </body>\n</topic>`,
        ),
      );
      refs.push(`  <topicref class="- map/topicref " href="../${topicPath(m, i)}"/>`);
    }
    const keydefs = keys.map(
      (key, k) =>
        `  <keydef class="+ map/topicref mapgroup-d/keydef " keys="${key}"><topicmeta class="- map/topicmeta "><keywords class="- topic/keywords "><keyword class="- topic/keyword ">${WORDS[(m + k) % WORDS.length]}-${k}</keyword></keywords></topicmeta></keydef>`,
    );
    put(`maps/m${g}.ditamap`, head(`<map class="- map/map " xml:lang="en">\n  <title class="- topic/title ">Map ${g}</title>\n${keydefs.join('\n')}\n${refs.join('\n')}\n</map>`));
  }

  const shared = Array.from({ length: SHARED_PARAGRAPHS }, (_, p) => `    <p class="- topic/p " id="p${p}">${esc(sentence())}</p>`);
  blocks += 1 + SHARED_PARAGRAPHS; // the title and the paragraphs of the shared topic
  put('shared/shared.dita', head(`<topic class="- topic/topic " id="shared" xml:lang="en">\n  <title class="- topic/title ">Shared</title>\n  <body class="- topic/body ">\n${shared.join('\n')}\n  </body>\n</topic>`));

  const mapRefs = Array.from({ length: maps }, (_, m) => `  <topicref class="- map/topicref " href="maps/m${pad(m, 3)}.ditamap" format="ditamap"/>`);
  put(
    'main.ditamap',
    head(
      `<map class="- map/map " xml:lang="en">\n  <title class="- topic/title ">Perf project</title>\n` +
        `  <topicref class="- map/topicref " href="shared/shared.dita" processing-role="resource-only"/>\n${mapRefs.join('\n')}\n</map>`,
    ),
  );

  for (const [rel, text] of files) {
    const file = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }

  return {
    seed,
    maps,
    topics: total,
    // The DITA files the tools read: the topics, the shared topic, the maps and the root map. (The two copies of each
    // name that exists twice are in the project but in no map.)
    read: total + 1 + maps + 1,
    files: files.size,
    textBlocks: blocks,
    conrefs,
    sharedParagraphs: SHARED_PARAGRAPHS,
    defects: manifestDefects,
  };
}

module.exports = { generate, DEFAULTS, DEFECTS };
