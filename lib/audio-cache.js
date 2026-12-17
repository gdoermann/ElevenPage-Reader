// Narratable - Audio Cache
// Keeps generated clips in IndexedDB so replaying or skipping back to a
// paragraph does not request (and bill) the same speech again.

// Named before the project became Narratable; renaming it would drop cached audio
const DB_NAME = 'elevenpage-audio';
const CLIPS = 'clips';
// Size and last use live apart from the audio so eviction never loads clips
const META = 'meta';
const DEFAULT_MAX_BYTES = 50 * 1024 * 1024;

/**
 * @param {{text: string, voiceId: string, modelId: string}} parts
 * @returns {string}
 */
export function audioCacheKey({ text, voiceId, modelId }) {
  return JSON.stringify([modelId, voiceId, text]);
}

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function openDatabase(indexedDB) {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore(CLIPS, { keyPath: 'key' });
    req.result.createObjectStore(META, { keyPath: 'key' }).createIndex('lastUsed', 'lastUsed');
  };
  return request(req);
}

/**
 * A cache failure never stops playback: errors are logged and treated as a miss.
 * @param {{indexedDB?: IDBFactory, maxBytes?: number}} [options]
 */
export function createAudioCache({ indexedDB = globalThis.indexedDB, maxBytes = DEFAULT_MAX_BYTES } = {}) {
  let dbPromise = null;
  let clock = 0;

  const db = () => {
    dbPromise ||= Promise.resolve().then(() => openDatabase(indexedDB));
    // A failed open is retried on the next use instead of disabling the cache
    dbPromise.catch(() => { dbPromise = undefined; });
    return dbPromise;
  };
  // Strictly increasing, so two uses within one millisecond still order correctly
  const now = () => (clock = Math.max(Date.now(), clock + 1));

  async function get(key) {
    try {
      const tx = (await db()).transaction([CLIPS, META], 'readwrite');
      const entry = await request(tx.objectStore(CLIPS).get(key));
      if (entry) tx.objectStore(META).put({ key, bytes: entry.bytes, lastUsed: now() });
      await done(tx);
      return entry ? { audioBase64: entry.audioBase64, alignment: entry.alignment } : undefined;
    } catch (error) {
      console.warn('Narratable: audio cache read failed', error);
      return undefined;
    }
  }

  async function put(key, { audioBase64, alignment }) {
    try {
      const bytes = audioBase64.length + JSON.stringify(alignment).length;
      if (bytes > maxBytes) return;
      const tx = (await db()).transaction([CLIPS, META], 'readwrite');
      const clips = tx.objectStore(CLIPS);
      const meta = tx.objectStore(META);
      clips.put({ key, audioBase64, alignment, bytes });
      meta.put({ key, bytes, lastUsed: now() });

      const entries = await request(meta.index('lastUsed').getAll());
      let total = entries.reduce((sum, e) => sum + e.bytes, 0);
      for (const entry of entries) {
        if (total <= maxBytes) break;
        if (entry.key === key) continue;
        clips.delete(entry.key);
        meta.delete(entry.key);
        total -= entry.bytes;
      }
      await done(tx);
    } catch (error) {
      console.warn('Narratable: audio cache write failed', error);
    }
  }

  return { get, put };
}
