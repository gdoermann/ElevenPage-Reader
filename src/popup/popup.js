// Narratable - Popup UI
// Extension popup for settings and controls

import { MessageType, PlaybackStatus, STORAGE_KEYS, DEFAULTS, AI_DEFAULT_MODELS } from '../shared/constants.js';

const AI_PROVIDER_DETAILS = {
  anthropic: { name: 'Anthropic', keyUrl: 'https://platform.claude.com/settings/keys' },
  openai: { name: 'OpenAI', keyUrl: 'https://platform.openai.com/api-keys' }
};

/**
 * PopupController - Manages popup UI state and interactions
 */
class PopupController {
  constructor() {
    this.elements = {};
    this.currentState = null;
    this.apiKeyVisible = false;
  }

  /**
   * Initialize the popup
   */
  async init() {
    this.cacheElements();
    this.bindEvents();
    await this.loadSavedSettings();
    await this.syncState();
    this.setupMessageListener();
  }

  /**
   * Cache DOM element references
   */
  cacheElements() {
    this.elements = {
      apiKeyInput: document.getElementById('api-key-input'),
      toggleKeyVisibility: document.getElementById('toggle-key-visibility'),
      saveApiKey: document.getElementById('save-api-key'),
      apiKeyStatus: document.getElementById('api-key-status'),
      apiKeySummary: document.getElementById('api-key-summary'),
      apiKeyForm: document.getElementById('api-key-form'),
      changeApiKey: document.getElementById('change-api-key'),
      voiceSelect: document.getElementById('voice-select'),
      modelSelect: document.getElementById('model-select'),
      refreshVoices: document.getElementById('refresh-voices'),
      voiceStatus: document.getElementById('voice-status'),
      playPauseBtn: document.getElementById('play-pause-btn'),
      stopBtn: document.getElementById('stop-btn'),
      speedSelect: document.getElementById('speed-select'),
      playbackStatus: document.getElementById('playback-status'),
      errorDisplay: document.getElementById('error-display'),
      playIcon: document.querySelector('.play-icon'),
      pauseIcon: document.querySelector('.pause-icon'),
      playLabel: document.querySelector('.play-label'),
      statusIndicator: document.querySelector('.status-indicator'),
      statusText: document.querySelector('.status-text'),
      autoStartCheckbox: document.getElementById('auto-start-checkbox'),
      autoContinueCheckbox: document.getElementById('auto-continue-checkbox'),
      aiProvider: document.getElementById('ai-provider'),
      aiFields: document.getElementById('ai-fields'),
      aiKeyInput: document.getElementById('ai-key-input'),
      saveAiKey: document.getElementById('save-ai-key'),
      aiKeySummary: document.getElementById('ai-key-summary'),
      aiKeyForm: document.getElementById('ai-key-form'),
      changeAiKey: document.getElementById('change-ai-key'),
      toggleAiKeyVisibility: document.getElementById('toggle-ai-key-visibility'),
      aiKeyLabels: document.querySelectorAll('.ai-key-label'),
      aiKeyHelp: document.getElementById('ai-key-help'),
      aiModelSelect: document.getElementById('ai-model-select'),
      refreshAiModels: document.getElementById('refresh-ai-models'),
      aiStatus: document.getElementById('ai-status'),
      showPlayerBtn: document.getElementById('show-player-btn'),
      shortcutsBtn: document.getElementById('shortcuts-btn')
    };
  }


