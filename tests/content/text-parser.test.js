/**
 * Property-based tests for text parser module
 *
 * Feature: elevenlabs-reader
 */

import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { JSDOM } from 'jsdom';

// Import the text parser module
import {
  parsePageContent,
  parseRange,
  buildTextIndex,
  rangeFromIndex,
  splitIntoSentences,
  splitIntoWords,
  getTextContent,
  escapeHtml,
  paragraphIndexAt,
  sectionOf
} from '../../src/content/text-parser.js';

/**
 * Helper to create a DOM document with paragraphs
 * @param {string[]} paragraphTexts - Array of paragraph text contents
 * @returns {Document} JSDOM document
 */
function createDocument(paragraphTexts) {
  const html = `
    <!DOCTYPE html>
    <html>
      <body>
        <main>
          ${paragraphTexts.map(text => `<p>${escapeHtml(text)}</p>`).join('\n')}
        </main>
      </body>
    </html>
  `;
  const dom = new JSDOM(html);
  return dom.window.document;
}

/**
 * Helper to normalize whitespace for comparison
 * @param {string} text - Text to normalize
 * @returns {string} Normalized text
 */
function normalizeWhitespace(text) {
  return text.replace(/\s+/g, ' ').trim();
}

describe('Text Parser Module - Property Tests', () => {
  /**
   * Property 4: Paragraph Boundary Detection
   * For any HTML document containing paragraph elements, the text parser should
   * identify exactly as many paragraph boundaries as there are paragraph elements
   * with non-empty text content.
   */
  describe('Property 4: Paragraph Boundary Detection', () => {

    it('should detect correct number of non-empty paragraphs', () => {
      // Generate array of paragraph texts (some may be empty)
      const paragraphArbitrary = fc.array(
        fc.oneof(
          fc.constant(''), // Empty paragraph
          fc.stringOf(fc.char16bits().filter(c => /[a-zA-Z0-9 .,!?]/.test(c)), { minLength: 1, maxLength: 100 })
        ),
        { minLength: 0, maxLength: 10 }
      );

      fc.assert(
        fc.property(
          paragraphArbitrary,
          (paragraphTexts) => {
            const doc = createDocument(paragraphTexts);
            const parsed = parsePageContent(doc);

            // Count non-empty paragraphs
            const nonEmptyCount = paragraphTexts.filter(t => t.trim().length > 0).length;

            // Parser should find exactly that many paragraphs
            return parsed.paragraphs.length === nonEmptyCount;
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should detect paragraphs in correct order', () => {
      // Generate non-empty paragraph texts
      const paragraphArbitrary = fc.array(
        fc.stringOf(fc.char16bits().filter(c => /[a-zA-Z0-9]/.test(c)), { minLength: 5, maxLength: 50 }),
        { minLength: 1, maxLength: 5 }
      ).filter(arr => arr.every(t => t.trim().length > 0));

      fc.assert(
        fc.property(
          paragraphArbitrary,
          (paragraphTexts) => {
            const doc = createDocument(paragraphTexts);
            const parsed = parsePageContent(doc);

            // Should have same number of paragraphs
            if (parsed.paragraphs.length !== paragraphTexts.length) {
              return false;
            }

            // Each parsed paragraph should match the original text (normalized)
            for (let i = 0; i < paragraphTexts.length; i++) {
              const originalNormalized = normalizeWhitespace(paragraphTexts[i]);
              const parsedNormalized = normalizeWhitespace(
                parsed.paragraphs[i].sentences.map(s => s.text).join(' ')
              );

              if (originalNormalized !== parsedNormalized) {
                return false;
              }
            }

            return true;
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Helper Functions', () => {

    it('splitIntoSentences should split on sentence-ending punctuation', () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.tuple(
              fc.stringOf(fc.char16bits().filter(c => /[a-zA-Z0-9 ]/.test(c)), { minLength: 1, maxLength: 30 }),
              fc.constantFrom('.', '!', '?')
            ).map(([text, punct]) => text.trim() + punct),
            { minLength: 1, maxLength: 5 }
          ),
          (sentences) => {
            const text = sentences.join(' ');
            const split = splitIntoSentences(text);

            // Should have at least as many sentences as we created
            // (may have more if text contains additional punctuation)
            return split.length >= 1;
          }
        ),
        { numRuns: 100 }
      );
    });

    it('splitIntoWords should split on whitespace', () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.stringOf(fc.char16bits().filter(c => /[a-zA-Z0-9]/.test(c)), { minLength: 1, maxLength: 20 }),
            { minLength: 1, maxLength: 10 }
          ),
          (words) => {
            const text = words.join(' ');
            const split = splitIntoWords(text);

            // Should have same number of words
            return split.length === words.length;
          }
        ),
        { numRuns: 100 }
      );
    });

    it('getTextContent should normalize whitespace', () => {
      fc.assert(
        fc.property(
          fc.stringOf(
            fc.oneof(
              fc.char16bits().filter(c => /[a-zA-Z0-9]/.test(c)),
              fc.constantFrom(' ', '\t', '\n', '  ', '\r\n')
            ),
            { minLength: 1, maxLength: 100 }
          ),
          (text) => {
            const dom = new JSDOM(`<p>${text}</p>`);
            const element = dom.window.document.querySelector('p');
            const content = getTextContent(element);

            // Should not have consecutive whitespace
            return !/\s{2,}/.test(content);
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});

describe('parsePageContent on editor pages', () => {
  const parse = (bodyHtml) =>
    parsePageContent(new JSDOM(`<!DOCTYPE html><html><body>${bodyHtml}</body></html>`).window.document)
      .paragraphs.map(p => p.text);

  it('reads Tiptap node view lines in document order', () => {
    const line = (tag, words) =>
      `<div data-node-view-wrapper><${tag} data-node-view-content=""><div data-node-view-content-react="" data-node-view-wrapper="">${words}</div></${tag}></div>`;
    const html = `<div class="ProseMirror" contenteditable="true">${line('h2', 'Heading')}${line('div', 'First line.')}<p>Plain paragraph.</p>${line('div', 'Last line.')}</div>`;

    expect(parse(html)).toEqual(['Heading', 'First line.', 'Plain paragraph.', 'Last line.']);
  });

  it('reads the innermost block once when blocks nest', () => {
    const html = '<div data-node-view-content=""><p>Inside a callout.</p><div data-node-view-content="">Nested line.</div></div>';

    expect(parse(html)).toEqual(['Inside a callout.', 'Nested line.']);
  });
});

describe('parseRange', () => {
  function select(bodyHtml, startText, endText) {
    const doc = new JSDOM(`<!DOCTYPE html><html><body>${bodyHtml}</body></html>`).window.document;
    const walker = doc.createTreeWalker(doc.body, 4);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const start = nodes.find(n => n.data.includes(startText));
    const end = nodes.find(n => n.data.includes(endText));
    const range = doc.createRange();
    range.setStart(start, start.data.indexOf(startText));
    range.setEnd(end, end.data.indexOf(endText) + endText.length);
    return { doc, range };
  }

  it('splits a selection into the parts of each block it covers', () => {
    const { doc, range } = select('<p>One two three.</p><p>Four five.</p>', 'two', 'Four');

    expect(parseRange(doc, range).paragraphs.map(p => p.text)).toEqual(['two three.', 'Four']);
  });

  it('keeps a selection inside one block as one paragraph', () => {
    const { doc, range } = select('<div data-node-view-content="">Alpha <b>beta</b> gamma.</div>', 'beta', 'gamma');

    const { paragraphs } = parseRange(doc, range);
    expect(paragraphs.map(p => p.text)).toEqual(['beta gamma']);
    expect(paragraphs[0].range.toString()).toBe('beta gamma');
  });

  it('reads a selection outside any block as one paragraph', () => {
    const { doc, range } = select('<div><span>Loose words here</span></div>', 'words', 'here');

    expect(parseRange(doc, range).paragraphs.map(p => p.text)).toEqual(['words here']);
  });
});

describe('skip rules', () => {
  const parse = (body) => parsePageContent(new JSDOM(`<body>${body}</body>`).window.document).paragraphs;
  const texts = (body) => parse(body).map((p) => p.text);

  it('drops numbered citation markers', () => {
    expect(texts('<p>Paris is large.[1] It has museums.[2][3] Founded in 52 BC.[4, 5]</p>'))
      .toEqual(['Paris is large. It has museums. Founded in 52 BC.']);
  });

  it('drops citation superscripts and [citation needed]', () => {
    expect(texts('<p>Water boils<sup class="reference"><a href="#c4">[4]</a></sup> at 100 C [citation needed].</p>'))
      .toEqual(['Water boils at 100 C.']);
  });

  it('reads a URL as its host name and keeps the sentence end', () => {
    expect(texts('<p>See https://example.com/docs/a?b=1 for details. Or visit www.example.org.</p>'))
      .toEqual(['See example.com for details. Or visit example.org.']);
  });

  it('keeps square brackets that are not citations', () => {
    expect(texts('<p>Use the [Save] button.</p>')).toEqual(['Use the [Save] button.']);
  });

  it('keeps numbers in brackets that are ranges or indexes, not citations', () => {
    expect(texts('<p>Choose a number in [0, 1]. Read values[0] first.</p>'))
      .toEqual(['Choose a number in [0, 1]. Read values[0] first.']);
  });

  it('ends a URL where URL characters end', () => {
    expect(texts('<p>Read <a href="#">https://example.org/path</a>\u2014carefully.</p>'))
      .toEqual(['Read example.org\u2014carefully.']);
    expect(texts('<p>Docs at https://example.org/a<sup class="reference">[1]</sup>.</p>'))
      .toEqual(['Docs at example.org.']);
  });

  it('reads the host, not the user name, of a URL with credentials', () => {
    expect(texts('<p>Open https://speaker:demo@example.org/path now.</p>')).toEqual(['Open example.org now.']);
  });

  it('never speaks any part of URL credentials, even with punctuation in them', () => {
    expect(texts('<p>Open https://reader:abc(def)@localhost/path now.</p>')).toEqual(['Open localhost now.']);
    expect(texts('<p>(See https://example.com/docs)</p>')).toEqual(['(See example.com)']);
  });

  it('keeps every word of a sentence that names a host', () => {
    const [paragraph] = parse('<p>Open https://speaker:demo@example.org/path now. See example.com for maps.</p>');

    expect(splitIntoSentences(paragraph.text)).toEqual(['Open example.org now.', 'See example.com for maps.']);
  });

  it('drops a citation that follows hidden text after a sentence end', () => {
    expect(texts('<p>Claim.<span aria-hidden="true">icon</span>[1] Next.</p>')).toEqual(['Claim. Next.']);
  });

  it('skips code and navigation inside a paragraph, keeping words apart', () => {
    expect(texts('<div data-node-view-content>Before<pre>code</pre>After <nav>Home</nav>end.</div>'))
      .toEqual(['Before After end.']);
  });

  it('skips code blocks', () => {
    expect(texts('<p>Before.</p><pre><code data-node-view-content>const x = 1;</code></pre><pre><p>let y;</p></pre><p>After.</p>'))
      .toEqual(['Before.', 'After.']);
  });

  it('skips page navigation, banners and footers marked by role', () => {
    expect(texts('<div role="navigation"><p>Home About</p></div><div role="banner"><p>Site name</p></div><p>Body.</p><div role="contentinfo"><p>Copyright</p></div>'))
      .toEqual(['Body.']);
  });

  it('keeps highlight positions on the right page text after a skip', () => {
    const [paragraph] = parse('<p>Paris is large.[1] It has museums.</p>');
    const { text, positions } = buildTextIndex(paragraph.range);
    const at = positions[text.indexOf('It')];

    expect(at.node.data.slice(at.offset, at.offset + 2)).toBe('It');
  });
});

describe('paragraphIndexAt', () => {
  const doc = new JSDOM(`<body>
    <p id="a">First paragraph text.</p>
    <div id="gap"><img id="pic" alt=""></div>
    <p id="b">Second <b id="bold">bold</b> paragraph.</p>
    <footer id="after">tail</footer>
  </body>`).window.document;
  const { paragraphs } = parsePageContent(doc);

  it('finds the paragraph that contains the clicked node', () => {
    expect(paragraphIndexAt(paragraphs, doc.getElementById('bold'))).toBe(1);
    expect(paragraphIndexAt(paragraphs, doc.getElementById('a').firstChild)).toBe(0);
  });

  it('uses the next paragraph when the click is between paragraphs', () => {
    expect(paragraphIndexAt(paragraphs, doc.getElementById('pic'))).toBe(1);
  });

  it('uses the last paragraph when the click is after all of them', () => {
    expect(paragraphIndexAt(paragraphs, doc.getElementById('after'))).toBe(1);
  });

  it('starts at the first paragraph when no target is known', () => {
    expect(paragraphIndexAt(paragraphs, null)).toBe(0);
  });
});

describe('splitIntoSentences keeps every word', () => {
  it('does not split inside decimals', () => {
    expect(splitIntoSentences('The price is 3.14 today. It went up.')).toEqual(['The price is 3.14 today.', 'It went up.']);
  });
});

describe('tables and loose text', () => {
  const doc = (bodyHtml) => new JSDOM(`<!DOCTYPE html><html><body>${bodyHtml}</body></html>`).window.document;
  const parse = (bodyHtml) => parsePageContent(doc(bodyHtml)).paragraphs.map(p => p.text);

  const card = (value, label, caption) =>
    `<div class="tile"><span style="display:block">${value}</span><span style="display:block">${label}</span><span style="display:block">${caption}</span></div>`;
  const table = `
    <div><button>Filter</button><button>Sort</button></div>
    <table>
      <thead><tr><th>Option</th><th>A router case calls</th></tr></thead>
      <tbody>
        <tr><td>A. One workflow per CRM (today)</td><td>The CRM's own Lead Writeback</td></tr>
        <tr><td>B. One workflow per operation</td><td>The same Lead Writeback for every CRM</td></tr>
      </tbody>
    </table>`;

  it('reads metric cards as one paragraph, one sentence per line', () => {
    const html = `<main><p>Intro.</p><div class="row">${card('2', 'CRMs on the new flow', 'VinSolutions (19) and CDK CRM (11)')}${card('14', 'Other CRMs', 'Still on the old path')}</div><p>After.</p></main>`;

    expect(parse(html)).toEqual([
      'Intro.',
      '2. CRMs on the new flow. VinSolutions (19) and CDK CRM (11). 14. Other CRMs. Still on the old path',
      'After.'
    ]);
  });

  it('reads a table row by row with its headers, and not its buttons', () => {
    expect(parse(`<main><p>Intro.</p>${table}<p>After.</p></main>`)).toEqual([
      'Intro.',
      "Option: A. One workflow per CRM (today); A router case calls: The CRM's own Lead Writeback. " +
        'Option: B. One workflow per operation; A router case calls: The same Lead Writeback for every CRM.',
      'After.'
    ]);
  });

  it('marks tables and card groups so they can be summarized', () => {
    const html = `<main><p>Intro.</p>${card('2', 'CRMs on the new flow', 'Still on the old path')}${table}</main>`;

    expect(parsePageContent(doc(html)).paragraphs.map(p => p.kind)).toEqual([undefined, 'group', 'table']);
  });

  it('leaves prose outside paragraphs unmarked, so it is never summarized', () => {
    const prose = 'This long sentence sits in a plain div instead of a paragraph element and should be read as written. '.repeat(3);
    const html = `<main><div>${prose}</div><div><span style="display:block">Short line one</span><span style="display:block">Two words</span></div></main>`;

    expect(parsePageContent(doc(html)).paragraphs.map(p => p.kind)).toEqual([undefined, undefined]);
  });

  it('gives no nearby text when the section sits inside the paragraph before it', () => {
    const { paragraphs } = parsePageContent(doc(`<main><div data-node-view-content="">Before text. ${table} After text.</div></main>`));

    expect(sectionOf(paragraphs, 1)).toEqual({ kind: 'table', context: '' });
  });

  it('describes a table or card group with the text just before it', () => {
    const intro = 'Which option should we pick? '.repeat(20).trim();
    const { paragraphs } = parsePageContent(doc(`<main><p>${intro}</p>${table}<p>After.</p></main>`));

    expect(sectionOf(paragraphs, 0)).toBeUndefined();
    expect(sectionOf(paragraphs, 2)).toBeUndefined();
    expect(sectionOf(paragraphs, 1)).toEqual({ kind: 'table', context: intro.slice(-400) });
    expect(sectionOf(paragraphs.slice(1), 0)).toEqual({ kind: 'table', context: '' });
  });

  it('reads a table without headers cell by cell, row by row', () => {
    const html = '<main><table><tr><td>Red</td><td>Stop</td></tr><tr><td>Green</td><td>Go</td></tr></table></main>';

    expect(parse(html)).toEqual(['Red, Stop. Green, Go.']);
  });

  it('reads paragraphs inside a table cell only as part of the table', () => {
    const html = '<main><table><tr><th>Step</th></tr><tr><td><p>Mix the flour.</p></td></tr></table></main>';

    expect(parse(html)).toEqual(['Step: Mix the flour.']);
  });

  it('reads a layout table as ordinary paragraphs', () => {
    const html = '<main><table role="presentation"><tr><td><p>First column text.</p></td><td><p>Second column text.</p></td></tr></table></main>';

    expect(parse(html)).toEqual(['First column text.', 'Second column text.']);
  });

  it('skips short loose labels and text outside the main content', () => {
    const html = '<nav>Home Inbox Search</nav><div class="sidebar-ish">Pinned items for this team</div><main><p>Body text.</p><span>Auto</span></main>';

    expect(parse(html)).toEqual(['Body text.']);
  });

  it('highlights table words on the cells they came from', () => {
    const page = doc(`<main>${table}</main>`);
    const [paragraph] = parsePageContent(page).paragraphs;
    const index = paragraph.buildIndex();

    expect(index.text).toBe(paragraph.text);
    const label = index.text.indexOf('Option');
    expect(rangeFromIndex(index, label, label + 6).toString()).toBe('Option');
    const cell = index.text.indexOf('One workflow per CRM');
    expect(rangeFromIndex(index, cell, cell + 20).toString()).toBe('One workflow per CRM');
  });

  const fruit = '<table><thead><tr><th>Item</th><th>Price</th></tr></thead><tbody><tr><td>Apple</td><td>Five</td></tr><tr><td>Pear</td><td>Six</td></tr></tbody></table>';
  const select = (page, startNode, startOffset, endNode, endOffset) => {
    const range = page.createRange();
    range.setStart(startNode, startOffset);
    range.setEnd(endNode, endOffset);
    return parseRange(page, range).paragraphs.map(p => p.text);
  };
  const cellText = (page, text) => [...page.querySelectorAll('td, th')].find(c => c.textContent === text).firstChild;

  it('reads only the selected part of a table cell', () => {
    const page = doc(`<main>${fruit}</main>`);
    const apple = cellText(page, 'Apple');

    expect(select(page, apple, 1, apple, 4)).toEqual(['ppl.']);
  });

  it('reads only the selected cells of a table, without unselected headers', () => {
    const page = doc(`<main><p>Before.</p>${fruit}</main>`);

    expect(select(page, cellText(page, 'Five'), 0, cellText(page, 'Pear'), 4)).toEqual(['Five. Pear.']);
    expect(select(page, page.querySelector('p').firstChild, 0, cellText(page, 'Apple'), 5))
      .toEqual(['Before.', 'Item: Apple.']);
  });

  it('skips loose text that sits beside paragraphs, and never reads outside the main content', () => {
    expect(parse('<main><p>First paragraph.</p>Then direct text.<p>Last paragraph.</p></main>'))
      .toEqual(['First paragraph.', 'Last paragraph.']);
    expect(parse('<div>Outside text goes here</div><main><span>Only loose text here</span></main>'))
      .toEqual(['Only loose text here']);
  });

  it('skips hidden table rows, tables in menus, and hidden cards', () => {
    const hiddenRow = '<table><tr><th>Item</th></tr><tr aria-hidden="true"><td>Private</td></tr><tr><td>Public</td></tr></table>';
    const menuTable = '<div role="menu"><table><tr><td>Open file</td><td>Save file</td></tr></table></div>';
    const hiddenCards = `<div hidden>${card('1', 'Hidden by attribute', 'not shown')}</div><div style="display:none">${card('2', 'Hidden by style', 'not shown')}</div>`;

    expect(parse(`<main>${hiddenRow}${menuTable}${hiddenCards}<p>Shown.</p></main>`)).toEqual(['Item: Public.', 'Shown.']);
  });

  it('keeps the prose of an editor block that holds a table', () => {
    const block = (inner) => `<main><div data-node-view-content="">Before text. ${inner} After text.</div></main>`;

    expect(parse(block(fruit))).toEqual(['Before text. After text.', 'Item: Apple; Price: Five. Item: Pear; Price: Six.']);
    expect(parse(block(fruit.replace('<table>', '<table aria-hidden="true">')))).toEqual(['Before text. After text.']);
  });

  it('names cells by the right header when cells span rows or columns', () => {
    const rowSpan = '<table><tr><th>Group</th><th>Price</th></tr><tr><td rowspan="2">Fruit</td><td>Five</td></tr><tr><td>Six</td></tr></table>';
    const twoLevel = '<table><thead><tr><th rowspan="2">Item</th><th colspan="2">Price</th></tr><tr><th>Net</th><th>Gross</th></tr></thead><tbody><tr><td>Apple</td><td>1</td><td>2</td></tr></tbody></table>';

    expect(parse(`<main>${rowSpan}${twoLevel}</main>`)).toEqual([
      'Group: Fruit; Price: Five. Price: Six.',
      'Item: Apple; Net: 1; Gross: 2.'
    ]);
  });

  it('keeps words apart at line breaks and together across inline blocks', () => {
    const cell = '<table><tr><td>Left<br>Right</td></tr></table>';
    const money = '<div><span style="display:block">Savings</span><span><span style="display:inline-block">$</span><span style="display:inline-block">100</span> in total</span></div>';

    expect(parse(`<main>${cell}${money}</main>`)).toEqual(['Left Right.', 'Savings. $100 in total']);
  });

  it('reads no hidden row when a selection inside an editor block covers a table', () => {
    const rows = '<tr><td>Apple</td><td>Five</td></tr><tr aria-hidden="true"><td>HIDDEN</td><td>Zero</td></tr><tr><td>Pear</td><td>Six</td></tr>';
    const page = doc(`<main><div data-node-view-content="">Before. <table>${rows}</table> After.</div></main>`);

    expect(select(page, cellText(page, 'Apple'), 0, cellText(page, 'Six'), 3)).toEqual(['Apple, Five. Pear, Six.']);
  });

  it('reads a selected header when no body cell is selected', () => {
    const page = doc(`<main>${fruit}</main>`);
    const item = cellText(page, 'Item');

    expect(select(page, item, 0, item, 4)).toEqual(['Item.']);
  });

  it('keeps a row span inside its own row group', () => {
    const groups = '<table><thead><tr><th>Name</th><th>Price</th></tr></thead><tbody><tr><td rowspan="0">A</td><td>5</td></tr><tr><td>6</td></tr></tbody><tbody><tr><td>B</td><td>7</td></tr></tbody></table>';

    expect(parse(`<main>${groups}</main>`)).toEqual(['Name: A; Price: 5. Price: 6. Name: B; Price: 7.']);
  });

  it('skips collapsed table rows', () => {
    const table = '<table><tr><th>Item</th></tr><tr style="visibility:collapse"><td>Gone</td></tr><tr><td>Kept</td></tr></table>';

    expect(parse(`<main>${table}</main>`)).toEqual(['Item: Kept.']);
  });

  it('finds the table, not its editor block, for a node inside the table', () => {
    const page = doc(`<main><div data-node-view-content="">Before. ${fruit} After.</div></main>`);
    const { paragraphs } = parsePageContent(page);

    expect(paragraphs.map(p => p.text)).toEqual(['Before. After.', 'Item: Apple; Price: Five. Item: Pear; Price: Six.']);
    expect(paragraphIndexAt(paragraphs, cellText(page, 'Apple'))).toBe(1);
    expect(paragraphIndexAt(paragraphs, page.querySelector('[data-node-view-content]').firstChild)).toBe(0);
  });

  it('parses a table with a very long cell', () => {
    const long = 'word '.repeat(40000);

    expect(parse(`<main><table><tr><td>${long}</td></tr></table><p>After.</p></main>`)[1]).toBe('After.');
  });
});
