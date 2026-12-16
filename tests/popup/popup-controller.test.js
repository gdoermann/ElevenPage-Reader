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
        if (message.type === 'getModels') {
          callback({ success: true, models: [
            { model_id: 'eleven_flash_v2_5', name: 'Eleven Flash v2.5' },
            { model_id: 'eleven_multilingual_v2', name: 'Eleven Multilingual v2' }
          ] });
        } else if (message.type === 'getVoices') {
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

describe('PopupController model picker', () => {
  beforeEach(() => vi.resetModules());

  it('lists models and starts on eleven_flash_v2_5', async () => {
    setup({ apiKey: 'sk_test_key_12345678', selectedVoiceId: 'vA' });
    const { PopupController } = await import('../../src/popup/popup.js');

    await new PopupController().init();

    const select = document.getElementById('model-select');
    expect([...select.options].map((o) => o.value)).toEqual(['eleven_flash_v2_5', 'eleven_multilingual_v2']);
    expect(select.value).toBe('eleven_flash_v2_5');
    expect(select.disabled).toBe(false);
  });

  it('reselects the saved model and saves a new choice', async () => {
    setup({ apiKey: 'sk_test_key_12345678', selectedVoiceId: 'vA', selectedModelId: 'eleven_multilingual_v2' });
    const { PopupController } = await import('../../src/popup/popup.js');
    await new PopupController().init();
    const select = document.getElementById('model-select');
    expect(select.value).toBe('eleven_multilingual_v2');

    select.value = 'eleven_flash_v2_5';
    select.dispatchEvent(new window.Event('change'));

    expect(global.chrome.storage.local.set).toHaveBeenCalledWith({ selectedModelId: 'eleven_flash_v2_5' });
  });

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('fills the picker right after the first key is saved', async () => {
    setup({});
    const { PopupController } = await import('../../src/popup/popup.js');
    await new PopupController().init();

    document.getElementById('api-key-input').value = 'sk_new_key_87654321';
    document.getElementById('save-api-key').click();
    await flush();

    const select = document.getElementById('model-select');
    expect(select.disabled).toBe(false);
    expect(select.options.length).toBe(2);
  });

  it('shows the saved model when the list cannot load', async () => {
    setup({ apiKey: 'sk_test_key_12345678', selectedVoiceId: 'vA', selectedModelId: 'eleven_multilingual_v2' });
    const send = global.chrome.runtime.sendMessage;
    global.chrome.runtime.sendMessage = vi.fn((message, callback) => (
      message.type === 'getModels' ? callback({ success: false, error: 'offline' }) : send(message, callback)
    ));
    const { PopupController } = await import('../../src/popup/popup.js');

    await new PopupController().init();
    await flush();

    expect(document.getElementById('model-select').value).toBe('eleven_multilingual_v2');
  });

  it('keeps a saved model the list no longer offers', async () => {
    setup({ apiKey: 'sk_test_key_12345678', selectedVoiceId: 'vA', selectedModelId: 'eleven_turbo_v2_5' });
    const { PopupController } = await import('../../src/popup/popup.js');

    await new PopupController().init();
    await flush();

    expect(document.getElementById('model-select').value).toBe('eleven_turbo_v2_5');
  });

  it('ignores a model list that arrives after a newer one', async () => {
    setup({ apiKey: 'sk_test_key_12345678', selectedVoiceId: 'vA' });
    const send = global.chrome.runtime.sendMessage;
    const pending = [];
    global.chrome.runtime.sendMessage = vi.fn((message, callback) => (
      message.type === 'getModels' ? pending.push(callback) : send(message, callback)
    ));
    const { PopupController } = await import('../../src/popup/popup.js');
    const controller = new PopupController();
    await controller.init();
    controller.loadModels();
    await flush();

    pending[1]({ success: true, models: [{ model_id: 'new_model', name: 'New' }] });
    await flush();
    pending[0]({ success: true, models: [{ model_id: 'old_model', name: 'Old' }] });
    await flush();

    const select = document.getElementById('model-select');
    expect([...select.options].map((o) => o.value)).toContain('new_model');
    expect([...select.options].map((o) => o.value)).not.toContain('old_model');
  });

  it('disables the picker when the saved model cannot be read', async () => {
    setup({ apiKey: 'sk_test_key_12345678', selectedVoiceId: 'vA' });
    const { PopupController } = await import('../../src/popup/popup.js');
    const controller = new PopupController();
    await controller.init();
    await flush();
    global.chrome.storage.local.get = vi.fn(() => Promise.reject(new Error('storage gone')));

    await controller.loadModels();

    expect(document.getElementById('model-select').disabled).toBe(true);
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
