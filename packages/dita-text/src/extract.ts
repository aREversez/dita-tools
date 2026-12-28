// The text of one resolved topic, as blocks: one record per paragraph, list item, title, table cell and so on, with
// the inline markup flattened into the text around it. Reads the tree of core's `resolveTopicXml`, where each
// node names the file and range it is written in.
//
// What is reported, and what is not:
//   - A block is an element whose base type can hold running text (`topic/p`, `topic/li`, `topic/title`, ...).
//     The base type, not the tag, decides, so a specialization with its `@class` written (`- topic/p my/foo `) is
//     a paragraph. `cmd` is a block too, although its base type is a phrase: a step's command is the sentence a
//     term check wants, and it would otherwise be run into the text of its step.
//   - A block inside a block is its own record, in document order after the block it is in. The text a block
//     holds directly (`<li>text <p>more</p> tail</li>`) is one record without the nested block's words.
//   - Inline elements (`b`, `ph`, `codeph`, `xref`, ...) add their text to the block. Text a key supplied is part
//     of the sentence and is listed in `keys`.
//   - Code blocks, comments, index terms, the prolog and other content that is not prose are left out, and so are
//     the shape and coordinates of an image map area (the text of its link stays).
//   - Content brought in by a conref (`reusedAt`) is left out: it is reported once, in the topic where it is
//     written. So a conref to a topic that no map reaches reports its text nowhere.
//   - Elements the DITAVAL excludes are left out with everything below them.
//
// That is what the feed means and what the defaults do. The search mode (`reused: 'include'`, `code: 'include'`, see
// `ExtractOptions`) answers a different question, "what does a reader of this topic see", so it reports reused content
// where it appears, and code blocks; it is chosen by the caller and never by a default.

import type { DitavalFilter, ResolvedNode } from '@dita-viewer/core';

/** One block of text. `file` is absolute; `line` counts from 1 and is the line the element starts on. */
export interface TextBlock {
  file: string;
  line: number;
  /** The tag as written. */
  element: string;
  /** The element's `@id`, when it has one. */
  id?: string;
  /** From `@xml:lang` on the element or the nearest ancestor that has it; then the map's; then the one the run was told. */
  lang: string | null;
  /** The text with every run of white space made one space. Never empty. */
  text: string;
  /** The keys that supplied some of the text, in the order they appear. */
  keys?: string[];
}

export interface ExtractOptions {
  /** The language of text no `@xml:lang` covers. */
  defaultLang: string | null;
  /** The DITAVAL of the run; undefined when there is none. */
  filter?: DitavalFilter;
  /**
   * `skip` (the default): content a conref brought in is left out, to be reported where it is written.
   * `include`: it is reported where it appears. `file` and `line` of such a block are the topic that reuses it and the
   * line of the element that does; the block says where the text is written in `reuse` of its context.
   */
  reused?: 'skip' | 'include';
  /** `skip` (the default): code blocks are left out. `include`: each is a block of `kind: 'code'`, with its line breaks. */
  code?: 'skip' | 'include';
  /**
   * `keep` (the default): code-like inline elements (`codeph`, `filepath`, `cmdname`, `varname`, `apiname`, `option`)
   * add their text to the sentence like any other inline markup. `omit`: they are left out, as code blocks are, so a
   * term check does not take a file name, command name or option name for prose.
   */
  inlineCode?: 'keep' | 'omit';
  /** Where a key is defined; with `reused: 'include'`, the `reuse` of a block whose text a key supplied. */
  keyAt?: (keyref: string) => { file: string; line: number } | undefined;
}

/** Where in the text of a block the words of one key are: offsets, end excluded. */
export interface KeySpan {
  key: string;
  start: number;
  end: number;
}

/** What `context` is told about a block. */
export interface BlockContext {
  node: ResolvedNode;
  /** The elements above the block, outermost first; the first is the topic that was resolved. */
  ancestors: readonly ResolvedNode[];
  kind: 'prose' | 'code';
  /** Where the block's text is written, when it is not where the block appears (`reused: 'include'` only). */
  reuse?: { file: string; line: number };
  /** The text of any element, under the same rules as the blocks: keys filled in, the DITAVAL applied, code left as `code` says. */
  textOf: (node: ResolvedNode) => string;
  /** Where the text keys supplied is in the block's text, in order. */
  keySpans: KeySpan[];
}