  /**
   * Bind event listeners
   */
  bindEvents() {
    // API Key events
    this.elements.toggleKeyVisibility.addEventListener('click', () => this.toggleApiKeyVisibility());
    this.elements.saveApiKey.addEventListener('click', () => this.saveApiKey());
    this.elements.changeApiKey.addEventListener('click', () => this.toggleKeyForm());
    this.elements.apiKeyInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.saveApiKey();
    });

    // Voice events
    this.elements.refreshVoices.addEventListener('click', () => this.loadVoices());
    this.elements.voiceSelect.addEventListener('change', () => this.selectVoice());
    this.elements.modelSelect.addEventListener('change', () => {
      chrome.storage.local.set({ [STORAGE_KEYS.SELECTED_MODEL_ID]: this.elements.modelSelect.value });
    });

    // Playback events
    this.elements.playPauseBtn.addEventListener('click', () => this.togglePlayPause());
    this.elements.stopBtn.addEventListener('click', () => this.stop());
    this.elements.speedSelect.addEventListener('change', () => this.setSpeed());

    // Auto-continue event
    this.elements.autoContinueCheckbox.addEventListener('change', () => this.toggleAutoContinue());

    // Auto-start event
    this.elements.autoStartCheckbox.addEventListener('change', () => this.toggleAutoStart());

    // AI summary events
    this.elements.aiProvider.addEventListener('change', () => this.saveAiProvider());
    this.elements.saveAiKey.addEventListener('click', () => this.saveAiKey());
    this.elements.aiKeyInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.saveAiKey();
    });
    this.elements.changeAiKey.addEventListener('click', () => this.toggleAiKeyForm());
    this.elements.toggleAiKeyVisibility.addEventListener('click', () => {
      const show = this.elements.aiKeyInput.type === 'password';
      this.elements.aiKeyInput.type = show ? 'text' : 'password';
      this.elements.toggleAiKeyVisibility.setAttribute('aria-pressed', String(show));
    });
    this.elements.aiModelSelect.addEventListener('change', () => {
      chrome.storage.local.set({ [STORAGE_KEYS.AI_MODEL]: this.elements.aiModelSelect.value });
    });
    this.elements.refreshAiModels.addEventListener('click', () => this.loadAiModels());

    // Show player button
    this.elements.showPlayerBtn.addEventListener('click', () => this.showPlayer());
    this.elements.shortcutsBtn.addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
  }

  /**
   * Load saved settings from storage
   */
  async loadSavedSettings() {
    try {
      const result = await chrome.storage.local.get([
        STORAGE_KEYS.API_KEY,
        STORAGE_KEYS.SELECTED_VOICE_ID,
        STORAGE_KEYS.PLAYBACK_SPEED,
        STORAGE_KEYS.AUTO_START,
        STORAGE_KEYS.AI_PROVIDER,
        STORAGE_KEYS.AI_API_KEY,
        STORAGE_KEYS.AI_KEY_PROVIDER,
        STORAGE_KEYS.AI_MODEL,
        STORAGE_KEYS.AI_LAST_ERROR
      ]);

      const aiProvider = result[STORAGE_KEYS.AI_PROVIDER] || 'off';
      this.elements.aiProvider.value = aiProvider;
      this.renderAiFields(Boolean(result[STORAGE_KEYS.AI_API_KEY]) && result[STORAGE_KEYS.AI_KEY_PROVIDER] === aiProvider);
      const lastError = result[STORAGE_KEYS.AI_LAST_ERROR];
      if (lastError?.message && AI_DEFAULT_MODELS[aiProvider]) {
        this.showStatus(this.elements.aiStatus, `Last summary failed: ${lastError.message}`, 'error');
      }

      // Set before loadVoices so the dropdown can reselect it
      if (result[STORAGE_KEYS.SELECTED_VOICE_ID]) {
        this.elements.voiceSelect.dataset.savedVoiceId = result[STORAGE_KEYS.SELECTED_VOICE_ID];
      }

      // Load API key (masked)
      if (result[STORAGE_KEYS.API_KEY]) {
        this.elements.apiKeyInput.value = this.maskApiKey(result[STORAGE_KEYS.API_KEY]);
        this.elements.apiKeyInput.dataset.hasKey = 'true';
        this.setKeySaved(true);

        // Enable voice selection and load voices
        // Not awaited: a slow model list must not hold up the other settings
        this.loadModels();
        await this.loadVoices();
      }

      // Load playback speed
      if (result[STORAGE_KEYS.PLAYBACK_SPEED]) {
        this.elements.speedSelect.value = result[STORAGE_KEYS.PLAYBACK_SPEED];
      }

      // Load auto-start setting (default to true)
      const autoStart = result[STORAGE_KEYS.AUTO_START];
      this.elements.autoStartCheckbox.checked = autoStart !== false;
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  }

  /**
   * Show the key and model fields only while a provider is chosen. A saved
   * key is never put back in the field.
   * @param {boolean} keySaved
   */
  renderAiFields(keySaved) {
    const provider = this.elements.aiProvider.value;
    const details = AI_PROVIDER_DETAILS[provider];
    this.elements.aiFields.hidden = !details;
    if (!details) return;
    this.elements.aiKeyInput.value = '';
    this.elements.aiKeyInput.type = 'password';
    this.elements.toggleAiKeyVisibility.setAttribute('aria-pressed', 'false');
    this.elements.aiKeyLabels.forEach(label => { label.textContent = `${details.name} key`; });
    this.elements.aiKeyHelp.href = details.keyUrl;
    this.elements.aiKeyHelp.textContent = `Get a key from ${details.name}`;
    this.elements.aiKeySummary.hidden = !keySaved;
    this.elements.aiKeyForm.hidden = keySaved;
    this.elements.changeAiKey.setAttribute('aria-expanded', 'false');
    if (keySaved) {
      this.loadAiModels();
    } else {
      this.showAiModels(AI_DEFAULT_MODELS[provider]);
    }
  }

  toggleAiKeyForm() {
    const open = this.elements.aiKeyForm.hidden;
    this.elements.aiKeyForm.hidden = !open;
    this.elements.changeAiKey.setAttribute('aria-expanded', String(open));
    if (open) this.elements.aiKeyInput.focus();
  }

  /**
   * Fill the AI model picker; the selected model always stays listed
   * @param {string} selected
   * @param {Array<{id: string, name: string}>} [models] - none while the list is unknown
   */
  showAiModels(selected, models) {
    const select = this.elements.aiModelSelect;
    const option = ({ id, name }) => {
      const element = document.createElement('option');
      element.value = id;
      element.textContent = name || id;
      return element;
    };
    const list = models ? [...models] : [];
    if (!list.some(({ id }) => id === selected)) list.push({ id: selected });
    select.replaceChildren(...list.map(option));
    select.value = selected;
    select.disabled = !models;
  }

  /**
   * Ask the provider which models the saved key can use. This is also the
   * first place a wrong key shows up.
   */
  async loadAiModels() {
    const request = this.aiModelRequest = (this.aiModelRequest ?? 0) + 1;
    const provider = this.elements.aiProvider.value;
    const stored = await chrome.storage.local.get([STORAGE_KEYS.AI_MODEL]);
    if (request !== this.aiModelRequest) return;
    const selected = stored[STORAGE_KEYS.AI_MODEL] || AI_DEFAULT_MODELS[provider];
    this.showAiModels(selected);

    const response = await this.sendMessage(MessageType.GET_AI_MODELS, {}).catch(error => ({ error: error.message }));
    if (request !== this.aiModelRequest) return;
    if (!response?.success) {
      this.showStatus(this.elements.aiStatus, response?.error || 'Could not load models', 'error');
      return;
    }
    this.showAiModels(selected, response.models);
  }

  async saveAiProvider() {
    const provider = this.elements.aiProvider.value;
    const stored = await chrome.storage.local.get([STORAGE_KEYS.AI_API_KEY, STORAGE_KEYS.AI_KEY_PROVIDER]);
    const owner = stored[STORAGE_KEYS.AI_KEY_PROVIDER];
    let keySaved = Boolean(stored[STORAGE_KEYS.AI_API_KEY]) && owner === provider;
    // A key or model for one provider must never be sent to the other
    if (AI_DEFAULT_MODELS[provider] && stored[STORAGE_KEYS.AI_API_KEY] && owner !== provider) {
      await chrome.storage.local.remove([STORAGE_KEYS.AI_API_KEY, STORAGE_KEYS.AI_KEY_PROVIDER, STORAGE_KEYS.AI_MODEL]);
      keySaved = false;
    }
    await chrome.storage.local.set({ [STORAGE_KEYS.AI_PROVIDER]: provider, [STORAGE_KEYS.AI_LAST_ERROR]: null });
    this.elements.aiStatus.style.display = 'none';
    this.renderAiFields(keySaved);
  }

  async saveAiKey() {
    const key = this.elements.aiKeyInput.value.trim();
    if (!key) {
      this.showStatus(this.elements.aiStatus, 'Paste a key to save', 'info');
      return;
    }
    // Subscription tokens are for Claude's own apps; extensions need a Console API key
    if (this.elements.aiProvider.value === 'anthropic' && key.startsWith('sk-ant-oat')) {
      this.showStatus(this.elements.aiStatus, 'This is a Claude subscription token. Create an API key in the Claude Console and paste that instead.', 'error');
      return;
    }
    await chrome.storage.local.set({
      [STORAGE_KEYS.AI_API_KEY]: key,
      [STORAGE_KEYS.AI_KEY_PROVIDER]: this.elements.aiProvider.value,
      [STORAGE_KEYS.AI_LAST_ERROR]: null
    });
    this.showStatus(this.elements.aiStatus, 'Key saved', 'success');
    this.renderAiFields(true);
  }

  /**
   * Collapse the key form to a one-line summary once a key is saved
   * @param {boolean} saved
   */
  setKeySaved(saved) {
    this.elements.apiKeySummary.hidden = !saved;
    this.elements.apiKeyForm.hidden = saved;
    this.elements.changeApiKey.setAttribute('aria-expanded', 'false');
  }

  toggleKeyForm() {
    const open = this.elements.apiKeyForm.hidden;
    this.elements.apiKeyForm.hidden = !open;
    this.elements.changeApiKey.setAttribute('aria-expanded', String(open));
    if (open) this.elements.apiKeyInput.focus();
  }

  /**
   * Mask API key for display
   * @param {string} key - The API key
   * @returns {string} Masked key
   */
  maskApiKey(key) {
    if (!key || key.length < 8) return '••••••••';
    return key.substring(0, 4) + '••••••••' + key.substring(key.length - 4);
  }

  /**
   * Toggle API key visibility
   */
  toggleApiKeyVisibility() {
    this.apiKeyVisible = !this.apiKeyVisible;

    if (this.apiKeyVisible) {
      // Show actual key from storage
      chrome.storage.local.get([STORAGE_KEYS.API_KEY], (result) => {
        if (result[STORAGE_KEYS.API_KEY]) {
          this.elements.apiKeyInput.type = 'text';
          this.elements.apiKeyInput.value = result[STORAGE_KEYS.API_KEY];
        }
      });
      this.elements.toggleKeyVisibility.setAttribute('aria-pressed', 'true');
    } else {
      // Mask the key
      chrome.storage.local.get([STORAGE_KEYS.API_KEY], (result) => {
        if (result[STORAGE_KEYS.API_KEY]) {
          this.elements.apiKeyInput.type = 'password';
          this.elements.apiKeyInput.value = this.maskApiKey(result[STORAGE_KEYS.API_KEY]);
        }
      });
      this.elements.toggleKeyVisibility.setAttribute('aria-pressed', 'false');
    }
  }

  /**
   * Save API key
   */
  async saveApiKey() {
    const apiKey = this.elements.apiKeyInput.value.trim();

    // Don't save if it's the masked value
    if (apiKey.includes('••••')) {
      this.showStatus(this.elements.apiKeyStatus, 'Enter a new API key to save', 'info');
      return;
    }

    if (!apiKey) {
      this.showStatus(this.elements.apiKeyStatus, 'Please enter an API key', 'error');
      return;
    }

    try {
      const response = await this.sendMessage(MessageType.SET_API_KEY, { apiKey });

      if (response.success) {
        this.elements.apiKeyInput.dataset.hasKey = 'true';
        this.elements.apiKeyInput.value = this.maskApiKey(apiKey);
        this.elements.apiKeyInput.type = 'password';
        this.apiKeyVisible = false;
        this.elements.toggleKeyVisibility.setAttribute('aria-pressed', 'false');
        this.setKeySaved(true);

        // Load voices and models with new key
        this.loadModels();
        await this.loadVoices();
      } else {
        this.showStatus(this.elements.apiKeyStatus, response.error || 'Failed to save API key', 'error');
      }
    } catch (error) {
      this.showStatus(this.elements.apiKeyStatus, 'Error saving API key', 'error');
    }
  }


  /**
   * Load voices from ElevenLabs API
   */
  async loadVoices() {
    this.showStatus(this.elements.voiceStatus, 'Loading voices...', 'info');
    this.elements.voiceSelect.disabled = true;

    try {
      const response = await this.sendMessage(MessageType.GET_VOICES, {});

      if (response.success && response.voices) {
        this.populateVoiceDropdown(response.voices);
        this.elements.voiceSelect.disabled = false;
        this.showStatus(this.elements.voiceStatus, `${response.voices.length} voices loaded`, 'success');

        // Enable playback controls
        this.updatePlaybackControls();
      } else {
        this.showStatus(this.elements.voiceStatus, response.error || 'Failed to load voices', 'error');
      }
    } catch (error) {
      this.showStatus(this.elements.voiceStatus, 'Error loading voices', 'error');
    }
  }

  /**
   * Fill the model dropdown. The saved model always stays visible and
   * selected, even when the list fails to load or no longer offers it.
   */
  async loadModels() {
    // A newer call (after a key change) replaces this one's results
    const request = this.modelRequest = (this.modelRequest ?? 0) + 1;
    const select = this.elements.modelSelect;
    select.disabled = true;
    let stored;
    try {
      stored = await chrome.storage.local.get([STORAGE_KEYS.SELECTED_MODEL_ID]);
    } catch (error) {
      console.warn('Narratable: could not read the saved model', error);
      return;
    }
    if (request !== this.modelRequest) return;
    const savedId = stored[STORAGE_KEYS.SELECTED_MODEL_ID] || DEFAULTS[STORAGE_KEYS.SELECTED_MODEL_ID];
    const option = (value, label) => {
      const element = document.createElement('option');
      element.value = value;
      element.textContent = label || value;
      return element;
    };
    select.replaceChildren(option(savedId));
    select.value = savedId;

    const response = await this.sendMessage(MessageType.GET_MODELS, {}).catch(() => null);
    if (request !== this.modelRequest || !response?.success) return;
    const models = response.models.map(({ model_id, name }) => option(model_id, name));
    if (!response.models.some(({ model_id }) => model_id === savedId)) {
      models.push(option(savedId));
    }
    select.replaceChildren(...models);
    select.value = savedId;
    select.disabled = false;
  }

  /**
   * Populate voice dropdown with voices
   * @param {Array} voices - Array of voice objects
   */
  populateVoiceDropdown(voices) {
    const select = this.elements.voiceSelect;
    const savedVoiceId = select.dataset.savedVoiceId;

    // Clear existing options except placeholder
    select.innerHTML = '<option value="">Select a voice...</option>';

    // Group voices by category
    const categories = {};
    voices.forEach(voice => {
      const category = voice.category || 'Other';
      if (!categories[category]) {
        categories[category] = [];
      }
      categories[category].push(voice);
    });

    // Add voices grouped by category
    Object.keys(categories).sort().forEach(category => {
      const optgroup = document.createElement('optgroup');
      optgroup.label = category.charAt(0).toUpperCase() + category.slice(1);

      categories[category].forEach(voice => {
        const option = document.createElement('option');
        option.value = voice.voice_id;
        option.textContent = voice.name;
        option.dataset.voiceId = voice.voice_id;

        // Pre-select saved voice
        if (savedVoiceId && voice.voice_id === savedVoiceId) {
          option.selected = true;
        }

        optgroup.appendChild(option);
      });

      select.appendChild(optgroup);
    });
  }

  /**
   * Handle voice selection
   */
  async selectVoice() {
    const voiceId = this.elements.voiceSelect.value;

    if (!voiceId) return;

    try {
      const response = await this.sendMessage(MessageType.SET_VOICE, { voiceId });

      if (response.success) {
        this.showStatus(this.elements.voiceStatus, 'Voice selected', 'success');
        this.updatePlaybackControls();
      } else {
        this.showStatus(this.elements.voiceStatus, response.error || 'Failed to select voice', 'error');
      }
    } catch (error) {
      this.showStatus(this.elements.voiceStatus, 'Error selecting voice', 'error');
    }
  }

  /**
   * Toggle play/pause
   */
  async togglePlayPause() {
    if (!this.currentState) {
      await this.syncState();
    }

    const status = this.currentState?.status || PlaybackStatus.IDLE;

    if (status === PlaybackStatus.PLAYING) {
      await this.pause();
    } else {
      await this.play();
    }
  }

  /**
   * Start playback
   */
  async play() {
    try {
      const response = await this.sendMessage(MessageType.PLAY, {});

      if (!response.success) {
        this.showError(response.error || 'Failed to start playback');
      }
    } catch (error) {
      this.showError('Error starting playback');
    }
  }

  /**
   * Pause playback
   */
  async pause() {
    try {
      const response = await this.sendMessage(MessageType.PAUSE, {});

      if (!response.success) {
        this.showError(response.error || 'Failed to pause playback');
      }
    } catch (error) {
      this.showError('Error pausing playback');
    }
  }

  /**
   * Stop playback
   */
  async stop() {
    try {
      const response = await this.sendMessage(MessageType.STOP, {});

      if (!response.success) {
        this.showError(response.error || 'Failed to stop playback');
      }
    } catch (error) {
      this.showError('Error stopping playback');
    }
  }

  /**
   * Set playback speed
   */
  async setSpeed() {
    const speed = parseFloat(this.elements.speedSelect.value);

    try {
      const response = await this.sendMessage(MessageType.SET_SPEED, { speed });

      if (!response.success) {
        this.showError(response.error || 'Failed to set speed');
      }
    } catch (error) {
      this.showError('Error setting speed');
    }
  }

  /**
   * Toggle auto-continue setting
   */
  async toggleAutoContinue() {
    const autoContinue = this.elements.autoContinueCheckbox.checked;

    try {
      const response = await this.sendMessage(MessageType.SET_AUTO_CONTINUE, { autoContinue });

      if (!response.success) {
        // Revert checkbox state on failure
        this.elements.autoContinueCheckbox.checked = !autoContinue;
        this.showError(response.error || 'Failed to update auto-continue setting');
      }
    } catch (error) {
      // Revert checkbox state on error
      this.elements.autoContinueCheckbox.checked = !autoContinue;
      this.showError('Error updating auto-continue setting');
    }
  }

  /**
   * Toggle auto-start setting
   */
  async toggleAutoStart() {
    const autoStart = this.elements.autoStartCheckbox.checked;

    try {
      await chrome.storage.local.set({ [STORAGE_KEYS.AUTO_START]: autoStart });
    } catch (error) {
      // Revert checkbox state on error
      this.elements.autoStartCheckbox.checked = !autoStart;
      this.showError('Error updating auto-start setting');
    }
  }

  /**
   * Show the floating player on the current page
   * First triggers initialization (if not already initialized), then shows the player
   */
  async showPlayer() {
    try {
      // First try to initialize (will be no-op if already initialized)
      const initResponse = await this.sendMessage(MessageType.INITIALIZE, {});

      if (!initResponse.success) {
        this.showError(initResponse.error || 'Could not initialize on this page');
        return;
      }

      // Then show the player
      const response = await this.sendMessage(MessageType.SHOW_PLAYER, {});

      if (!response.success) {
        this.showError(response.error || 'Could not show player on this page');
      }
    } catch (error) {
      this.showError('Error showing player - make sure you are on a webpage');
    }
  }


  /**
   * Sync state with service worker
   */
  async syncState() {
    try {
      const response = await this.sendMessage(MessageType.GET_STATE, {});

      if (response.success && response.state) {
        this.currentState = response.state;
        this.updateUI(response.state);
      }
    } catch (error) {
      console.error('Error syncing state:', error);
    }
  }

  /**
   * Setup message listener for state changes
   * Listens for PLAYBACK_STATE_CHANGE broadcasts from service worker
   */
  setupMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === MessageType.PLAYBACK_STATE_CHANGE) {
        this.currentState = message.state;
        this.updateUI(message.state);
        console.log('Popup: State synchronized -', message.state?.status);
      }
      // Always send a response to avoid "message port closed" errors
      if (sendResponse) {
        sendResponse({ received: true });
      }
      return true;
    });
  }

  /**
   * Update UI based on playback state
   * @param {Object} state - Playback state
   */
  updateUI(state) {
    if (!state) return;

    // Update play/pause button
    const isPlaying = state.status === PlaybackStatus.PLAYING;
    const isPaused = state.status === PlaybackStatus.PAUSED;
    const isLoading = state.status === PlaybackStatus.LOADING;

    this.elements.playIcon.style.display = isPlaying ? 'none' : 'inline';
    this.elements.pauseIcon.style.display = isPlaying ? 'inline' : 'none';
    this.elements.playLabel.textContent = isPlaying ? 'Pause' : isPaused ? 'Resume' : 'Read page';

    // Update status indicator
    this.elements.statusIndicator.className = 'status-indicator ' + state.status;

    // Update status text
    const statusTexts = {
      [PlaybackStatus.IDLE]: 'Ready',
      [PlaybackStatus.LOADING]: 'Loading...',
      [PlaybackStatus.PLAYING]: state.totalParagraphs > 0
        ? `Reading · paragraph ${state.currentParagraphIndex + 1} of ${state.totalParagraphs}`
        : 'Reading',
      [PlaybackStatus.PAUSED]: 'Paused',
      [PlaybackStatus.ERROR]: 'Error'
    };
    this.elements.statusText.textContent = statusTexts[state.status] || 'Ready';

    // Update speed select
    if (state.speed) {
      this.elements.speedSelect.value = state.speed;
    }

    // Update auto-continue checkbox
    if (state.autoContinue !== undefined) {
      this.elements.autoContinueCheckbox.checked = state.autoContinue;
    }

    // Show/hide error
    if (state.status === PlaybackStatus.ERROR && state.error) {
      this.showError(state.error);
    } else {
      this.hideError();
    }

    // Update button states
    this.elements.playPauseBtn.disabled = isLoading;
    this.elements.stopBtn.disabled = state.status === PlaybackStatus.IDLE;
  }

  /**
   * Update playback controls based on configuration
   */
  updatePlaybackControls() {
    const hasApiKey = this.elements.apiKeyInput.dataset.hasKey === 'true';
    const hasVoice = this.elements.voiceSelect.value !== '';

    // Enable play button only if API key and voice are configured
    this.elements.playPauseBtn.disabled = !(hasApiKey && hasVoice);
  }

  /**
   * Send message to service worker
   * @param {string} type - Message type
   * @param {Object} payload - Message payload
   * @returns {Promise<Object>}
   */
  sendMessage(type, payload) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type, payload }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(response || { success: false, error: 'No response' });
        }
      });
    });
  }

  /**
   * Show status message
   * @param {HTMLElement} element - Status element
   * @param {string} message - Message to show
   * @param {string} type - Message type (success, error, info)
   */
  showStatus(element, message, type) {
    element.textContent = message;
    element.className = 'status-message ' + type;
    element.style.display = 'block';

    // Auto-hide success messages
    if (type === 'success') {
      setTimeout(() => {
        element.style.display = 'none';
      }, 3000);
    }
  }

  /**
   * Show error in error display
   * @param {string} message - Error message
   */
  showError(message) {
    this.elements.errorDisplay.textContent = message;
    this.elements.errorDisplay.style.display = 'block';
  }

  /**
   * Hide error display
   */
  hideError() {
    this.elements.errorDisplay.style.display = 'none';
  }
}

// Initialize popup when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  const controller = new PopupController();
  controller.init();
});

// Export for testing
export {
  PopupController,
  MessageType,
  PlaybackStatus,
  STORAGE_KEYS
};
