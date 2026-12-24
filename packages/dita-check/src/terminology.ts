// The one-language terminology check: forbidden words and phrases from a term file, matched against the blocks of the
// dita-text feed. It reads one language at a time and never compares a translation with its source.
//
// A term file is a JSON list of rules:
//
//   [
//     { "lang": "en", "forbidden": ["click on", "clicks on"], "use": "click" },
//     { "lang": "zh", "forbidden": ["登陆"], "use": "登录", "allow": ["登陆舰"], "severity": "error" },
//     { "lang": "en", "forbidden": ["Javascript"], "use": "JavaScript", "case": true }
//   ]
//
// `lang` matches the primary tag of the block's language (`en` covers `en-US`). `case` is ignored by default;
// `case: true` makes the match case-sensitive. Text and terms are NFKC-normalised. A term written in Han characters
// matches as a substring; any other matches only as a whole word. `allow` lists longer phrases that hold the term and
// are right. URLs are not prose and are skipped. Repeats of a rule in one block are one finding, with the count in its
// message only when it is above one. The message holds the rule's words and the replacement and no path or line, so a
// baseline entry depends on the file, the rule and the replacement.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FeedRecord } from 'dita-text';

export const TERMINOLOGY_CATEGORY = 'terminology';

export type TermSeverity = 'warning' | 'error';

export interface TermRule {
  lang: string;
  forbidden: string[];
  use: string;
  /** True: match case-sensitively. False (the default): ignore case. */
  case: boolean;
  allow: string[];
  severity: TermSeverity;
}

export interface TermFinding {
  /** Relative to the root, with "/", as the feed reports it. */
  file: string;
  line: number;
  severity: TermSeverity;
  category: typeof TERMINOLOGY_CATEGORY;
  message: string;
}

/** A term file is wrong. The message starts with its path and names the rule or key. */
export class TermsError extends Error {}

const RULE_KEYS = ['lang', 'forbidden', 'use', 'case', 'allow', 'severity'];
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A phrase or a list of phrases; `min` 1 for a rule that must forbid something, 0 for `allow`. */
function phrases(value: unknown, where: string, min: number, fail: (message: string) => never): string[] {
  if (typeof value === 'string') {
    if (value.trim() === '') return fail(`${where} must be a phrase, as a string`);
    return [value.trim()];
  }
  if (!Array.isArray(value)) return fail(`${where} must be a phrase, or a list of phrases`);
  if (value.length < min) return fail(`${where} must not be empty`);
  return value.map((raw, i) => {
    if (typeof raw !== 'string' || raw.trim() === '') return fail(`${where}[${i}] must be a phrase, as a string`);
    return raw.trim();
  });
}