/** Base types that hold running text, or can hold some beside the elements below them. */
const BLOCKS: ReadonlySet<string> = new Set([
  'topic/title',
  'topic/navtitle',
  'topic/searchtitle',
  'topic/shortdesc',
  'topic/abstract',
  'topic/desc',
  'topic/p',
  'topic/lq',
  'topic/lines',
  'topic/note',
  'topic/li',
  'topic/sli',
  'topic/dt',
  'topic/dd',
  'topic/dthd',
  'topic/ddhd',
  'topic/entry',
  'topic/stentry',
  'topic/itemgroup',
  'topic/fn',
  'topic/alt',
  'topic/linktext',
  'topic/body',
  'topic/section',
  'topic/example',
  'topic/div',
  'topic/bodydiv',
  'topic/sectiondiv',
  // Core's tag map gives these their own base type, though their DTD classes are the block types above:
  // `glossterm` topic/title, `glossdef` topic/abstract, `pt`/`pd` topic/dt/dd, `hazardstatement` topic/note,
  // `typeofhazard`/`consequence`/`howtoavoid` topic/li.
  'topic/glossterm',
  'topic/glossdef',
  'topic/pt',
  'topic/pd',
  'topic/hazardstatement',
  'topic/typeofhazard',
  'topic/consequence',
  'topic/howtoavoid',
]);

/** Class tokens (from `@class`) that make a block of an element whose base type is not one. */
const BLOCK_TOKENS: ReadonlySet<string> = new Set(['task/cmd']);

/** Base types of code: left out by default, blocks of their own when the code is asked for. */
const CODE: ReadonlySet<string> = new Set(['topic/pre', 'topic/codeblock', 'topic/screen', 'topic/msgblock']);

/** Base types of code written inside a sentence, left out when `inlineCode: 'omit'` is asked for. */
const INLINE_CODE: ReadonlySet<string> = new Set([
  'topic/codeph',
  'topic/filepath',
  'topic/cmdname',
  'topic/varname',
  'topic/apiname',
  'topic/option',
  'topic/parmname',
  'topic/userinput',
  'topic/systemoutput',
]);

/** Base types whose whole subtree is not prose, and not code either. */
const SKIPPED: ReadonlySet<string> = new Set([
  'topic/draft-comment',
  'topic/required-cleanup',
  'topic/prolog',
  'topic/indexterm',
  'topic/data',
  'topic/foreign',
  'topic/unknown',
  'topic/object',
  'topic/sort-as',
]);

/** The parts of an image map area that are geometry and not words: `rect`, `10,20,30,40`. */
const isGeometry = (node: ResolvedNode): boolean =>
  node.classTokens === undefined
    ? node.tagName === 'shape' || node.tagName === 'coords'
    : node.classTokens.includes('ut-d/shape') || node.classTokens.includes('ut-d/coords');

const isArea = (node: ResolvedNode): boolean =>
  node.classTokens === undefined ? node.tagName === 'area' : node.classTokens.includes('ut-d/area');

const isBlock = (node: ResolvedNode): boolean =>
  (node.baseType !== undefined && BLOCKS.has(node.baseType)) ||
  (node.classTokens !== undefined && node.classTokens.some((t) => BLOCK_TOKENS.has(t))) ||
  // Without a written @class the base type comes from the tag, and `cmd` has none that says "text".
  (node.classTokens === undefined && node.tagName === 'cmd');

const isCode = (node: ResolvedNode): boolean => node.baseType !== undefined && CODE.has(node.baseType);

/** U+FFFC, the object replacement character: stands for inline code that was left out. */
const OMITTED = '\uFFFC';

/** U+FEFF goes first: `\s` matches it, so a word it was pasted into would be split in two. */
const normalize = (text: string): string => text.replace(/\uFEFF/g, '').replace(/\s+/g, ' ').trim();

/** A piece of a block's text as it is gathered, with the key that supplied it. */
interface Part {
  text: string;
  key?: string;
}

const joined = (parts: readonly Part[]): string => parts.map((p) => p.text).join('');

