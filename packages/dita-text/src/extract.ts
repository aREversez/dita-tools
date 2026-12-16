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
//   - Code blocks, comments, index terms, the prolog and other content that is not prose are left out.
//   - Content brought in by a conref (`reusedAt`) is left out: it is reported once, in the topic where it is
//     written. So a conref to a topic that no map reaches reports its text nowhere.
//   - Elements the DITAVAL excludes are left out with everything below them.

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
]);

/** Class tokens (from `@class`) that make a block of an element whose base type is not one. */
const BLOCK_TOKENS: ReadonlySet<string> = new Set(['task/cmd']);

/** Base types whose whole subtree is not prose. */
const SKIPPED: ReadonlySet<string> = new Set([
  'topic/pre',
  'topic/codeblock',
  'topic/screen',
  'topic/msgblock',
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

const isBlock = (node: ResolvedNode): boolean =>
  (node.baseType !== undefined && BLOCKS.has(node.baseType)) ||
  (node.classTokens !== undefined && node.classTokens.some((t) => BLOCK_TOKENS.has(t))) ||
  // Without a written @class the base type comes from the tag, and `cmd` has none that says "text".
  (node.classTokens === undefined && node.tagName === 'cmd');

const isSkipped = (node: ResolvedNode): boolean => node.baseType !== undefined && SKIPPED.has(node.baseType);

const normalize = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** The blocks of `root`, in document order. */
export function extractBlocks(root: ResolvedNode, options: ExtractOptions): TextBlock[] {
  const out: TextBlock[] = [];
  const { filter } = options;

  const langOf = (node: ResolvedNode, inherited: string | null): string | null => {
    const written = node.attributes?.['xml:lang'];
    // An empty xml:lang says "no language", which is what the element inherits otherwise too.
    return written === undefined || written === '' ? inherited : written;
  };
  const left = (node: ResolvedNode): boolean =>
    node.type !== 'element' ||
    node.reusedAt !== undefined ||
    isSkipped(node) ||
    (filter !== undefined && node.attributes !== undefined && filter.excludes(node.attributes));

  /** Outside a block: look for the blocks below. Text that no block holds is not reported. */
  function scan(parent: ResolvedNode, lang: string | null): void {
    for (const child of parent.children) {
      if (left(child)) continue;
      if (isBlock(child)) block(child, lang);
      else scan(child, langOf(child, lang));
    }
  }

  function block(node: ResolvedNode, inherited: string | null): void {
    const lang = langOf(node, inherited);
    // The record goes before the blocks inside it, which are found while its text is read.
    const slot = out.length;
    out.push(undefined as unknown as TextBlock);
    const parts: string[] = [];
    const keys: string[] = [];

    const inline = (parent: ResolvedNode, here: string | null): void => {
      for (const child of parent.children) {
        if (child.type === 'text') {
          if (child.reusedAt !== undefined) continue;
          parts.push(child.text ?? '');
          if (child.fromKey !== undefined && !keys.includes(child.fromKey)) keys.push(child.fromKey);
        } else if (!left(child)) {
          if (isBlock(child)) {
            // A space on each side: the words of two blocks must not run together.
            parts.push(' ');
            block(child, here);
            parts.push(' ');
          } else inline(child, langOf(child, here));
        }
      }
    };
    inline(node, lang);

    const text = normalize(parts.join(''));
    if (text === '') {
      out.splice(slot, 1);
      return;
    }
    const id = node.attributes?.id;
    // Field order is the order of the output.
    out[slot] = {
      file: node.file,
      line: node.sourceRange.startLine + 1,
      element: node.tagName ?? '',
      ...(id === undefined || id === '' ? {} : { id }),
      lang,
      text,
      ...(keys.length === 0 ? {} : { keys }),
    };
  }

  scan({ ...root, children: [root] }, options.defaultLang);
  return out;
}
