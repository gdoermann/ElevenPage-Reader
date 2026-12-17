/**
 * Tests for the highlight manager. Highlights are CSS Custom Highlight API
 * ranges, so the page DOM must stay byte-for-byte unchanged while reading.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { JSDOM } from 'jsdom';

import {
  HighlightManager,
  SENTENCE_HIGHLIGHT_NAME,
  WORD_HIGHLIGHT_NAME
} from '../../src/content/highlight-manager.js';
import { parsePageContent, escapeHtml } from '../../src/content/text-parser.js';

class FakeHighlight {
  constructor(...ranges) {
    this.ranges = ranges;
  }
}

function setup(bodyHtml) {
  const dom = new JSDOM(`<!DOCTYPE html><html><body><main>${bodyHtml}</main></body></html>`);
  global.document = dom.window.document;
  global.window = dom.window;
  global.Highlight = FakeHighlight;
  global.CSS = { highlights: new Map() };
  const parsedContent = parsePageContent(dom.window.document);
  const highlightManager = new HighlightManager();
  highlightManager.setParsedContent(parsedContent);
  return { document: dom.window.document, parsedContent, highlightManager };
}

const highlighted = (name) => {
  const entry = CSS.highlights.get(name);
  return entry ? entry.ranges.map(r => r.toString()) : [];
};

describe('HighlightManager', () => {
  beforeEach(() => {
    delete global.CSS;
    delete global.Highlight;
  });

  it('highlights a word inside inline markup without changing the page', () => {
    const { document, highlightManager } = setup('<p>Hello <b>bold</b> world. Next one.</p>');
    const before = document.body.innerHTML;

    highlightManager.highlightWord(0, 0, 1);

    expect(highlighted(WORD_HIGHLIGHT_NAME)).toEqual(['bold']);
    expect(highlighted(SENTENCE_HIGHLIGHT_NAME)).toEqual(['Hello bold world.']);
    expect(document.body.innerHTML).toBe(before);
  });

  it('highlights a table word on its header or cell', () => {
    const { highlightManager, parsedContent } = setup(
      '<table><thead><tr><th>Plan</th><th>Cost</th></tr></thead><tbody><tr><td>Basic tier</td><td>Low</td></tr></tbody></table>'
    );
    expect(parsedContent.paragraphs[0].text).toBe('Plan: Basic tier; Cost: Low.');

    highlightManager.highlightWord(0, 0, 0);
    expect(highlighted(WORD_HIGHLIGHT_NAME)).toEqual(['Plan']);

    highlightManager.highlightWord(0, 0, 2);
    expect(highlighted(WORD_HIGHLIGHT_NAME)).toEqual(['tier']);
  });

  it('highlights a table row without the rows before it', () => {
    const { highlightManager, parsedContent } = setup(
      '<table><thead><tr><th>Item</th><th>Price</th></tr></thead><tbody><tr><td>Apple</td><td>Five</td></tr><tr><td>Pear</td><td>Six</td></tr></tbody></table>'
    );
    expect(parsedContent.paragraphs[0].sentences.map(s => s.text)).toEqual(['Item: Apple; Price: Five.', 'Item: Pear; Price: Six.']);

    highlightManager.highlightSentence(0, 1);

    const ranges = highlighted(SENTENCE_HIGHLIGHT_NAME).join('|');
    expect(ranges).toContain('Pear');
    expect(ranges).toContain('Six');
    expect(ranges).not.toContain('Apple');
    expect(ranges).not.toContain('Five');
  });

  it('leaves skipped content between highlighted words unhighlighted', () => {
    const { highlightManager, parsedContent } = setup(
      '<div data-node-view-content="">Before <table><tr><td>Apple</td></tr></table> after.</div><table><tr><td>Left <button>Sort</button> Right</td></tr></table>'
    );
    expect(parsedContent.paragraphs.map(p => p.text)).toEqual(['Before after.', 'Apple.', 'Left Right.']);

    highlightManager.highlightSentence(0, 0);
    expect(highlighted(SENTENCE_HIGHLIGHT_NAME).join('|')).not.toContain('Apple');

    highlightManager.highlightSentence(2, 0);
    expect(highlighted(SENTENCE_HIGHLIGHT_NAME).join('|')).not.toContain('Sort');
  });

  it('highlights a whole section while its spoken summary plays', () => {
    const { highlightManager } = setup(
      '<p>Intro words here.</p><table><thead><tr><th>Item</th></tr></thead><tbody><tr><td>Apple</td></tr><tr><td>Pear</td></tr></tbody></table>'
    );
    const summary = { characters: [...'Two fruits.'], character_start_times_seconds: [...'Two fruits.'].map((_, i) => i / 10), character_end_times_seconds: [...'Two fruits.'].map((_, i) => (i + 1) / 10), sectionSummary: true };

    highlightManager.updateFromTimestamp(0.5, summary, 1);

    const ranges = highlighted(SENTENCE_HIGHLIGHT_NAME).join('|');
    expect(ranges).toContain('Apple');
    expect(ranges).toContain('Pear');
    expect(ranges).not.toContain('Intro');
    expect(highlighted(WORD_HIGHLIGHT_NAME)).toEqual([]);
  });

  it('keeps exactly one word and one sentence highlighted', () => {
    const { highlightManager } = setup('<p>One two. Three four.</p>');

    highlightManager.highlightWord(0, 0, 0);
    highlightManager.highlightWord(0, 1, 1);

    expect(highlighted(WORD_HIGHLIGHT_NAME)).toEqual(['four.']);
    expect(highlighted(SENTENCE_HIGHLIGHT_NAME)).toEqual(['Three four.']);
  });

  it('highlights a word split across text nodes', () => {
    const { highlightManager } = setup('<p>foo<i>bar</i> baz</p>');

    highlightManager.highlightWord(0, 0, 0);

    expect(highlighted(WORD_HIGHLIGHT_NAME)).toEqual(['foobar']);
  });

  it('skips aria-hidden text and collapses whitespace', () => {
    const { highlightManager } = setup('<p>  Read\n  <span aria-hidden="true">skip</span>this   now. </p>');

    highlightManager.highlightWord(0, 0, 2);

    expect(highlighted(WORD_HIGHLIGHT_NAME)).toEqual(['now.']);
  });

  it('clears highlights and resets state', () => {
    const { document, highlightManager } = setup('<p>One two.</p>');
    const before = document.body.innerHTML;

    highlightManager.highlightWord(0, 0, 1);
    highlightManager.clearHighlights();

    expect(CSS.highlights.size).toBe(0);
    expect(highlightManager.getCurrentState()).toEqual({ paragraphIndex: -1, sentenceIndex: -1, wordIndex: -1 });
    expect(document.body.innerHTML).toBe(before);
  });

  it('does nothing when the browser has no Highlight API', () => {
    const { document, highlightManager } = setup('<p>One two.</p>');
    delete global.CSS;
    const before = document.body.innerHTML;

    highlightManager.highlightWord(0, 0, 1);

    expect(highlightManager.getCurrentState()).toEqual({ paragraphIndex: 0, sentenceIndex: 0, wordIndex: 1 });
    expect(document.body.innerHTML).toBe(before);
  });

  it('every word range covers exactly that word', () => {
    const word = fc.stringOf(fc.constantFrom(...'abcXYZ019'), { minLength: 1, maxLength: 8 });
    const sentence = fc.array(word, { minLength: 1, maxLength: 6 }).map(ws => ws.join(' ') + '.');
    fc.assert(
      fc.property(fc.array(sentence, { minLength: 1, maxLength: 4 }), fc.boolean(), (sentences, wrapFirst) => {
        const text = sentences.join(' ');
        const html = wrapFirst
          ? `<p><em>${escapeHtml(text.slice(0, 3))}</em>${escapeHtml(text.slice(3))}</p>`
          : `<p>${escapeHtml(text)}</p>`;
        const { parsedContent, highlightManager } = setup(html);
        parsedContent.paragraphs[0].sentences.forEach((s, sIdx) => {
          s.words.forEach((w, wIdx) => {
            highlightManager.highlightWord(0, sIdx, wIdx);
            expect(highlighted(WORD_HIGHLIGHT_NAME)).toEqual([w.text]);
          });
        });
      }),
      { numRuns: 50 }
    );
  });

  it('maps an audio timestamp to the spoken word', () => {
    const { highlightManager } = setup('<p>Alpha beta.</p>');
    const characters = [...'Alpha beta.'];
    const alignment = {
      characters,
      character_start_times_seconds: characters.map((_, i) => i * 0.1),
      character_end_times_seconds: characters.map((_, i) => (i + 1) * 0.1)
    };

    highlightManager.updateFromTimestamp(0.75, alignment, 0);

    expect(highlighted(WORD_HIGHLIGHT_NAME)).toEqual(['beta.']);
  });
});