/** The parts without the white space before the first word and after the last. */
function trimmed(parts: readonly Part[]): Part[] {
  const out = parts.map((p) => ({ ...p }));
  for (const p of out) {
    p.text = p.text.trimStart();
    if (p.text !== '') break;
  }
  for (let i = out.length - 1; i >= 0; i--) {
    out[i].text = out[i].text.trimEnd();
    if (out[i].text !== '') break;
  }
  return out;
}

/**
 * Where the words of each key are in the tidied text. The tidying only takes away white space, so the text up to and
 * including a character that is none, tidied, ends where that character is in the whole.
 */
function keySpansOf(parts: readonly Part[], raw: string, tidy: (text: string) => string): KeySpan[] {
  const spans: KeySpan[] = [];
  let at = 0;
  for (const part of parts) {
    const from = at;
    at += part.text.length;
    if (part.key === undefined || part.text.trim() === '') continue;
    const first = from + part.text.length - part.text.trimStart().length;
    const last = from + part.text.trimEnd().length;
    spans.push({ key: part.key, start: tidy(raw.slice(0, first + 1)).length - 1, end: tidy(raw.slice(0, last)).length });
  }
  return spans;
}

/** Code keeps its line breaks and indentation; what goes is the space at the end of a line and the blank lines around it. */
const normalizeCode = (text: string): string =>
  text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/^\n+|\n+$/g, '');

/**
 * The blocks of `root`, in document order. With `context`, each block also carries what the callback returns for it,
 * after the fields of a `TextBlock`; the feed does not use it.
 */
