// ElevenPage Reader - Text Parser
// Extracts and prepares text content for TTS and highlighting

/**
 * Parsed content structure
 * @typedef {Object} ParsedContent
 * @property {Paragraph[]} paragraphs - Array of parsed paragraphs
 */

/**
 * Paragraph structure
 * @typedef {Object} Paragraph
 * @property {HTMLElement} element - The paragraph DOM element
 * @property {Range} range - The live range of page text this paragraph reads
 * @property {string} text - Normalized text the sentence offsets refer to
 * @property {Sentence[]} sentences - Array of sentences in the paragraph
 */

/**
 * Sentence structure
 * @typedef {Object} Sentence
 * @property {string} text - The sentence text
 * @property {Word[]} words - Array of words in the sentence
 * @property {number} startIndex - Character start index in paragraph
 * @property {number} endIndex - Character end index in paragraph
 */

/**
 * Word structure
 * @typedef {Object} Word
 * @property {string} text - The word text
 * @property {number} charStartIndex - Character start index in sentence
 * @property {number} charEndIndex - Character end index in sentence
 */

/**
 * Blocks read as paragraphs: plain <p>, and Tiptap/ProseMirror node view
 * lines, which render as <div data-node-view-content>
 */
const BLOCK_SELECTOR = 'p, [data-node-view-content]';

/**
 * Elements to exclude from parsing
 */
const EXCLUDED_SELECTORS = [
  'script',
  'style',
  'noscript',
  'nav',
  'header',
  'footer',
  'aside',
  '[role="navigation"]',
  '[role="banner"]',
  '[role="contentinfo"]',
  'pre',
  '.sidebar',
  '.navigation',
  '.menu',
  '.comments',
  '.advertisement',
  '.ad'
];

/**
 * Splits text into sentences using common sentence-ending punctuation
 * @param {string} text - Text to split into sentences
 * @returns {string[]} Array of sentences
 */
function splitIntoSentences(text) {
  if (!text || typeof text !== 'string') {
    return [];
  }

  // Match sentences ending with . ! ? followed by space or end of string
  // Also handles abbreviations and decimal numbers somewhat
  // A period only ends a sentence before whitespace or the end, so 3.14 stays whole
  const sentenceRegex = /[^]*?[.!?]+(?=\s|$)|[^]+$/g;
  const matches = text.match(sentenceRegex);

  if (!matches) {
    return text.trim() ? [text.trim()] : [];
  }

  return matches
    .map(s => s.trim())
    .filter(s => s.length > 0);
}

/**
 * Splits text into words
 * @param {string} text - Text to split into words
 * @returns {string[]} Array of words
 */
function splitIntoWords(text) {
  if (!text || typeof text !== 'string') {
    return [];
  }

  // Split on whitespace, keeping punctuation attached to words
  return text.split(/\s+/).filter(w => w.length > 0);
}

/**
 * Checks if an element should be excluded from parsing
 * @param {HTMLElement} element - Element to check
 * @returns {boolean} True if element should be excluded
 */
function shouldExcludeElement(element) {
  if (!element || !element.tagName) {
    return true;
  }

  // Check if element matches any excluded selector
  for (const selector of EXCLUDED_SELECTORS) {
    try {
      if (element.matches(selector) || element.closest(selector)) {
        return true;
      }
    } catch (e) {
      // Invalid selector, skip
    }
  }

  return false;
}

/**
 * Text that should not be read aloud: KaTeX visual duplicates, icons,
 * screen-reader-only text, and Gemini footnote markers
 */
const HIDDEN_SELECTOR = [
  '[aria-hidden="true"]',
  '.cdk-visually-hidden',
  '.sr-only',
  '.visually-hidden',
  'sup.superscript'
].join(', ');

// Text inside these is never read, even when it sits within a paragraph
const SKIPPED_SELECTOR = [HIDDEN_SELECTOR, ...EXCLUDED_SELECTORS].join(', ');

