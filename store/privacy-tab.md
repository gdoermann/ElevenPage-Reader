# Chrome Web Store privacy practices

Answers to paste into the Privacy tab of the Chrome Web Store developer dashboard. Keep them the same as `PRIVACY.md`.

## Single purpose

Narratable reads the text of the current web page aloud with ElevenLabs text-to-speech and highlights the words as they are spoken.

## Permission justifications

**storage**
Keeps the user's ElevenLabs API key, the optional Anthropic or OpenAI API key, and the user's settings (voice, model, speed, player position). Session storage keeps the playback position so that a paused read can continue after the service worker stops.

**activeTab**
Lets the popup and the keyboard shortcuts start reading on the tab that the user is looking at, and send playback commands to that tab.

**offscreen**
Manifest V3 service workers cannot play audio. Narratable plays the speech audio in an offscreen document.

**contextMenus**
Adds "Read selection aloud" and "Read aloud from here" to the right-click menu.

**Host permission (content script on all URLs)**
The user can read any web page that they open. The content script finds the paragraphs on the page, shows the player and the paragraph play buttons, and highlights the words while they are spoken. It sends no page text anywhere until the user starts playback.

## Remote code

No, I am not using remote code. All JavaScript is in the extension package. The extension calls the ElevenLabs, Anthropic and OpenAI APIs for data only.

## Data usage

Select these data types:

- **Authentication information**: the user's ElevenLabs API key and the optional Anthropic or OpenAI API key. They are kept in local storage and sent only to the provider that they belong to.
- **Website content**: the text that the user chooses to hear is sent to ElevenLabs to make audio. If the user adds an Anthropic or OpenAI key, the text of tables and card groups is sent to that provider to make a spoken summary.

Do not select: personally identifiable information, health information, financial and payment information, personal communications, location, web history, user activity.

Certify all three statements:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

The data goes to ElevenLabs, Anthropic and OpenAI only to give the user the feature that they started, with the user's own API keys. This is an approved use case.

## Privacy policy URL

https://github.com/gdoermann/Narratable/blob/main/PRIVACY.md
