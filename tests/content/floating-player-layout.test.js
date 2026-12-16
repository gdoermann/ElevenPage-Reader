import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
global.document = dom.window.document;
global.window = dom.window;

let stored;

global.chrome = {
  runtime: {
    sendMessage: vi.fn((message, callback) => callback?.({ success: false }))
  },
  storage: {
    local: {
      get: vi.fn(async (keys) => ({ ...stored })),
      set: vi.fn(async (items) => { Object.assign(stored, items); })
    }
  }
};

const { FloatingPlayer } = await import('../../src/content/floating-player.js');

describe('FloatingPlayer layout', () => {
  let player;
  const container = () => document.getElementById('elevenlabs-floating-player');
  const click = (selector) => container().querySelector(selector).click();

  beforeEach(() => {
    document.body.innerHTML = '';
    stored = {};
    vi.clearAllMocks();
    player = new FloatingPlayer();
  });

  afterEach(() => player.destroy());

  it('starts as a collapsed tab docked to the edge', async () => {
    player.show();
    await player.ready;

    expect(container().dataset.mode).toBe('docked');
    expect(container().dataset.open).toBe('false');
  });

  it('opens the column from the tab and collapses it again', async () => {
    player.show();
    await player.ready;

    click('.elevenlabs-fp-tab');
    expect(container().dataset.open).toBe('true');

    click('.elevenlabs-fp-collapse');
    expect(container().dataset.open).toBe('false');
  });

  it('opens when asked to', async () => {
    player.show();
    await player.ready;

    player.open();

    expect(container().dataset.open).toBe('true');
  });

  it('pops out to a floating card and saves the layout', async () => {
    player.show();
    await player.ready;
    player.open();

    click('.elevenlabs-fp-popout');

    expect(container().dataset.mode).toBe('floating');
    expect(stored.playerLayout).toMatchObject({ mode: 'floating', open: true });
  });

  it('pops back in to the open docked column', async () => {
    stored = { playerLayout: { mode: 'floating', open: true, x: 100, y: 50, dockTop: 200 } };
    player.show();
    await player.ready;

    click('.elevenlabs-fp-popout');

    expect(container().dataset.mode).toBe('docked');
    expect(container().dataset.open).toBe('true');
    expect(stored.playerLayout.mode).toBe('docked');
  });

  it('restores a saved floating position', async () => {
    stored = { playerLayout: { mode: 'floating', open: true, x: 100, y: 50, dockTop: 200 } };

    player.show();
    await player.ready;

    expect(container().dataset.mode).toBe('floating');
    expect(container().style.left).toBe('100px');
    expect(container().style.top).toBe('50px');
  });

  it('shows the paragraph being read as n/total', async () => {
    player.show();
    await player.ready;

    player.updatePlaybackState({ status: 'playing', speed: 1, currentParagraphIndex: 2, totalParagraphs: 12 });

    expect(container().querySelector('.elevenlabs-fp-status').textContent).toBe('3/12');
  });
});