// Tables with data, as opposed to tables used only to lay out a page
const DATA_TABLE_SELECTOR = 'table:not([role="presentation"]):not([role="none"])';

// Controls such as a table's Filter and Sort buttons are not content
const CONTROL_SELECTOR = [
  'button', 'input', 'select', 'textarea', '[role="button"]', '[role="tab"]',
  '[role="tablist"]', '[role="menu"]', '[role="menuitem"]', '[role="toolbar"]'
].join(', ');

// Loose text, such as the lines of a metric card, is read only inside the
// page's main content, so menus and sidebars stay quiet
const CONTENT_ROOT_SELECTOR = 'article, main, [role="main"]';

// Loose text shorter than this is a label, not something to read
const MIN_LOOSE_WORDS = 3;

const TEXT_NODE = 3;
const SHOW_TEXT = 4;
const START_TO_START = 0;
const END_TO_END = 2;

/**
 * Creates a live range covering all content of an element
 * @param {HTMLElement} element
 * @returns {Range}
 */
function rangeForElement(element) {
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  return range;
}

/**
 * Reads the text inside a range, collapsing whitespace, and records where
 * each character of that text lives in the DOM. Highlighting uses the
 * positions to build ranges without modifying the page.
 * @param {Range} range
 * @returns {{text: string, positions: Array<{node: Text, offset: number}>}}
 */
function buildTextIndex(range, { skip = null, breakBetweenBlocks = false } = {}) {
  const root = range.commonAncestorContainer;
  const skippedSelector = skip ? `${SKIPPED_SELECTOR}, ${skip}` : SKIPPED_SELECTOR;
  const view = (root.ownerDocument || root).defaultView;
  const holders = new Map();
  let lastHolder = null;
  const nodes = [];
  if (root.nodeType === TEXT_NODE) {
    nodes.push(root);
  } else {
    const walker = root.ownerDocument.createTreeWalker(root, SHOW_TEXT);
    while (walker.nextNode()) nodes.push(walker.currentNode);
  }

  const chars = [];
  const positions = [];
  let pendingSpace = null;

  for (const node of nodes) {
    if (!range.intersectsNode(node)) continue;
    const skipped = node.parentElement && node.parentElement.closest(skippedSelector);
    if (skipped && root.contains(skipped)) {
      // Keep the words on either side of a skipped code block or menu apart
      if (chars.length > 0 && !pendingSpace) pendingSpace = { node, offset: 0 };
      continue;
    }

    if (breakBetweenBlocks && /\S/.test(node.data)) {
      // Lines drawn as separate blocks, such as a card's value and label,
      // are read as separate sentences
      const holder = blockHolder(node, root, view, holders);
      if (lastHolder && holder !== lastHolder && chars.length > 0) {
        if (!/[.!?:;,]/.test(chars.at(-1))) {
          chars.push('.');
          positions.push(positions.at(-1));
        }
        if (!pendingSpace) pendingSpace = { node, offset: 0 };
      }
      lastHolder = holder;
    }

    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.data.length;
    for (let i = start; i < end; i++) {
      const ch = node.data[i];
      if (/\s/.test(ch)) {
        if (chars.length > 0 && !pendingSpace) pendingSpace = { node, offset: i };
        continue;
      }
      if (pendingSpace) {
        chars.push(' ');
        positions.push(pendingSpace);
        pendingSpace = null;
      }
      chars.push(ch);
      positions.push({ node, offset: i });
    }
  }

  return dropUnspoken(chars.join(''), positions);
}

/**
 * The nearest element around a text node that the page draws as a block
 * @param {Text} node
 * @param {Node} root
 * @param {Window} view
 * @param {Map<Element, boolean>} cache - whether each element is inline
 * @returns {Element|Node}
 */
