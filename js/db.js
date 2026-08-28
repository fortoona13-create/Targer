// ============================================================
// db.js — обёртка над IndexedDB
// ------------------------------------------------------------
// Хранит по одной записи на день:
// {
//   date: "2026-08-28",
//   categories: {
//     sport:       { status, note, photo, updatedAt },
//     work:        { status, note, photo, updatedAt },
//     development: { status, note, photo, updatedAt }
//   },
//   abstinence: { status, note, updatedAt }
// }
// status для категорий: 'done' | 'replaced' | 'failed' | null
// status для abstinence: 'success' | 'failure' | null
// photo — Base64 dataURL уже ЗАШИФРОВАННОГО изображения (или null)
// Оригинальные пиксели никогда не сохраняются.
// ============================================================

const DB = (() => {
  const DB_NAME = 'targetTrackerDB';
  const DB_VERSION = 1;
  const STORE_DAYS = 'days';
  const STORE_META = 'meta';

  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_DAYS)) {
          db.createObjectStore(STORE_DAYS, { keyPath: 'date' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };
      req.onsuccess = (e) => resolve(e.target.result);
      req.onerror = (e) => reject(e.target.error);
    });
    return dbPromise;
  }

  function tx(storeName, mode) {
    return open().then(db => db.transaction(storeName, mode).objectStore(storeName));
  }

  function emptyDay(date) {
    return {
      date,
      categories: {
        sport: { status: null, note: '', photo: null, updatedAt: null },
        work: { status: null, note: '', photo: null, updatedAt: null },
        development: { status: null, note: '', photo: null, updatedAt: null },
      },
      abstinence: { status: null, note: '', updatedAt: null },
    };
  }

  async function getDay(date) {
    const store = await tx(STORE_DAYS, 'readonly');
    return new Promise((resolve, reject) => {
      const req = store.get(date);
      req.onsuccess = () => resolve(req.result || emptyDay(date));
      req.onerror = () => reject(req.error);
    });
  }

  async function saveDay(dayRecord) {
    const store = await tx(STORE_DAYS, 'readwrite');
    return new Promise((resolve, reject) => {
      const req = store.put(dayRecord);
      req.onsuccess = () => resolve(dayRecord);
      req.onerror = () => reject(req.error);
    });
  }

  async function listDays() {
    const store = await tx(STORE_DAYS, 'readonly');
    return new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => {
        const all = req.result || [];
        all.sort((a, b) => (a.date < b.date ? 1 : -1)); // newest first
        resolve(all);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function setMeta(key, value) {
    const store = await tx(STORE_META, 'readwrite');
    return new Promise((resolve, reject) => {
      const req = store.put({ key, value });
      req.onsuccess = () => resolve(value);
      req.onerror = () => reject(req.error);
    });
  }

  async function getMeta(key) {
    const store = await tx(STORE_META, 'readonly');
    return new Promise((resolve, reject) => {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : null);
      req.onerror = () => reject(req.error);
    });
  }

  return { getDay, saveDay, listDays, setMeta, getMeta, emptyDay };
})();
