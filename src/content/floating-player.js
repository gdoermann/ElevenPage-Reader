// ElevenPage Reader - Floating Player
// A tall control column. It starts as a small tab docked to the right edge
// so it never covers the page, opens into a column, and can pop out into a
// card that is dragged anywhere.

import { MessageType, PlaybackStatus } from '../shared/constants.js';

const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0];

const LAYOUT_KEY = 'playerLayout';
const EDGE_MARGIN = 8;

const ICONS = {
  play: '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.5v11l9-5.5-9-5.5z"/></svg>',
  pause: '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M3 2h4v12H3V2zm6 0h4v12H9V2z"/></svg>',
  stop: '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="3" width="10" height="10" rx="1"/></svg>',
  previous: '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M3 2h2v12H3V2zm4 6l7 6V2l-7 6z"/></svg>',
  next: '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M11 2h2v12h-2V2zM2 2l7 6-7 6V2z"/></svg>',
  back10: '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.6 6.2A7 7 0 1 1 3 10.4"/><path d="M4.4 2.6v3.8h3.8"/><text x="10.6" y="13.2" font-size="7" font-weight="700" font-family="system-ui, sans-serif" text-anchor="middle" fill="currentColor" stroke="none">10</text></svg>',
  forward10: '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><g transform="matrix(-1 0 0 1 20 0)"><path d="M4.6 6.2A7 7 0 1 1 3 10.4"/><path d="M4.4 2.6v3.8h3.8"/></g><text x="9.4" y="13.2" font-size="7" font-weight="700" font-family="system-ui, sans-serif" text-anchor="middle" fill="currentColor" stroke="none">10</text></svg>',
  collapse: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 3l5 5-5 5"/></svg>',
  popOut: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 2h5v5M14 2L8 8M12 10v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3"/></svg>',
  popIn: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2L8 8M8 4v4h4M6 2H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3"/></svg>',
  close: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
  grip: '<svg viewBox="0 0 16 8" fill="currentColor"><circle cx="4" cy="2" r="1"/><circle cx="8" cy="2" r="1"/><circle cx="12" cy="2" r="1"/><circle cx="4" cy="6" r="1"/><circle cx="8" cy="6" r="1"/><circle cx="12" cy="6" r="1"/></svg>',
  bars: '<span class="elevenlabs-fp-bars"><i></i><i></i><i></i></span>'
};

function storage() {
  return typeof chrome !== 'undefined' ? chrome.storage?.local : undefined;
}

class FloatingPlayer {
  constructor() {
    this.container = null;
    this.tabButton = null;
    this.skipPreviousButton = null;
    this.back10Button = null;
    this.forward10Button = null;
    this.playPauseButton = null;
    this.skipNextButton = null;
    this.stopButton = null;
    this.speedSelect = null;
    this.statusText = null;
    this.popOutButton = null;
    this.ready = Promise.resolve();
    this.layout = { mode: 'docked', open: false, dockTop: null, x: 20, y: 20 };
    this.drag = null;
    this.currentState = {
      status: PlaybackStatus.IDLE,
      speed: 1.0
    };

    this.onPointerDown = this.onPointerDown.bind(this);
    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerUp = this.onPointerUp.bind(this);
    this.onPlayPauseClick = this.onPlayPauseClick.bind(this);
    this.onStopClick = this.onStopClick.bind(this);
    this.onSpeedChange = this.onSpeedChange.bind(this);
    this.onSkipPreviousClick = this.onSkipPreviousClick.bind(this);
    this.onSkipNextClick = this.onSkipNextClick.bind(this);
  }

  button(className, html, title, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.innerHTML = html;
    button.title = title;
    button.setAttribute('aria-label', title);
    button.addEventListener('click', onClick);
    return button;
  }

