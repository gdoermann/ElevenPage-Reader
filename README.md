# **Narratable**

**Narratable** is a Chrome extension that reads any web page aloud with the AI voices from [ElevenLabs](https://elevenlabs.io/). It highlights each sentence and word as it is spoken. Tables and groups of metric cards, which most readers skip or read cell by cell, become short spoken summaries when you add an Anthropic or OpenAI key.

## **🎬 Demo**

https://github.com/user-attachments/assets/21711533-428c-4e67-a329-753ea5aace73

## **✨ Features**

* **ElevenLabs voices:** Uses your own ElevenLabs API key. Pick any voice from your library and any text-to-speech model your account offers.
* **Highlighting:** The sentence being read and the exact word being spoken are highlighted on the page.
* **Tables and cards:** Data tables and groups of metric cards are read, not skipped.
  * Without an AI key, a table is read row by row with its column headers, for example "Option: A; Cost: High."
  * With an Anthropic or OpenAI key, each table or card group is read as a short spoken summary that keeps the numbers exact. The whole section is highlighted while its summary plays.
* **Skips what you do not want to hear:** Code blocks, citation markers such as [1], bare URLs, and page navigation, headers and footers.
* **Player:** A small tab docked to the right edge of the page. Open it for play, pause, back and forward 10 seconds, previous and next paragraph, stop and speed (0.5x to 3.0x). Drag it up or down, or pop it out as a floating card.
* **Start anywhere:** Hover a paragraph and click its play button, select text and use the button that appears, or right-click for **Read selection aloud** and **Read aloud from here**.
* **Keyboard shortcuts:** Play or pause, stop, and back or forward 10 seconds. Previous and next paragraph can be bound in the browser's shortcut settings.
* **Audio cache:** Audio you have already heard is kept in the browser (up to 50 MB), so replaying or skipping back does not use your ElevenLabs credits again.
* **Auto-continue:** Moves on to the next paragraph when one finishes.

## **🛠️ Prerequisites**

1. **Google Chrome** or another Chromium browser, such as Brave, Edge or Dia.
2. An **ElevenLabs account** with an API key. Get one from **[ElevenLabs API Keys](https://elevenlabs.io/app/developers/api-keys)**. The key needs:
   * **Text to Speech: Access**, to make the audio.
   * **Voices: Read**, to list your voices.
3. **Optional:** an **[Anthropic](https://platform.claude.com/settings/keys)** or **[OpenAI](https://platform.openai.com/api-keys)** API key, for spoken summaries of tables and cards.

## **🚀 Installation**

### **Option 1: Download from Releases**

1. Go to the [Releases page](https://github.com/gdoermann/Narratable/releases).
2. Download the latest `narratable-extension.zip` file.
3. Extract the ZIP file to a folder on your computer.
4. Open `chrome://extensions`.
5. Turn on **Developer mode** in the top right corner.
6. Click **Load unpacked** and select the extracted folder.

### **Option 2: Build from Source**

1. Clone this repository.
2. Install dependencies and build:
   ```bash
   npm install
   npm run build
   ```
3. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select the root folder of this project.

## **⚙️ Configuration**

Click the **Narratable** icon in your toolbar to open the popup.

1. Paste your **ElevenLabs API key** and click **Save**. The key collapses to a **Saved** row; click **Change** to replace it.
2. Pick a **Voice** and a **Model**. The default model is Eleven Flash v2.5.
3. For summaries, choose a provider under **Summaries of tables and cards**, paste that provider's key and click **Save**. The **Model** list then loads from the provider. If the provider refuses the key, or a summary fails, the reason shows in the popup and the section is read as written.
4. **Show player on page load** and **Continue to next paragraph** are on by default.

## **📖 Usage**

* **Read the page:** Click **Read page** in the popup, press **Alt+Shift+P**, or open the player tab on the right edge and press play. Reading starts at your selection, at the paragraph where you last stopped, or at the top.
* **Jump to a paragraph:** Hover any block of text and click the play button that appears beside it.
* **Read a selection:** Select text, then click the button that appears, or right-click and choose **Read selection aloud**.

| Shortcut | Action |
| --- | --- |
| Alt+Shift+P | Play or pause |
| Alt+Shift+O | Stop |
| Alt+Shift+, | Back 10 seconds |
| Alt+Shift+. | Forward 10 seconds |

Change shortcuts, or bind previous and next paragraph, at `chrome://extensions/shortcuts`.

## **🔒 What is sent where**

* **ElevenLabs** receives the text of each paragraph to turn it into audio.
* **Anthropic or OpenAI**, only when you save a key for one of them, receives each table or card group with up to 400 characters of the text before it. Ordinary paragraphs are never sent. A key is only ever sent to the provider it was saved for.
* Keys, settings, cached audio and cached summaries stay in your browser. Incognito tabs are not cached to disk.

The full policy is in [PRIVACY.md](PRIVACY.md).

## **🏗️ Technical Architecture**

The extension uses **Manifest V3**.

* `src/content/`: Finds readable text, tables and card groups on the page, highlights words, and runs the floating player.
* `src/background/service-worker.js`: Calls ElevenLabs, keeps the playback state, preloads the next paragraph, and handles shortcuts and the context menu.
* `src/background/section-transcripts.js`: Asks Anthropic or OpenAI for the spoken summary of a table or card group, and caches it.
* `src/background/offscreen.js`: Plays the audio. Service workers cannot use the Audio API directly.
* `lib/audio-cache.js`: Keeps audio in IndexedDB, keyed by text, voice and model.
* `src/popup/`: Keys, voice, model, AI provider and playback settings.

### **Build**

esbuild bundles the content script, service worker and popup:

```bash
npm run build        # One-time build
npm run build:watch  # Rebuild on changes
npm test             # Run the tests
```

* `src/content/content-entry.js` -> `dist/content-entry.js`
* `src/background/service-worker.js` -> `dist/service-worker.js`
* `src/popup/popup.js` -> `dist/popup.js`

### **Highlighting**

The extension asks ElevenLabs for audio with timestamps. The timestamps map each character to a time, and the content script highlights the matching word and sentence as the audio plays. A summarized section has no word timing on the page, so the whole section is highlighted instead.

## **📦 Project Structure**

```
.
├── manifest.json       # Extension configuration
├── esbuild.config.js   # Build configuration
├── icons/              # App icons
├── src/
│   ├── background/     # Service worker, AI summaries, offscreen audio
│   ├── content/        # Page parsing, highlighting, floating player
│   ├── popup/          # Extension popup
│   ├── shared/         # Message types and storage keys
│   └── styles/         # CSS for highlights and the player
├── lib/                # ElevenLabs API, storage and audio cache
├── dist/               # Bundled output (generated by the build)
└── tests/              # Vitest tests
```

## **🔄 CI/CD**

[![Build Extension](https://github.com/gdoermann/Narratable/actions/workflows/build.yml/badge.svg)](https://github.com/gdoermann/Narratable/actions/workflows/build.yml)

On every push and pull request to `main`, GitHub Actions installs dependencies, builds the extension with esbuild, runs the tests with Vitest, and uploads the built extension.

## **🌱 Origin**

Narratable started as a fork of [ElevenPage Reader](https://github.com/aedrax/ElevenPage-Reader) by Paul Sorensen, used under the MIT License. It has since added table and card reading, AI summaries, an audio cache, keyboard shortcuts, a context menu, a model picker and skip rules.

## **🤝 Contributing**

Contributions are welcome. Fork the project, create a feature branch, commit your changes and open a pull request.

## **📄 License**

MIT. See [LICENSE](LICENSE).
