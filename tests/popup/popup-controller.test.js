import { describe, it, expect, vi, beforeEach } from 'vitest';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';

const popupHtml = fs.readFileSync(path.resolve(__dirname, '../../src/popup/popup.html'), 'utf8');

function setup(stored) {
  const dom = new JSDOM(popupHtml);
  global.document = dom.window.document;
  global.window = dom.window;
  global.chrome = {
    storage: { local: { get: vi.fn(async () => ({ ...stored })), set: vi.fn(async () => {}) } },
    runtime: {
      lastError: null,
      onMessage: { addListener: vi.fn() },
      sendMessage: vi.fn((message, callback) => {
        if (message.type === 'getVoices') {
          callback({ success: true, voices: [
            { voice_id: 'vA', name: 'Alpha', category: 'premade' },
            { voice_id: 'vB', name: 'Beta', category: 'premade' }
          ] });
        } else {
          callback({ success: true });
        }
      })
    }
  };
}

describe('PopupController saved voice', () => {
  beforeEach(() => vi.resetModules());

  it('reselects the saved voice when the popup reopens', async () => {
    setup({ apiKey: 'sk_test_key_12345678', selectedVoiceId: 'vB' });
    const { PopupController } = await import('../../src/popup/popup.js');

    await new PopupController().init();

    expect(document.getElementById('voice-select').value).toBe('vB');
    expect(document.getElementById('play-pause-btn').disabled).toBe(false);
  });
});

describe('PopupController API key section', () => {
  beforeEach(() => vi.resetModules());

  const isHidden = (id) => document.getElementById(id).hidden;

  it('collapses the key form when a key is saved', async () => {
    setup({ apiKey: 'sk_test_key_12345678' });
    const { PopupController } = await import('../../src/popup/popup.js');

    await new PopupController().init();

    expect(isHidden('api-key-form')).toBe(true);
    expect(isHidden('api-key-summary')).toBe(false);
  });

  it('opens the key form from Change', async () => {
    setup({ apiKey: 'sk_test_key_12345678' });
    const { PopupController } = await import('../../src/popup/popup.js');
    await new PopupController().init();

    document.getElementById('change-api-key').click();

    expect(isHidden('api-key-form')).toBe(false);
  });

  it('shows the key form when no key is saved', async () => {
    setup({});
    const { PopupController } = await import('../../src/popup/popup.js');

    await new PopupController().init();

    expect(isHidden('api-key-form')).toBe(false);
    expect(isHidden('api-key-summary')).toBe(true);
  });

  it('collapses the key form after a key is saved', async () => {
    setup({});
    const { PopupController } = await import('../../src/popup/popup.js');
    await new PopupController().init();

    document.getElementById('api-key-input').value = 'sk_new_key_87654321';
    document.getElementById('save-api-key').click();
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(isHidden('api-key-form')).toBe(true);
    expect(isHidden('api-key-summary')).toBe(false);
  });
});

describe('PopupController keyboard shortcuts link', () => {
  beforeEach(() => vi.resetModules());

  it('opens the browser shortcut settings', async () => {
    setup({ apiKey: 'sk_test_key_12345678' });
    global.chrome.tabs = { create: vi.fn() };
    const { PopupController } = await import('../../src/popup/popup.js');
    await new PopupController().init();

    document.getElementById('shortcuts-btn').click();

    expect(global.chrome.tabs.create).toHaveBeenCalledWith({ url: 'chrome://extensions/shortcuts' });
  });
});