  createPlayerElement() {
    const container = document.createElement('div');
    container.className = 'elevenlabs-floating-player';
    container.id = 'elevenlabs-floating-player';

    this.tabButton = this.button('elevenlabs-fp-tab', ICONS.play, 'Open ElevenPage Reader', () => this.open());
    container.appendChild(this.tabButton);

    const panel = document.createElement('div');
    panel.className = 'elevenlabs-fp-panel';

    const header = document.createElement('div');
    header.className = 'elevenlabs-fp-header';
    header.title = 'Drag to move';
    header.innerHTML = ICONS.grip;
    panel.appendChild(header);

    panel.appendChild(this.button('elevenlabs-fp-collapse elevenlabs-fp-icon-btn', ICONS.collapse, 'Collapse to edge', () => this.collapse()));

    const controls = document.createElement('div');
    controls.className = 'elevenlabs-fp-controls';
    this.skipPreviousButton = this.button('elevenlabs-fp-btn elevenlabs-fp-skip-prev', this.getSkipPreviousIcon(), 'Previous paragraph', this.onSkipPreviousClick);
    this.back10Button = this.button('elevenlabs-fp-btn elevenlabs-fp-back10', ICONS.back10, 'Back 10 seconds', () => this.seek(-10));
    this.playPauseButton = this.button('elevenlabs-fp-btn elevenlabs-fp-play-pause', this.getPlayIcon(), 'Play', this.onPlayPauseClick);
    this.forward10Button = this.button('elevenlabs-fp-btn elevenlabs-fp-forward10', ICONS.forward10, 'Forward 10 seconds', () => this.seek(10));
    this.skipNextButton = this.button('elevenlabs-fp-btn elevenlabs-fp-skip-next', this.getSkipNextIcon(), 'Next paragraph', this.onSkipNextClick);
    this.stopButton = this.button('elevenlabs-fp-btn elevenlabs-fp-stop', this.getStopIcon(), 'Stop', this.onStopClick);
    controls.append(this.skipPreviousButton, this.back10Button, this.playPauseButton, this.forward10Button, this.skipNextButton, this.stopButton);
    panel.appendChild(controls);

    this.speedSelect = document.createElement('select');
    this.speedSelect.className = 'elevenlabs-fp-speed-select';
    this.speedSelect.title = 'Playback speed';
    SPEED_OPTIONS.forEach(speed => {
      const option = document.createElement('option');
      option.value = speed.toString();
      option.textContent = `${speed}x`;
      if (speed === 1.0) option.selected = true;
      this.speedSelect.appendChild(option);
    });
    this.speedSelect.addEventListener('change', this.onSpeedChange);
    panel.appendChild(this.speedSelect);

    this.statusText = document.createElement('div');
    this.statusText.className = 'elevenlabs-fp-status';
    this.statusText.textContent = 'Ready';
    panel.appendChild(this.statusText);

    const footer = document.createElement('div');
    footer.className = 'elevenlabs-fp-footer';
    this.popOutButton = this.button('elevenlabs-fp-popout elevenlabs-fp-icon-btn', ICONS.popOut, 'Pop out', () => this.togglePopOut());
    footer.appendChild(this.popOutButton);
    footer.appendChild(this.button('elevenlabs-fp-close elevenlabs-fp-icon-btn', ICONS.close, 'Hide player', () => this.hide()));
    panel.appendChild(footer);

    container.appendChild(panel);
    header.addEventListener('pointerdown', this.onPointerDown);
    return container;
  }

  getPlayIcon() {
    return ICONS.play;
  }

  getPauseIcon() {
    return ICONS.pause;
  }

  getStopIcon() {
    return ICONS.stop;
  }

  getSkipPreviousIcon() {
    return ICONS.previous;
  }

  getSkipNextIcon() {
    return ICONS.next;
  }

  show() {
    if (this.container) {
      this.container.style.display = '';
      return;
    }

    this.container = this.createPlayerElement();
    document.body.appendChild(this.container);
    this.applyLayout();
    this.ready = this.loadLayout();
    this.syncState();
  }