/** Reads a term file strictly: an unknown key, a missing field or a value of the wrong type is an error. */
export function parseTerms(text: string, file: string): TermRule[] {
  const abs = resolve(file);
  const fail = (message: string): never => {
    throw new TermsError(`${abs}: ${message}`);
  };
  let data: unknown;
  try {
    // A byte order mark is not part of the JSON, as for dita-check.json.
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (err) {
    return fail(`not valid JSON (${err instanceof Error ? err.message : String(err)})`);
  }
  if (!Array.isArray(data)) return fail('must be a list of rules');

  return data.map((raw, i): TermRule => {
    const where = `rules[${i}]`;
    if (!isObject(raw)) return fail(`${where} must be an object`);
    for (const key of Object.keys(raw)) {
      if (!RULE_KEYS.includes(key)) fail(`${where}: unknown key "${key}" (known: ${RULE_KEYS.join(', ')})`);
    }
    const lang = raw.lang;
    if (typeof lang !== 'string' || lang.trim() === '') return fail(`${where}.lang must be a language code, as a string`);
    if (raw.forbidden === undefined) return fail(`${where}.forbidden is missing`);
    const forbidden = phrases(raw.forbidden, `${where}.forbidden`, 1, fail);
    const useRaw = raw.use;
    if (typeof useRaw !== 'string' || useRaw.trim() === '') return fail(`${where}.use must be a phrase, as a string`);
    const use = useRaw.trim();
    if (raw.case !== undefined && typeof raw.case !== 'boolean') return fail(`${where}.case must be true or false`);
    const allow = raw.allow === undefined ? [] : phrases(raw.allow, `${where}.allow`, 0, fail);
    if (raw.severity !== undefined && raw.severity !== 'warning' && raw.severity !== 'error') {
      return fail(`${where}.severity must be "warning" or "error"`);
    }
    const severity: TermSeverity = raw.severity === 'error' ? 'error' : 'warning';
    const exact = raw.case === true;
    forbidden.forEach((form, j) => {
      if (normalizePhrase(form, exact) !== normalizePhrase(use, exact)) return;
      const hint = !exact && form !== use ? '; set "case": true to forbid only this spelling' : '';
      fail(`${where}.forbidden[${j}] matches "use" itself, so correct text would be reported${hint}`);
    });
    // An allowed phrase that is only the forbidden form covers every place it is written.
    allow.forEach((phrase, k) => {
      const j = forbidden.findIndex((form) => normalizePhrase(form, exact) === normalizePhrase(phrase, exact));
      if (j >= 0) fail(`${where}.allow[${k}] matches forbidden[${j}] itself, so that form would never be reported`);
    });
    return { lang: lang.trim(), forbidden, use, case: exact, allow, severity };
  });
}

export function loadTerms(file: string): TermRule[] {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    throw new TermsError(`${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return parseTerms(text, file);
}

interface CompiledForm {
  /** NFKC-normalised, white space collapsed, case folded unless the rule is case-sensitive. */
  match: string;
  /** The form as written in the rule, for the message. */
  label: string;
}

interface CompiledRule {
  rule: TermRule;
  forms: CompiledForm[];
  allow: string[];
}

/**
 * NFKC, soft hyphens and zero-width characters dropped, typographic apostrophes made plain, white space collapsed, and none between two Han
 * characters: a wrapped source line must not split a word.
 */
const normalizeText = (text: string): string =>
  text
    .normalize('NFKC')
    .replace(/[\u00AD\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/(?<=\p{Script=Han}) (?=\p{Script=Han})/gu, '')
    .trim();

const normalizePhrase = (phrase: string, caseSensitive: boolean): string => {
  const normalized = normalizeText(phrase);
  return caseSensitive ? normalized : normalized.toLowerCase();
};

const compile = (rules: readonly TermRule[]): CompiledRule[] =>
  rules.map((rule) => {
    const forms: CompiledForm[] = [];
    const seen = new Set<string>();
    for (const label of rule.forbidden) {
      const match = normalizePhrase(label, rule.case);
      if (match === '' || seen.has(match)) continue;
      seen.add(match);
      forms.push({ match, label });
    }
    const right = normalizePhrase(rule.use, rule.case);
    // A replacement that holds a forbidden form ("log in" for "log") is right where it is written.
    const own = forms.some((form) => right !== form.match && right.includes(form.match)) ? [rule.use] : [];
    const allow = [...new Set([...rule.allow, ...own].map((phrase) => normalizePhrase(phrase, rule.case)).filter((phrase) => phrase !== ''))];
    return { rule, forms, allow };
  });

const normalizeLang = (lang: string): string => lang.normalize('NFKC').trim().toLowerCase().replace(/_/g, '-');

/** `en` covers `en`, `en-US` and `en-GB`; `en-US` covers only that region and its subtags. */
function langMatches(blockLang: string | null, ruleLang: string): boolean {
  if (blockLang === null) return false;
  const block = normalizeLang(blockLang);
  const rule = normalizeLang(ruleLang);
  return block === rule || block.startsWith(`${rule}-`);
}

const HAN = /\p{Script=Han}/u;
const WORD = /[\p{L}\p{N}\p{M}_]/u;

/** A word character that belongs to a script which separates words. Han does not separate its words with spaces. */
const isWordChar = (char: string): boolean => char !== '' && WORD.test(char) && !HAN.test(char);

const charBefore = (text: string, at: number): string => {
  if (at <= 0) return '';
  const low = text.charCodeAt(at - 1);
  if (low >= 0xdc00 && low <= 0xdfff && at >= 2) {
    const high = text.charCodeAt(at - 2);
    if (high >= 0xd800 && high <= 0xdbff) return text.slice(at - 2, at);
  }
  return text.slice(at - 1, at);
};

const charAfter = (text: string, at: number): string => {
  if (at >= text.length) return '';
  const cp = text.codePointAt(at);
  return cp === undefined ? '' : String.fromCodePoint(cp);
};

/** Whole words where the script separates them; Han edges match inside a run of characters. */
function boundariesOk(text: string, start: number, end: number, form: string): boolean {
  const chars = [...form];
  const first = chars[0] ?? '';
  const last = chars[chars.length - 1] ?? '';
  if (isWordChar(first) && isWordChar(charBefore(text, start))) return false;
  if (isWordChar(last) && isWordChar(charAfter(text, end))) return false;
  return true;
}

/** Where the URLs of a text are, with the punctuation that ends a sentence left out of the URL. */
function urlRanges(text: string): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  // A scheme or `www.` URL, or a bare domain followed by a path, such as `github.com/dita-ot/ext-plugins`. Only the
  // ASCII characters of a URL are taken, so that Chinese written against a URL is still read. A domain without a path
  // is not taken: `asp.net` and `Socket.io` are names, and `build.config` is a file.
  const pattern =
    /(?:(?:[a-z][a-z0-9+.-]*:\/\/|www\.)[a-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+|\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|org|net|edu|gov|int|mil|io|dev|app|co|cn|uk|de|fr|jp|au|ca|info|biz|tv|me|ai|tech|xyz|online|site|cloud|shop|blog|wiki|tools|run|rs|gg|fm|sh|to)(?::\d+)?\/[a-z0-9\-._~:/?#[\]@!$&'()*+,;=%]*)/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const kept = match[0].replace(/[.,;:!?)\]}]+$/, '');
    if (kept !== '') found.push([match.index, match.index + kept.length]);
  }
  return found;
}

/** Every occurrence of an allowed phrase in a text, as ranges. A Latin edge must be a word edge, as for a term. */
function allowRanges(text: string, phrases: readonly string[]): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  for (const phrase of phrases) {
    if (phrase === '') continue;
    let from = 0;
    while (from <= text.length) {
      const at = text.indexOf(phrase, from);
      if (at < 0) break;
      if (boundariesOk(text, at, at + phrase.length, phrase)) found.push([at, at + phrase.length]);
      from = at + 1;
    }
  }
  return found;
}

const inside = (ranges: ReadonlyArray<[number, number]>, start: number, end: number): boolean =>
  ranges.some(([from, to]) => from <= start && end <= to);

/**
 * The findings of `rules` in the records of a feed. Pure: the same records and rules always give the same findings,
 * in the order of the records and then of the rules.
 */
export function matchTerms(records: readonly FeedRecord[], rules: readonly TermRule[]): TermFinding[] {
  const compiled = compile(rules);
  const findings: TermFinding[] = [];

  for (const record of records) {
    if (record.text === '') continue;
    const base = normalizeText(record.text);
    if (base === '') continue;
    for (const { rule, forms, allow } of compiled) {
      if (forms.length === 0 || !langMatches(record.lang, rule.lang)) continue;
      const search = rule.case ? base : base.toLowerCase();
      const allowed = allow.length === 0 ? [] : allowRanges(search, allow);
      const urls = urlRanges(search);
      // Longer forms first, and no character is counted twice: "click on" is not also a match of "click".
      const taken: Array<[number, number]> = [];
      const hits = new Set<CompiledForm>();
      for (const form of [...forms].sort((x, y) => y.match.length - x.match.length)) {
        let from = 0;
        while (true) {
          const at = search.indexOf(form.match, from);
          if (at < 0) break;
          // One character on after a rejected match: the next one may overlap it.
          from = at + 1;
          const end = at + form.match.length;
          if (taken.some(([start, stop]) => at < stop && end > start)) continue;
          if (!boundariesOk(search, at, end, form.match)) continue;
          if (inside(urls, at, end) || inside(allowed, at, end)) continue;
          taken.push([at, end]);
          hits.add(form);
          from = end;
        }
      }
      const count = taken.length;
      const matched = forms.filter((form) => hits.has(form)).map((form) => form.label);

      if (count === 0) continue;
      const listed = matched.length === 1 ? `"${matched[0]}"` : matched.map((word) => `"${word}"`).join(', ');
      const times = count > 1 ? ` (${count} times)` : '';
      findings.push({
        file: record.file,
        line: record.line,
        severity: rule.severity,
        category: TERMINOLOGY_CATEGORY,
        message: `Use "${rule.use}" instead of ${listed}${times}`,
      });
    }
  }
  return findings;
}
