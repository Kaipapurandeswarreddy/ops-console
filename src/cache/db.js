const DB_NAME = 'ambigo_ops_cache';
const DB_VERSION = 1;
const STORE_CATALOGS = 'catalogs';
const STORE_PAGES = 'pages';
const MAX_CACHED_PAGES = 200;

let dbPromise = null;

function openCacheDB() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CATALOGS)) {
          db.createObjectStore(STORE_CATALOGS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_PAGES)) {
          const pages = db.createObjectStore(STORE_PAGES, { keyPath: 'cacheKey' });
          pages.createIndex('cachedAt', 'cachedAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });
  return dbPromise;
}

function idbGet(storeName, key) {
  return openCacheDB().then((db) => {
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  });
}

function idbPut(storeName, value) {
  return openCacheDB().then((db) => {
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(value);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  });
}

function idbDelete(storeName, key) {
  return openCacheDB().then((db) => {
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  });
}

async function pruneOldPages(db) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PAGES, 'readwrite');
      const store = tx.objectStore(STORE_PAGES);
      const countReq = store.count();
      countReq.onsuccess = () => {
        const total = countReq.result || 0;
        if (total <= MAX_CACHED_PAGES) return;
        let toDelete = total - MAX_CACHED_PAGES;
        const idx = store.index('cachedAt');
        const cursorReq = idx.openCursor();
        cursorReq.onsuccess = (ev) => {
          const cursor = ev.target.result;
          if (!cursor || toDelete <= 0) return;
          cursor.delete();
          toDelete -= 1;
          cursor.continue();
        };
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getCatalog(key, maxAgeMs = 15 * 60 * 1000) {
  const entry = await idbGet(STORE_CATALOGS, key);
  if (!entry) return null;
  const age = Date.now() - (entry.cachedAt || 0);
  return {
    data: entry.data,
    version: entry.version ?? '',
    fresh: age >= 0 && age <= maxAgeMs,
  };
}

export async function setCatalog(key, data, version = '') {
  return idbPut(STORE_CATALOGS, {
    key,
    data,
    version: String(version ?? ''),
    cachedAt: Date.now(),
  });
}

export async function invalidateCatalog(key) {
  return idbDelete(STORE_CATALOGS, key);
}

export async function getCachedPage(cacheKey, maxAgeMs = 5 * 60 * 1000) {
  const entry = await idbGet(STORE_PAGES, cacheKey);
  if (!entry) return null;
  const age = Date.now() - (entry.cachedAt || 0);
  if (age < 0 || age > maxAgeMs) return null;
  return {
    data: entry.data,
    total: entry.total ?? 0,
    cachedAt: entry.cachedAt,
  };
}

export async function setCachedPage(cacheKey, data, total = 0) {
  const ok = await idbPut(STORE_PAGES, {
    cacheKey,
    data,
    total,
    cachedAt: Date.now(),
  });
  if (ok) {
    const db = await openCacheDB();
    if (db) await pruneOldPages(db);
  }
  return ok;
}

export async function invalidateCachedPrefix(prefix) {
  if (!prefix) return;
  const db = await openCacheDB();
  if (!db) return;
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PAGES, 'readwrite');
      const store = tx.objectStore(STORE_PAGES);
      const req = store.openCursor();
      req.onsuccess = (ev) => {
        const cursor = ev.target.result;
        if (!cursor) return;
        if (typeof cursor.key === 'string' && cursor.key.startsWith(prefix)) {
          cursor.delete();
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearOpsCache() {
  if (typeof indexedDB === 'undefined') return;
  try {
    if (dbPromise) {
      const db = await dbPromise.catch(() => null);
      db?.close();
      dbPromise = null;
    }
    await new Promise((resolve) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  } catch {
    dbPromise = null;
  }
}
