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
    storage: { local: { get: vi.fn(async () => ({ ...stored })), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) } },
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

describe('PopupController AI summaries', () => {
  beforeEach(() => vi.resetModules());

  const el = (id) => document.getElementById(id);
  const saved = () => Object.assign({}, ...chrome.storage.local.set.mock.calls.map(([items]) => items));
  const change = (id, value) => {
    el(id).value = value;
    el(id).dispatchEvent(new window.Event('change'));
  };
  const options = (id) => [...el(id).options].map(o => o.value);
  const aiModelReplies = (reply) => {
    const send = chrome.runtime.sendMessage.getMockImplementation();
    chrome.runtime.sendMessage.mockImplementation((message, callback) => {
      if (message.type === 'getAiModels') callback(reply);
      else send(message, callback);
    });
  };

  it('is off by default and hides the key and model fields', async () => {
    setup({});
    const { PopupController } = await import('../../src/popup/popup.js');

    await new PopupController().init();

    expect(el('ai-provider').value).toBe('off');
    expect(el('ai-fields').hidden).toBe(true);
  });

  it('saves a key like the ElevenLabs key: collapsed to Saved with Change, never shown', async () => {
    setup({});
    aiModelReplies({ success: true, models: [{ id: 'claude-opus-5-5', name: 'Claude Opus 5.5' }] });
    const { PopupController } = await import('../../src/popup/popup.js');
    await new PopupController().init();

    change('ai-provider', 'anthropic');
    await vi.waitFor(() => expect(el('ai-fields').hidden).toBe(false));
    expect(el('ai-key-form').hidden).toBe(false);
    expect(el('ai-key-summary').hidden).toBe(true);
    expect(el('ai-key-help').href).toBe('https://platform.claude.com/settings/keys');
    el('ai-key-input').value = 'sk-ant-secret';
    el('save-ai-key').click();
    await vi.waitFor(() => expect(saved().aiApiKey).toBe('sk-ant-secret'));

    expect(saved().aiKeyProvider).toBe('anthropic');
    expect(el('ai-key-summary').hidden).toBe(false);
    expect(el('ai-key-form').hidden).toBe(true);
    expect(el('ai-key-input').value).toBe('');

    el('change-ai-key').click();
    expect(el('ai-key-form').hidden).toBe(false);
    expect(el('change-ai-key').getAttribute('aria-expanded')).toBe('true');
  });

  it('refuses a Claude subscription token, which only works in Claude apps', async () => {
    setup({ aiProvider: 'anthropic' });
    const { PopupController } = await import('../../src/popup/popup.js');
    await new PopupController().init();

    el('ai-key-input').value = 'sk-ant-oat01-abc';
    el('save-ai-key').click();

    await vi.waitFor(() => expect(el('ai-status').textContent).toMatch(/subscription token/));
    expect(saved().aiApiKey).toBeUndefined();
  });

  it('loads the models the saved key can use, and keeps the saved model selected', async () => {
    setup({ aiProvider: 'anthropic', aiApiKey: 'k', aiKeyProvider: 'anthropic', aiModel: 'claude-sonnet-5-5' });
    aiModelReplies({ success: true, models: [
      { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
      { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' }
    ] });
    const { PopupController } = await import('../../src/popup/popup.js');

    await new PopupController().init();
    await vi.waitFor(() => expect(el('ai-model-select').disabled).toBe(false));

    expect(options('ai-model-select')).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5']);
    expect(el('ai-model-select').value).toBe('claude-sonnet-5-5');
    expect(el('ai-key-summary').hidden).toBe(false);
    expect(document.querySelector('#ai-key-summary .ai-key-label').textContent).toBe('Anthropic key');
  });

  it('says why when the provider refuses the key', async () => {
    setup({ aiProvider: 'openai', aiApiKey: 'bad', aiKeyProvider: 'openai' });
    aiModelReplies({ success: false, error: 'OpenAI did not accept this key' });
    const { PopupController } = await import('../../src/popup/popup.js');

    await new PopupController().init();
    await vi.waitFor(() => expect(el('ai-status').textContent).toBe('OpenAI did not accept this key'));

    expect(el('ai-status').className).toMatch(/error/);
    expect(options('ai-model-select')).toEqual(['gpt-5-mini']);
  });

  it('shows why the last summary failed', async () => {
    setup({ aiProvider: 'anthropic', aiApiKey: 'k', aiKeyProvider: 'anthropic', aiLastError: { message: 'Anthropic took longer than 20 seconds', at: 1 } });
    aiModelReplies({ success: true, models: [{ id: 'claude-opus-5-5', name: 'Claude Opus 5.5' }] });
    const { PopupController } = await import('../../src/popup/popup.js');

    await new PopupController().init();

    await vi.waitFor(() => expect(el('ai-status').textContent).toBe('Last summary failed: Anthropic took longer than 20 seconds'));
  });

  it('saves the chosen model', async () => {
    setup({ aiProvider: 'anthropic', aiApiKey: 'k', aiKeyProvider: 'anthropic' });
    aiModelReplies({ success: true, models: [
      { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
      { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' }
    ] });
    const { PopupController } = await import('../../src/popup/popup.js');
    await new PopupController().init();
    await vi.waitFor(() => expect(el('ai-model-select').disabled).toBe(false));

    change('ai-model-select', 'claude-haiku-5-5');

    await vi.waitFor(() => expect(saved().aiModel).toBe('claude-haiku-5-5'));
  });

  it('drops the old key and model when switching to another provider', async () => {
    setup({ aiProvider: 'openai', aiApiKey: 'sk-test', aiKeyProvider: 'openai', aiModel: 'gpt-5' });
    const { PopupController } = await import('../../src/popup/popup.js');
    await new PopupController().init();

    change('ai-provider', 'anthropic');
    await vi.waitFor(() => expect(chrome.storage.local.remove).toHaveBeenCalledWith(['aiApiKey', 'aiKeyProvider', 'aiModel']));

    expect(el('ai-key-form').hidden).toBe(false);
    expect(el('ai-key-summary').hidden).toBe(true);
    expect(options('ai-model-select')).toEqual(['claude-opus-5-5']);
  });

  it('drops the old key when switching to another provider through Off', async () => {
    setup({ aiProvider: 'off', aiApiKey: 'sk-ant-secret', aiKeyProvider: 'anthropic', aiModel: 'claude-sonnet-5-5' });
    const { PopupController } = await import('../../src/popup/popup.js');
    await new PopupController().init();

    change('ai-provider', 'openai');
    await vi.waitFor(() => expect(chrome.storage.local.remove).toHaveBeenCalledWith(['aiApiKey', 'aiKeyProvider', 'aiModel']));

    expect(el('ai-key-summary').hidden).toBe(true);
  });

  it('shows the key as saved again when switching back to its provider', async () => {
    setup({ aiProvider: 'off', aiApiKey: 'sk-ant-secret', aiKeyProvider: 'anthropic' });
    aiModelReplies({ success: true, models: [{ id: 'claude-opus-5-5', name: 'Claude Opus 5.5' }] });
    const { PopupController } = await import('../../src/popup/popup.js');
    await new PopupController().init();

    change('ai-provider', 'anthropic');
    await vi.waitFor(() => expect(saved().aiProvider).toBe('anthropic'));

    expect(chrome.storage.local.remove).not.toHaveBeenCalled();
    expect(el('ai-key-summary').hidden).toBe(false);
  });

  it('keeps the key when turned off', async () => {
    setup({ aiProvider: 'openai', aiApiKey: 'sk-test', aiKeyProvider: 'openai' });
    aiModelReplies({ success: true, models: [] });
    const { PopupController } = await import('../../src/popup/popup.js');
    await new PopupController().init();

    change('ai-provider', 'off');
    await vi.waitFor(() => expect(saved().aiProvider).toBe('off'));

    expect(chrome.storage.local.remove).not.toHaveBeenCalled();
  });
});
