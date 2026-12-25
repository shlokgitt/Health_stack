const MAX_ENTRIES = 200;
const store = new Map();

export function createMemoryCache({ maxEntries = MAX_ENTRIES, now = () => Date.now() } = {}) {
  const entries = new Map();

  return {
    get(key) {
      const item = entries.get(key);
      if (!item) return null;
      if (now() >= item.expiresAt) {
        entries.delete(key);
        return null;
      }
      // Refresh insertion order (LRU)
      entries.delete(key);
      entries.set(key, item);
      return item.value;
    },
    set(key, value, ttlMs = 30_000) {
      if (entries.has(key)) entries.delete(key);
      if (entries.size >= maxEntries) {
        const oldestKey = entries.keys().next().value;
        entries.delete(oldestKey);
      }
      entries.set(key, {
        value,
        expiresAt: now() + ttlMs,
      });
    },
    delete(key) {
      entries.delete(key);
    },
    clear() {
      entries.clear();
    },
  };
}

export const sharedCache = createMemoryCache();

export function resetSharedCache() {
  store.clear();
  sharedCache.clear();
}
