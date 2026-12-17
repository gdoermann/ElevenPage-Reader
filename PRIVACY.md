# Narratable privacy policy

Last updated: December 16, 2026

Narratable is a browser extension that reads web pages aloud. This policy tells you which data the extension uses, where that data goes, and where it is kept.

## Summary

Narratable has no server. The developer does not collect, receive, sell or share your data. The extension sends page text only to the speech and AI services that you set up with your own API keys. All other data stays in your browser.

## Data that the extension uses

**Website content.** When you start to read a page or a selection, Narratable reads the text of that page. It does this only on the tab where you start playback.

**API keys.** You type your ElevenLabs API key into the extension. If you turn on AI summaries, you also type an Anthropic or OpenAI API key.

**Settings.** The extension keeps your voice, speech model, playback speed, AI provider, AI model and similar choices.

The extension does not collect your name, email address, location, browsing history, health data, financial data or any analytics.

## Where data goes

Narratable sends data only to these services, and only with your API key:

- **ElevenLabs** (`api.elevenlabs.io`). The extension sends the text to read, your selected voice and your selected model. ElevenLabs sends back the audio. The extension also gets the list of your voices and models.
- **Anthropic** (`api.anthropic.com`) or **OpenAI** (`api.openai.com`), only if you turn on AI summaries. The extension sends the text of a table or a group of cards, with up to 400 characters of the text before it for context. It never sends ordinary paragraphs. The service sends back a short spoken summary. The extension also gets the list of models that your key can use.

These services process the data under their own privacy policies:

- ElevenLabs: https://elevenlabs.io/privacy-policy
- Anthropic: https://www.anthropic.com/legal/privacy
- OpenAI: https://openai.com/policies/privacy-policy

Narratable sends no data to any other place.

## Where data is kept

All data that Narratable keeps stays in your browser profile:

- API keys and settings are in the extension's local storage.
- Audio that ElevenLabs made is in a local cache, so that a replay does not cost you credits again. The cache holds up to 50 MB. When it is full, the audio that was used least recently is removed first.
- AI summaries are in a local cache of up to 200 summaries.
- The current playback position is in session storage. The browser removes it when the browser closes.

For incognito tabs, Narratable does not put audio or summaries in the local caches. It keeps them in memory only.

## How to remove your data

- To replace a key, type a new key in the extension popup.
- To remove all data, remove the extension from your browser. The browser then deletes the extension's storage and caches.

## Changes to this policy

If this policy changes, the new version will be in this file, with a new date at the top. The history of the file is in the project repository on GitHub.

## Contact

To ask a question about this policy, use the developer contact email on the Narratable page in the Chrome Web Store. The source code is at https://github.com/gdoermann/Narratable.
