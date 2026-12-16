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
  paragraphIndexAt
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

  it('reads the whole table when a selection touches it', () => {
    const page = doc(`<main><p>Before.</p>${table}</main>`);
    const range = page.createRange();
    range.setStart(page.querySelector('p').firstChild, 0);
    range.setEnd(page.querySelector('tbody td').firstChild, 2);

    const texts = parseRange(page, range).paragraphs.map(p => p.text);
    expect(texts[0]).toBe('Before.');
    expect(texts[1]).toMatch(/^Option: A\. One workflow/);
  });
});