  hide() {
    if (this.container) {
      this.container.style.display = 'none';
    }
  }

  destroy() {
    if (this.container) {
      document.removeEventListener('pointermove', this.onPointerMove);
      document.removeEventListener('pointerup', this.onPointerUp);

      this.container.remove();
      this.container = null;
      this.tabButton = null;
      this.skipPreviousButton = null;
      this.back10Button = null;
      this.forward10Button = null;
      this.playPauseButton = null;
      this.skipNextButton = null;
      this.stopButton = null;
      this.speedSelect = null;
      this.statusText = null;
      this.popOutButton = null;
    }
  }

  isVisible() {
    return !!this.container && this.container.style.display !== 'none';
  }

  open() {
    this.layout.open = true;
    this.applyLayout();
    this.saveLayout();
  }

  collapse() {
    this.layout.open = false;
    this.applyLayout();
    this.saveLayout();
  }

  togglePopOut() {
    if (this.layout.mode === 'docked') {
      const rect = this.container.getBoundingClientRect();
      this.layout.mode = 'floating';
      this.layout.x = Math.max(EDGE_MARGIN, rect.left - EDGE_MARGIN * 3);
      this.layout.y = rect.top;
    } else {
      this.layout.mode = 'docked';
    }
    this.layout.open = true;
    this.applyLayout();
    this.saveLayout();
  }

  async loadLayout() {
    const store = storage();
    if (!store) return;
    try {
      const result = await store.get([LAYOUT_KEY]);
      if (result?.[LAYOUT_KEY]) {
        this.layout = { ...this.layout, ...result[LAYOUT_KEY] };
        this.applyLayout();
      }
    } catch (error) {
      console.warn('ElevenPage Reader: could not load player layout', error);
    }
  }

  saveLayout() {
    storage()?.set({ [LAYOUT_KEY]: { ...this.layout } });
  }

  applyLayout() {
    if (!this.container) return;
    const { mode, open } = this.layout;
    const style = this.container.style;
    this.container.dataset.mode = mode;
    this.container.dataset.open = String(mode === 'floating' || open);

    if (mode === 'floating') {
      style.left = `${this.layout.x}px`;
      style.top = `${this.layout.y}px`;
      style.right = '';
    } else {
      const top = this.layout.dockTop ?? Math.round(window.innerHeight * 0.3);
      style.left = '';
      style.right = '0px';
      style.top = `${top}px`;
    }

    if (this.popOutButton) {
      const label = mode === 'docked' ? 'Pop out' : 'Dock to edge';
      this.popOutButton.innerHTML = mode === 'docked' ? ICONS.popOut : ICONS.popIn;
      this.popOutButton.title = label;
      this.popOutButton.setAttribute('aria-label', label);
    }
  }

  // Docked, the column moves only up and down its edge; floating, it moves
  // anywhere. Both stay inside the viewport.
  onPointerDown(e) {
    const rect = this.container.getBoundingClientRect();
    this.drag = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    document.addEventListener('pointermove', this.onPointerMove);
    document.addEventListener('pointerup', this.onPointerUp);
    e.preventDefault();
  }

  onPointerMove(e) {
    if (!this.drag) return;
    const maxX = window.innerWidth - this.container.offsetWidth - EDGE_MARGIN;
    const maxY = window.innerHeight - this.container.offsetHeight - EDGE_MARGIN;
    const y = Math.max(EDGE_MARGIN, Math.min(e.clientY - this.drag.dy, maxY));

    if (this.layout.mode === 'floating') {
      this.layout.x = Math.max(EDGE_MARGIN, Math.min(e.clientX - this.drag.dx, maxX));
      this.layout.y = y;
    } else {
      this.layout.dockTop = y;
    }
    this.applyLayout();
  }

