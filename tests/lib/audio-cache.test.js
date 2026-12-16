import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createAudioCache, audioCacheKey } from '../../lib/audio-cache.js';

const clip = (text, size = 10) => ({
  audioBase64: 'a'.repeat(size),
  alignment: { characters: [...text], character_start_times_seconds: [], character_end_times_seconds: [] }
});

describe('audio cache', () => {
  let indexedDB;

  beforeEach(() => {
    indexedDB = new IDBFactory();
  });

  it('returns nothing for text it has not stored', async () => {
    const cache = createAudioCache({ indexedDB });

    expect(await cache.get(audioCacheKey({ text: 'Hi', voiceId: 'v', modelId: 'm' }))).toBeUndefined();
  });

  it('returns stored audio for the same text, voice and model', async () => {
    const cache = createAudioCache({ indexedDB });
    const key = audioCacheKey({ text: 'Hello there.', voiceId: 'v1', modelId: 'm1' });

    await cache.put(key, clip('Hello there.'));

    expect(await cache.get(key)).toEqual(clip('Hello there.'));
  });

  it('keeps clips apart when voice or model differ', async () => {
    const cache = createAudioCache({ indexedDB });
    await cache.put(audioCacheKey({ text: 'Same', voiceId: 'v1', modelId: 'm1' }), clip('Same'));

    expect(await cache.get(audioCacheKey({ text: 'Same', voiceId: 'v2', modelId: 'm1' }))).toBeUndefined();
    expect(await cache.get(audioCacheKey({ text: 'Same', voiceId: 'v1', modelId: 'm2' }))).toBeUndefined();
  });

  it('survives a new cache instance on the same database', async () => {
    const key = audioCacheKey({ text: 'Persist', voiceId: 'v', modelId: 'm' });
    await createAudioCache({ indexedDB }).put(key, clip('Persist'));

    expect(await createAudioCache({ indexedDB }).get(key)).toEqual(clip('Persist'));
  });

  it('evicts the least recently used clips past the size limit', async () => {
    // Each clip below is about 200 bytes with its alignment; two fit, three do not
    const cache = createAudioCache({ indexedDB, maxBytes: 450 });
    const key = (t) => audioCacheKey({ text: t, voiceId: 'v', modelId: 'm' });

    await cache.put(key('one'), clip('one', 100));
    await cache.put(key('two'), clip('two', 100));
    await cache.get(key('one'));
    await cache.put(key('three'), clip('three', 100));

    expect(await cache.get(key('one'))).toBeDefined();
    expect(await cache.get(key('two'))).toBeUndefined();
    expect(await cache.get(key('three'))).toBeDefined();
  });

  it('treats a database that will not open as empty', async () => {
    const broken = { open: () => { throw new Error('blocked'); } };
    const cache = createAudioCache({ indexedDB: broken });
    const key = audioCacheKey({ text: 'x', voiceId: 'v', modelId: 'm' });

    await expect(cache.put(key, clip('x'))).resolves.toBeUndefined();
    await expect(cache.get(key)).resolves.toBeUndefined();
  });

  it('opens again after a failed open', async () => {
    const real = new IDBFactory();
    let opens = 0;
    const flaky = {
      open: (...args) => {
        opens += 1;
        if (opens === 1) throw new Error('transient');
        return real.open(...args);
      }
    };
    const cache = createAudioCache({ indexedDB: flaky });
    const key = audioCacheKey({ text: 'Retry', voiceId: 'v', modelId: 'm' });

    expect(await cache.get(key)).toBeUndefined();
    await cache.put(key, clip('Retry'));

    expect(await cache.get(key)).toEqual(clip('Retry'));
  });

  it('does not store a clip larger than the whole cache', async () => {
    const cache = createAudioCache({ indexedDB, maxBytes: 450 });
    const key = (t) => audioCacheKey({ text: t, voiceId: 'v', modelId: 'm' });
    await cache.put(key('small'), clip('small', 100));

    await cache.put(key('huge'), clip('huge', 600));

    expect(await cache.get(key('huge'))).toBeUndefined();
    expect(await cache.get(key('small'))).toBeDefined();
  });
});