function blockHolder(node, root, view, cache) {
  let element = node.parentElement;
  while (element && element !== root && root.contains(element)) {
    if (!cache.has(element)) {
      cache.set(element, view.getComputedStyle(element).display === 'inline');
    }
    if (!cache.get(element)) return element;
    element = element.parentElement;
  }
  return root;
}

// Noise when read aloud: citation markers such as [1], [2, 3] or
// [citation needed], and the scheme and path of web addresses. A URL ends
// where URL characters end, and a trailing period stays with the sentence.
const UNSPOKEN = /\[(?:\d+(?:\s*[,\u2013-]\s*\d+)*|citation needed)\]|\b(?:https?:\/\/|www\.)[\w\-.~:/?#@!$&'()*+,;=%]*[\w\-~/#=&%]/gi;
const URL_HOST = /^(?:https?:\/\/)?(?:[^@/?#]*@)?(?:www\.)?([^/?#:@]+)/i;
// A bracketed number is a citation only where citations appear: in a
// superscript, right after punctuation, or right after another citation.
// Elsewhere it is a range or index, as in [0, 1] or values[0].
const AFTER_CITABLE = /[.,;:!?"'\u201d\u2019)]/;

/**
 * Removes unspoken spans from indexed text, keeping each remaining
 * character's DOM position so highlighting still lands on the page text
 * @param {string} text
 * @param {Array<{node: Text, offset: number}>} positions
 * @returns {{text: string, positions: Array<{node: Text, offset: number}>}}
 */
function dropUnspoken(text, positions) {
  const keep = new Array(text.length).fill(true);
  let citationEnd = -1;
  for (const match of text.matchAll(UNSPOKEN)) {
    const isBracket = match[0][0] === '[';
    if (isBracket && !/citation needed/i.test(match[0])) {
      const inSuperscript = positions[match.index].node.parentElement?.closest('sup');
      // Look past a space the index inserted for hidden or skipped text
      const before = text.slice(0, match.index).trimEnd();
      const citable = inSuperscript || AFTER_CITABLE.test(before.at(-1) ?? '') || before.length === citationEnd;
      if (!citable) continue;
    }
    if (isBracket) citationEnd = match.index + match[0].length;
    keep.fill(false, match.index, match.index + match[0].length);
    // A web address is read as its host name: "example.com"
    const host = URL_HOST.exec(match[0]);
    if (!isBracket && host) {
      const start = match.index + host[0].length - host[1].length;
      keep.fill(true, start, start + host[1].length);
    }
  }
  const chars = [];
  const kept = [];
  for (let i = 0; i < text.length; i++) {
    if (!keep[i]) continue;
    const ch = text[i];
    if (ch === ' ' && (chars.length === 0 || chars.at(-1) === ' ')) continue;
    // "large [1]." would leave "large ." behind
    if (/[.,;:!?]/.test(ch) && !keep[i - 1] && chars.at(-1) === ' ') {
      chars.pop();
      kept.pop();
    }
    chars.push(ch);
    kept.push(positions[i]);
  }
  if (chars.at(-1) === ' ') {
    chars.pop();
    kept.pop();
  }
  return { text: chars.join(''), positions: kept };
}

/**
 * Builds a DOM range for characters [start, end) of an indexed text
 * @param {{positions: Array<{node: Text, offset: number}>}} index
 * @param {number} start
 * @param {number} end
 * @returns {Range|null}
 */
function rangeFromIndex(index, start, end) {
  if (start < 0 || end > index.positions.length || start >= end) {
    return null;
  }
  const first = index.positions[start];
  const last = index.positions[end - 1];
  const range = first.node.ownerDocument.createRange();
  range.setStart(first.node, first.offset);
  range.setEnd(last.node, last.offset + 1);
  return range;
}

/**
 * Gets the text content of an element, normalized
 * Filters out aria-hidden elements (like KaTeX math duplicates) and visually hidden elements
 * @param {HTMLElement} element - Element to get text from
 * @returns {string} Normalized text content
 */
function getTextContent(element) {
  if (!element) {
    return '';
  }
  return buildTextIndex(rangeForElement(element)).text;
}

/**
 * Parses page content and extracts paragraphs
 * @param {Document} [doc=document] - Document to parse (defaults to current document)
 * @returns {ParsedContent} Parsed content with paragraphs
 */
function parsePageContent(doc = document) {
  const units = readableUnits(doc).filter(unit => !shouldExcludeElement(unit.element));
  const paragraphs = units
    .map(unit => makeParagraph(unit.element, rangeForElement(unit.element), unit.indexer, unit.minWords))
    .filter(Boolean);

  return { paragraphs };
}

/**
 * Parses the text inside a range, such as the user's selection, into one
 * paragraph per block it covers, each clipped to the range. A table the
 * range touches is read whole.
 * @param {Document} doc
 * @param {Range} range
 * @returns {ParsedContent}
 */
function parseRange(doc, range) {
  const units = readableUnits(doc).filter(unit => range.intersectsNode(unit.element));

  if (units.length === 0) {
    const container = range.commonAncestorContainer;
    const element = container.nodeType === TEXT_NODE ? container.parentElement : container;
    const paragraph = makeParagraph(element, range.cloneRange());
    return { paragraphs: paragraph ? [paragraph] : [] };
  }

  const paragraphs = units.map(unit => {
    const clipped = rangeForElement(unit.element);
    if (!unit.whole) {
      if (range.compareBoundaryPoints(START_TO_START, clipped) > 0) {
        clipped.setStart(range.startContainer, range.startOffset);
      }
      if (range.compareBoundaryPoints(END_TO_END, clipped) < 0) {
        clipped.setEnd(range.endContainer, range.endOffset);
      }
    }
    return makeParagraph(unit.element, clipped, unit.indexer);
  }).filter(Boolean);

  return { paragraphs };
}

/**
 * Everything on the page that is read as one paragraph, in document order:
 * text blocks, data tables, and loose text such as metric cards
 * @param {Document} doc
 * @returns {Array<{element: Element, indexer?: Function, whole?: boolean, minWords?: number}>}
 */
function readableUnits(doc) {
  const tables = dataTables(doc);
  const units = [
    ...innermostBlocks(doc).map(element => ({ element })),
    ...tables.map(table => ({ element: table, indexer: () => buildTableIndex(table), whole: true })),
    ...looseRegions(doc).map(element => ({
      element,
      indexer: range => buildTextIndex(range, { skip: CONTROL_SELECTOR, breakBetweenBlocks: true }),
      minWords: MIN_LOOSE_WORDS
    }))
  ];
  return units.sort((a, b) =>
    a.element.compareDocumentPosition(b.element) & a.element.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
  );
}

/**
 * Blocks in document order, skipping any block that contains another so
 * nested blocks are not read twice. Blocks inside or around a data table
 * are left to the table. Document order keeps paragraph indices correct for
 * the auto-continue and skip features.
 * @param {Document} doc
 * @returns {HTMLElement[]}
 */
function innermostBlocks(doc) {
  return [...doc.querySelectorAll(BLOCK_SELECTOR)]
    .filter(element => !element.querySelector(BLOCK_SELECTOR))
    .filter(element => !element.closest(DATA_TABLE_SELECTOR) && !element.querySelector(DATA_TABLE_SELECTOR));
}

/**
 * Outermost data tables that are not skipped
 * @param {Document} doc
 * @returns {HTMLTableElement[]}
 */
function dataTables(doc) {
  return [...doc.querySelectorAll(DATA_TABLE_SELECTOR)]
    .filter(table => !table.parentElement?.closest(DATA_TABLE_SELECTOR))
    .filter(table => !table.closest(SKIPPED_SELECTOR));
}

/**
 * Containers of text that sits outside any block or table inside the main
 * content, such as metric cards. Each is the largest container that holds
 * no block or table, so a row of cards reads as one paragraph.
 * @param {Document} doc
 * @returns {Element[]}
 */
function looseRegions(doc) {
  const roots = [...doc.querySelectorAll(CONTENT_ROOT_SELECTOR)]
    .filter(root => !root.parentElement?.closest(CONTENT_ROOT_SELECTOR));
  const holdsContent = element =>
    element.matches(`${BLOCK_SELECTOR}, ${DATA_TABLE_SELECTOR}`) ||
    element.querySelector(`${BLOCK_SELECTOR}, ${DATA_TABLE_SELECTOR}`);
  const regions = [];

  for (const root of roots) {
    const walker = doc.createTreeWalker(root, SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      if (!/\S/.test(node.data) || !parent) continue;
      if (parent.closest(`${SKIPPED_SELECTOR}, ${CONTROL_SELECTOR}, ${BLOCK_SELECTOR}, ${DATA_TABLE_SELECTOR}`)) continue;
      if (regions.some(region => region.contains(parent))) continue;
      let region = parent;
      while (region.parentElement && region.parentElement !== root && !holdsContent(region.parentElement)) {
        region = region.parentElement;
      }
      regions.push(region);
    }
  }
  return regions;
}

/**
 * Reads a data table row by row. Each cell is named by its column header,
 * as in "Option: A; Cost: Low." Every character keeps a DOM position, so
 * word highlighting lands on the header or cell it came from.
 * @param {HTMLTableElement} table
 * @returns {{text: string, positions: Array<{node: Text, offset: number}>}}
 */
function buildTableIndex(table) {
  const chars = [];
  const positions = [];
  const cellIndex = cell => buildTextIndex(rangeForElement(cell), { skip: CONTROL_SELECTOR, breakBetweenBlocks: true });
  const append = index => {
    chars.push(...index.text);
    positions.push(...index.positions);
  };
  const literal = text => {
    for (const ch of text) {
      chars.push(ch);
      positions.push(positions.at(-1));
    }
  };

  const rows = [...table.rows];
  let headerRow = null;
  if (table.tHead && table.tHead.rows.length > 0) {
    headerRow = table.tHead.rows[table.tHead.rows.length - 1];
  } else if (rows.length > 1 && [...rows[0].cells].every(cell => cell.tagName === 'TH')) {
    headerRow = rows[0];
  }
  const headers = [];
  if (headerRow) {
    for (const cell of headerRow.cells) {
      const index = cellIndex(cell);
      for (let span = 0; span < (cell.colSpan || 1); span++) headers.push(index);
    }
  }

  if (table.caption) {
    const caption = cellIndex(table.caption);
    if (caption.text) {
      append(caption);
      if (!/[.!?]$/.test(caption.text)) literal('.');
    }
  }

  for (const row of rows) {
    if (row === headerRow || (table.tHead && table.tHead.contains(row))) continue;
    let column = 0;
    let rowStarted = false;
    for (const cell of row.cells) {
      const header = headers[column];
      column += cell.colSpan || 1;
      const index = cellIndex(cell);
      if (!index.text) continue;
      if (rowStarted) {
        literal(/[.!?]$/.test(chars.join('')) ? ' ' : headers.length > 0 ? '; ' : ', ');
      } else if (chars.length > 0) {
        literal(' ');
      }
      if (header && header.text && header.text !== index.text) {
        append(header);
        literal(': ');
      }
      append(index);
      rowStarted = true;
    }
    if (rowStarted && !/[.!?]$/.test(chars.at(-1))) literal('.');
  }

  return { text: chars.join(''), positions };
}

/**
 * @param {HTMLElement} element
 * @param {Range} range
 * @param {Function} [indexer] - builds the text index for the range
 * @param {number} [minWords] - fewer words than this read as nothing
 * @returns {Paragraph|null} null when the range holds no readable text
 */
function makeParagraph(element, range, indexer = buildTextIndex, minWords = 1) {
  const { text } = indexer(range);
  if (!text || splitIntoWords(text).length < minWords) {
    return null;
  }
  return {
    element,
    range,
    text,
    sentences: parseSentences(text),
    buildIndex: () => indexer(range)
  };
}

/**
 * Parses text into sentence structures
 * @param {string} text - Text to parse
 * @returns {Sentence[]} Array of sentence structures
 */
function parseSentences(text) {
  const sentenceTexts = splitIntoSentences(text);
  const sentences = [];
  let charIndex = 0;

  for (const sentenceText of sentenceTexts) {
    const startIndex = text.indexOf(sentenceText, charIndex);
    const endIndex = startIndex + sentenceText.length;

    const words = parseWords(sentenceText);

    sentences.push({
      text: sentenceText,
      words,
      startIndex: startIndex >= 0 ? startIndex : charIndex,
      endIndex: startIndex >= 0 ? endIndex : charIndex + sentenceText.length
    });

    charIndex = endIndex;
  }

  return sentences;
}

/**
 * Parses text into word structures
 * @param {string} text - Text to parse
 * @returns {Word[]} Array of word structures
 */
function parseWords(text) {
  const wordTexts = splitIntoWords(text);
  const words = [];
  let charIndex = 0;

  for (const wordText of wordTexts) {
    const startIndex = text.indexOf(wordText, charIndex);
    const endIndex = startIndex + wordText.length;

    words.push({
      text: wordText,
      charStartIndex: startIndex >= 0 ? startIndex : charIndex,
      charEndIndex: startIndex >= 0 ? endIndex : charIndex + wordText.length
    });

    charIndex = endIndex;
  }

  return words;
}

/**
 * Escapes HTML special characters
 * @param {string} text - Text to escape
 * @returns {string} Escaped text
 */
function escapeHtml(text) {
  const div = typeof document !== 'undefined' ? document.createElement('div') : null;
  if (div) {
    div.textContent = text;
    return div.innerHTML;
  }
  // Fallback for non-browser environments
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Gets the full text of all paragraphs for TTS
 * @param {ParsedContent} parsedContent - Parsed content
 * @returns {string} Full text content
 */
function getFullText(parsedContent) {
  if (!parsedContent || !parsedContent.paragraphs) {
    return '';
  }

  return parsedContent.paragraphs
    .map(p => p.sentences.map(s => s.text).join(' '))
    .join('\n\n');
}

/**
 * Gets text for a specific paragraph
 * @param {Paragraph} paragraph - Paragraph to get text from
 * @returns {string} Paragraph text
 */
function getParagraphText(paragraph) {
  if (!paragraph || !paragraph.sentences) {
    return '';
  }

  return paragraph.sentences.map(s => s.text).join(' ');
}

/**
 * Index of the paragraph a right-click landed in: the paragraph containing
 * the node, else the next one after it, else the last one.
 * @param {Array<{element: HTMLElement}>} paragraphs
 * @param {Node|null} node
 * @returns {number}
 */
function paragraphIndexAt(paragraphs, node) {
  if (!node || paragraphs.length === 0) return 0;
  const inside = paragraphs.findIndex(p => p.element.contains(node));
  if (inside !== -1) return inside;
  const next = paragraphs.findIndex(
    p => node.compareDocumentPosition(p.element) & node.DOCUMENT_POSITION_FOLLOWING
  );
  return next !== -1 ? next : paragraphs.length - 1;
}

// Export for use in other modules
export {
  parsePageContent,
  parseRange,
  buildTextIndex,
  buildTableIndex,
  rangeFromIndex,
  rangeForElement,
  getFullText,
  getParagraphText,
  splitIntoSentences,
  splitIntoWords,
  getTextContent,
  escapeHtml,
  paragraphIndexAt
};