export function extractBlocks(root: ResolvedNode, options: ExtractOptions): TextBlock[];
export function extractBlocks<E extends object>(root: ResolvedNode, options: ExtractOptions & { context: (c: BlockContext) => E }): (TextBlock & E)[];
export function extractBlocks(root: ResolvedNode, options: ExtractOptions & { context?: (c: BlockContext) => object }): TextBlock[] {
  const out: TextBlock[] = [];
  const { filter, context } = options;
  const withReused = options.reused === 'include';
  const withCode = options.code === 'include';
  const omitInlineCode = options.inlineCode === 'omit';

  const langOf = (node: ResolvedNode, inherited: string | null): string | null => {
    const written = node.attributes?.['xml:lang'];
    // An empty xml:lang says "no language", which is what the element inherits otherwise too.
    return written === undefined || written === '' ? inherited : written;
  };
  const skipped = (node: ResolvedNode): boolean =>
    node.baseType !== undefined && (SKIPPED.has(node.baseType) || (!withCode && CODE.has(node.baseType)));
  const omitted = (node: ResolvedNode): boolean =>
    omitInlineCode && node.baseType !== undefined && INLINE_CODE.has(node.baseType);
  const left = (node: ResolvedNode): boolean =>
    node.type !== 'element' ||
    (node.reusedAt !== undefined && !withReused) ||
    skipped(node) ||
    omitted(node) ||
    isGeometry(node) ||
    (filter !== undefined && node.attributes !== undefined && filter.excludes(node.attributes));
  const blockish = (node: ResolvedNode): boolean => isBlock(node) || (withCode && isCode(node));

  // The elements above the one being read, outermost first. Only `context` looks at it.
  const path: ResolvedNode[] = [];

  /** The text below `node`, as a block would read it. Used for titles. */
  function textOf(node: ResolvedNode): string {
    const parts: string[] = [];
    const walk = (parent: ResolvedNode): void => {
      for (const child of parent.children) {
        if (child.type === 'text') {
          if (child.reusedAt === undefined || withReused) parts.push(child.text ?? '');
        } else if (!left(child)) {
          const spaced = blockish(child);
          if (spaced) parts.push(' ');
          walk(child);
          if (spaced) parts.push(' ');
        }
      }
    };
    walk(node);
    return normalize(parts.join(''));
  }

  /** Base type of a menu cascade, whose levels a reader sees separated ("File > Save As"), not run together. */
  const isMenucascade = (node: ResolvedNode): boolean => node.baseType === 'topic/menucascade' || (node.baseType === undefined && node.tagName === 'menucascade');

  /** Outside a block: look for the blocks below. Text that no block holds is not reported. */
  function scan(parent: ResolvedNode, lang: string | null): void {
    for (const child of parent.children) {
      if (left(child)) continue;
      if (blockish(child)) block(child, lang);
      else {
        path.push(child);
        scan(child, langOf(child, lang));
        path.pop();
      }
    }
  }

  function block(node: ResolvedNode, inherited: string | null): void {
    const lang = langOf(node, inherited);
    const code = withCode && isCode(node);
    // The record goes before the blocks inside it, which are found while its text is read.
    const slot = out.length;
    out.push(undefined as unknown as TextBlock);
    const parts: Part[] = [];
    const keys: string[] = [];
    // The first piece of reused text this block holds directly: where `reuse` points when the block itself is not reused.
    let firstReused: ResolvedNode | undefined;

    // One level of a menu cascade, flattened like any inline content but kept as a piece of its own.
    const menuPiece = (piece: ResolvedNode): Part[] => {
      if (piece.type === 'text') {
        if (piece.reusedAt !== undefined) {
          if (!withReused) return [];
          firstReused ??= piece;
        }
        if (piece.fromKey !== undefined && !keys.includes(piece.fromKey)) keys.push(piece.fromKey);
        return [{ text: piece.text ?? '', key: piece.fromKey }];
      }
      if (left(piece)) return [];
      path.push(piece);
      const found = piece.children.flatMap(menuPiece);
      path.pop();
      return found;
    };

    path.push(node);
    const inline = (parent: ResolvedNode, here: string | null): void => {
      for (const child of parent.children) {
        if (child.type === 'text') {
          if (child.reusedAt !== undefined) {
            if (!withReused) continue;
            firstReused ??= child;
          }
          parts.push({ text: child.text ?? '', key: child.fromKey });
          if (child.fromKey !== undefined && !keys.includes(child.fromKey)) keys.push(child.fromKey);
        } else if (omitted(child)) {
          // A mark where code was, so that the words on its two sides are not read as one phrase.
          parts.push({ text: OMITTED });
        } else if (!left(child)) {
          // Nothing is a block inside code: a code block's own elements (`b`, `ph`, `varname`) are part of its text.
          if (!code && blockish(child)) {
            // A space on each side: the words of two blocks must not run together.
            parts.push({ text: ' ' });
            block(child, here);
            parts.push({ text: ' ' });
          } else if (!code && isMenucascade(child)) {
            path.push(child);
            const pieces = child.children.map(menuPiece).filter((piece) => normalize(joined(piece)) !== '');
            path.pop();
            pieces.forEach((piece, i) => {
              if (i > 0) parts.push({ text: ' > ' });
              parts.push(...trimmed(piece));
            });
          } else {
            // The areas of an image map are apart on the picture, however the source is laid out.
            if (isArea(child)) parts.push({ text: ' ' });
            path.push(child);
            inline(child, langOf(child, here));
            path.pop();
            if (isArea(child)) parts.push({ text: ' ' });
          }
        }
      }
    };
    inline(node, lang);
    path.pop();

    const tidy = code ? normalizeCode : normalize;
    const raw = joined(parts);
    const text = tidy(raw);
    if (text.replaceAll(OMITTED, '').trim() === '') {
      out.splice(slot, 1);
      return;
    }
    const id = node.attributes?.id;
    // Reused content appears where the element that brought it is; its own file and line are where it is written.
    const appears = withReused && node.reusedAt !== undefined;
    const written = appears ? node : firstReused;
    // A conref says more than a key: it is where the sentence is, not only a word of it.
    let reuse = written === undefined ? undefined : { file: written.file, line: written.sourceRange.startLine + 1 };
    if (reuse === undefined && withReused) {
      for (const key of keys) {
        reuse = options.keyAt?.(key);
        if (reuse !== undefined) break;
      }
    }
    // Field order is the order of the output.
    const record: TextBlock = {
      file: appears ? root.file : node.file,
      line: (appears ? (node.reusedAt as NonNullable<typeof node.reusedAt>) : node.sourceRange).startLine + 1,
      element: node.tagName ?? '',
      ...(id === undefined || id === '' ? {} : { id }),
      lang,
      text,
      ...(keys.length === 0 ? {} : { keys }),
    };
    out[slot] = context === undefined ? record : { ...record, ...context({ node, ancestors: path.slice(), kind: code ? 'code' : 'prose', keySpans: context === undefined ? [] : keySpansOf(parts, raw, tidy), ...(reuse === undefined ? {} : { reuse }), textOf }) };
  }

  scan({ ...root, children: [root] }, options.defaultLang);
  return out;
}