  onPointerUp() {
    this.drag = null;
    document.removeEventListener('pointermove', this.onPointerMove);
    document.removeEventListener('pointerup', this.onPointerUp);
    this.saveLayout();
  }

  async onPlayPauseClick() {
    const status = this.currentState.status;

    if (status === PlaybackStatus.PLAYING) {
      await this.sendMessage({ type: MessageType.PAUSE });
    } else if (status !== PlaybackStatus.LOADING) {
      // Resumes when paused; when idle, reads the selection or the page
      await this.sendMessage({ type: MessageType.PLAY, payload: {} });
    }
  }

  async onStopClick() {
    await this.sendMessage({ type: MessageType.STOP });
  }

  async onSpeedChange(e) {
    const speed = parseFloat(e.target.value);
    await this.sendMessage({
      type: MessageType.SET_SPEED,
      payload: { speed }
    });
  }

  async onSkipPreviousClick() {
    await this.sendMessage({ type: MessageType.SKIP_PREVIOUS });
  }

  async onSkipNextClick() {
    await this.sendMessage({ type: MessageType.SKIP_NEXT });
  }

  async seek(delta) {
    await this.sendMessage({ type: MessageType.SEEK, payload: { delta } });
  }

  async sendMessage(message) {
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.runtime) {
        chrome.runtime.sendMessage(message, (response) => {
          resolve(response || {});
        });
      } else {
        resolve({});
      }
    });
  }

  async syncState() {
    const response = await this.sendMessage({ type: MessageType.GET_STATE });
    if (response.success && response.state) {
      this.updatePlaybackState(response.state);
    }
  }

  statusLabel(state) {
    switch (state.status) {
      case PlaybackStatus.LOADING:
        return 'Loading';
      case PlaybackStatus.PLAYING:
      case PlaybackStatus.PAUSED:
        return state.totalParagraphs > 0
          ? `${state.currentParagraphIndex + 1}/${state.totalParagraphs}`
          : state.status === PlaybackStatus.PLAYING ? 'Playing' : 'Paused';
      case PlaybackStatus.ERROR:
        return 'Error';
      default:
        return 'Ready';
    }
  }

  updatePlaybackState(state) {
    this.currentState = state;
    const isPlaying = state.status === PlaybackStatus.PLAYING;
    const skipDisabled = state.status === PlaybackStatus.IDLE ||
                         state.status === PlaybackStatus.LOADING;

    if (this.container) {
      this.container.dataset.status = state.status;
    }
    if (this.skipPreviousButton) {
      this.skipPreviousButton.disabled = skipDisabled;
    }
    if (this.skipNextButton) {
      this.skipNextButton.disabled = skipDisabled;
    }
    if (this.back10Button) {
      this.back10Button.disabled = skipDisabled;
      this.forward10Button.disabled = skipDisabled;
    }
    if (this.playPauseButton) {
      this.playPauseButton.innerHTML = isPlaying ? this.getPauseIcon() : this.getPlayIcon();
      this.playPauseButton.title = isPlaying ? 'Pause' : 'Play';
      this.playPauseButton.disabled = state.status === PlaybackStatus.LOADING;
    }
    if (this.tabButton) {
      this.tabButton.innerHTML = isPlaying || state.status === PlaybackStatus.LOADING
        ? ICONS.bars
        : ICONS.play;
    }
    if (this.stopButton) {
      this.stopButton.disabled = state.status === PlaybackStatus.IDLE;
    }
    if (this.statusText) {
      this.statusText.textContent = this.statusLabel(state);
      this.statusText.title = state.status === PlaybackStatus.ERROR
        ? `Error: ${state.error || 'Unknown error'}`
        : '';
    }
  }

  updateSpeed(speed) {
    this.currentState.speed = speed;
    if (this.speedSelect) {
      this.speedSelect.value = speed.toString();
    }
  }
}

export { FloatingPlayer, MessageType, PlaybackStatus, SPEED_OPTIONS };
