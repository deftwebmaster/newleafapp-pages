import { parseDate, shiftDate, today } from './dates.js';

const SCHEMA = 4;
const PROFILE_STORES = ['profile', 'preferences', 'favorites'];
const DATA_STORES = ['journal', 'journalDrafts', 'inventory', 'inventoryDrafts'];
const STORE_NAMES = [...PROFILE_STORES, ...DATA_STORES];
const CONTACT_KEYS = { sponsor: 'sponsor', backupContact: 'backup-contact' };
const OPEN_TIMEOUT = 10_000;
const CHANNEL = 'newleaf-storage';
export const backupSections = Object.freeze({
  profile: 'Sobriety date, contacts, preferences and favorites',
  journal: 'Saved journal entries',
  journalDrafts: 'Journal drafts',
  inventory: 'Step Four inventory',
  inventoryDrafts: 'Step Four drafts',
});
const JOURNAL_STORES = ['journal', 'journalDrafts'];
const INVENTORY_STORES = ['inventory', 'inventoryDrafts'];
export const newInventoryDraftId = worksheet => `new-${worksheet}`;
export const shareMinutes = Object.freeze([1, 2, 3, 4, 5]);
export const maxHostPresets = 20;
export const limits = Object.freeze({ name: 60, phone: 24, gratitude: 280, reflection: 4000, entries: 40000,
  inventoryAnswer: 4000 });
export const defaults = Object.freeze({
  theme: 'system', language: 'original', size: 'standard', motion: 'system', shortcut: 'none', onboarding: false,
  hideJournalPreviews: false, hostPresets: Object.freeze([]), stepBookmark: null,
});
export const choices = Object.freeze({
  theme: ['system', 'light', 'dark'],
  language: ['original', 'modern'],
  size: ['standard', 'large', 'largest'],
  motion: ['system', 'reduced'],
  shortcut: ['none', 'journal', 'host', 'morning', 'step-work'],
});

const empty = () => ({ date: null, preferences: { ...defaults }, favorites: [], sponsor: null, backupContact: null, journal: [],
  journalDrafts: [], inventory: [], inventoryDrafts: [], lastBackup: null, backupSnooze: null, lock: null });
// Saved and restored records may be dated up to two days ahead. Time zones differ by up to 26 hours,
// so a backup made after midnight in one place can be restored where it is still the previous day.
export const latestRecordDate = () => shiftDate(today(), 2);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validDate = date => date === null || (Boolean(parseDate(date)) && date <= latestRecordDate());
const validUserDate = date => date === null || (Boolean(parseDate(date)) && date <= today());
const validTimestamp = value => Number.isFinite(value) && Math.abs(value) <= 8.64e15;
const base64 = value => typeof value === 'string' && value.length <= 128 && /^[A-Za-z0-9+/]+=*$/.test(value);
const validLock = value => isRecord(value) && base64(value.salt) && base64(value.hash) &&
  Number.isInteger(value.iterations) && value.iterations >= 100_000 && value.iterations <= 5_000_000;
const slug = value => typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value);
const validHostPreset = value => isRecord(value) && typeof value.name === 'string' && value.name === value.name.trim() &&
  value.name.length > 0 && value.name.length <= 40 && shareMinutes.includes(value.length) &&
  typeof value.sound === 'boolean' && slug(value.category) && slug(value.style);
export const validStepBookmark = value => typeof value === 'string' &&
  /^toolkit\/(?:steps\/step-(?:[1-9]|1[0-2])|steps\/step-4\/inventory\/[a-z0-9-]+|(?:worksheets|printables)\/[a-z0-9-]+)$/.test(value);
function validSetting(key, value) {
  if (key === 'onboarding' || key === 'hideJournalPreviews') return typeof value === 'boolean';
  if (key === 'stepBookmark') return value === null || validStepBookmark(value);
  if (key === 'hostPresets') return Array.isArray(value) && value.length <= maxHostPresets && value.every(validHostPreset) &&
    new Set(value.map(preset => preset.name.toLowerCase())).size === value.length;
  return choices[key]?.includes(value);
}
const validPhone = value => typeof value === 'string' && value.length <= limits.phone && /^\+?[\d\s().-]{3,}$/.test(value) && /\d{3}/.test(value.replace(/\D/g, ''));
const validContact = value => value === null || (isRecord(value) && typeof value.name === 'string' &&
  value.name.length <= limits.name && validPhone(value.phone));
const validEntry = value => isRecord(value) && Boolean(parseDate(value.id)) && value.id <= latestRecordDate() &&
  Array.isArray(value.gratitude) && value.gratitude.length <= 3 &&
  value.gratitude.every(item => typeof item === 'string' && item.length <= limits.gratitude) &&
  typeof value.reflection === 'string' && value.reflection.length <= limits.reflection;
const entryRecord = ({ id, gratitude, reflection }) => ({ id, gratitude: [...gratitude], reflection });
const byNewest = (a, b) => b.id.localeCompare(a.id);
const inventoryId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const validInventoryData = value => isRecord(value) && slug(value.worksheet) &&
  Boolean(parseDate(value.date)) && Number.isFinite(value.updated) && Array.isArray(value.answers) &&
  value.answers.length <= 20 && value.answers.every(answer => typeof answer === 'string' && answer.length <= limits.inventoryAnswer);
const validInventoryEntry = value => validInventoryData(value) && inventoryId(value.id);
const validInventoryDraft = value => validInventoryData(value) &&
  (inventoryId(value.id) || value.id === newInventoryDraftId(value.worksheet)) &&
  Number.isInteger(value.prompt) && value.prompt >= 0 && value.prompt < value.answers.length;
const inventoryRecord = ({ id, worksheet, date, updated, answers }) => ({ id, worksheet, date, updated, answers: [...answers] });
const inventoryDraftRecord = value => ({ ...inventoryRecord(value), prompt: value.prompt });
const inventoryNewest = (a, b) => b.updated - a.updated || a.id.localeCompare(b.id);
const validFavorite = value => typeof value === 'string' && /^(?:(?:prayers|practice)\/[a-z0-9-]+|toolkit\/[a-z0-9-]+\/[a-z0-9-]+|meeting-spark\/topic\/[a-z0-9-]+)$/.test(value);

function validateProfile(value, legacy = false) {
  if (!isRecord(value) || !validDate(value.date)) throw new Error('The backup sobriety date is invalid or is in the future.');
  if (!isRecord(value.preferences) || Object.entries(value.preferences).some(([key, setting]) =>
    !Object.hasOwn(defaults, key) || !validSetting(key, setting))) {
    throw new Error('The backup contains invalid preferences.');
  }
  if (!Array.isArray(value.favorites) || value.favorites.length > 1000 || !value.favorites.every(validFavorite)) {
    throw new Error('The backup contains invalid favorites.');
  }
  const profile = { date: value.date, preferences: { ...defaults, ...value.preferences },
    favorites: [...new Set(value.favorites)] };
  for (const key of legacy ? ['sponsor'] : Object.keys(CONTACT_KEYS)) {
    const contact = legacy ? value[key] ?? null : value[key];
    if (!validContact(contact)) throw new Error('The backup contains an invalid contact.');
    profile[key] = contact && { name: contact.name, phone: contact.phone };
  }
  return profile;
}

function validateRecords(key, records) {
  const inventory = INVENTORY_STORES.includes(key);
  const validate = key === 'inventoryDrafts' ? validInventoryDraft : inventory ? validInventoryEntry : validEntry;
  const normalize = key === 'inventoryDrafts' ? inventoryDraftRecord : inventory ? inventoryRecord : entryRecord;
  if (!Array.isArray(records) || records.length > limits.entries ||
    !records.every(validate) ||
    new Set(records.map(entry => entry.id)).size !== records.length) {
    throw new Error(`The backup contains invalid data for ${backupSections[key].toLowerCase()}.`);
  }
  return records.map(normalize).sort(inventory ? inventoryNewest : byNewest);
}

export function parseLegacyBackup(value) {
  if (!isRecord(value) || value.format !== 'daymark-backup' || ![1, 2].includes(value.version)) {
    throw new Error('Choose a backup exported from this app in the supported format.');
  }
  return { ...validateProfile(value, true), journal: validateRecords('journal', value.journal ?? []) };
}

export function makeBackupSections(state, keys) {
  const { date, preferences, favorites, sponsor, backupContact } = state;
  return Object.fromEntries(keys.map(key => [key, key === 'profile'
    ? { date, preferences, favorites, sponsor, backupContact } : state[key]]));
}

export function parseBackupSections(value) {
  if (!isRecord(value) || !Object.keys(value).length ||
    Object.keys(value).some(key => !Object.hasOwn(backupSections, key))) {
    throw new Error('The backup contains unsupported data.');
  }
  const snapshot = Object.hasOwn(value, 'profile') ? validateProfile(value.profile) : {};
  for (const key of DATA_STORES) {
    if (Object.hasOwn(value, key)) snapshot[key] = validateRecords(key, value[key]);
  }
  return snapshot;
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function completed(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error || new Error('Storage transaction interrupted.'));
  });
}

function connect() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('daymark-local', SCHEMA);
    let abandoned = false;
    const fail = (reason, message) => {
      abandoned = true;
      reject(Object.assign(new Error(message), { reason }));
    };
    const timeout = setTimeout(() => fail('timeout', 'Storage did not open in time.'), OPEN_TIMEOUT);
    request.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion < 1) {
        for (const store of ['profile', 'preferences', 'favorites', 'metadata']) request.result.createObjectStore(store, { keyPath: 'id' });
      }
      if (oldVersion < 2) request.result.createObjectStore('journal', { keyPath: 'id' });
      if (oldVersion < 3) {
        request.result.createObjectStore('journalDrafts', { keyPath: 'id' });
        request.result.createObjectStore('inventory', { keyPath: 'id' });
      }
      if (oldVersion < 4) request.result.createObjectStore('inventoryDrafts', { keyPath: 'id' });
      request.transaction.objectStore('metadata').put({ id: 'schema', value: SCHEMA });
    };
    request.onsuccess = () => {
      clearTimeout(timeout);
      if (abandoned) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => {
      clearTimeout(timeout);
      if (!abandoned) fail('error', request.error?.message || 'Storage could not be opened.');
    };
    request.onblocked = () => {
      clearTimeout(timeout);
      fail('blocked', 'Another Newleaf tab is blocking storage.');
    };
  });
}

async function load(database) {
  const transaction = database.transaction(STORE_NAMES, 'readonly');
  const [profile, preferences, favorites, journal, journalDrafts, inventory, inventoryDrafts] = await Promise.all(STORE_NAMES.map(name =>
    requestResult(transaction.objectStore(name).getAll())));
  const record = id => profile.find(item => item.id === id)?.value;
  const contacts = Object.entries(CONTACT_KEYS).map(([key, id]) => {
    const value = record(id);
    return [key, validContact(value) ? value : null];
  });
  return {
    date: record('sobriety') ?? null,
    ...Object.fromEntries(contacts),
    journal: journal.filter(validEntry).map(entryRecord).sort(byNewest),
    journalDrafts: journalDrafts.filter(validEntry).map(entryRecord).sort(byNewest),
    inventory: inventory.filter(validInventoryEntry).map(inventoryRecord).sort(inventoryNewest),
    inventoryDrafts: inventoryDrafts.filter(validInventoryDraft).map(inventoryDraftRecord).sort(inventoryNewest),
    lastBackup: validTimestamp(record('last-backup')) ? record('last-backup') : null,
    backupSnooze: validTimestamp(record('backup-reminder')) ? record('backup-reminder') : null,
    lock: validLock(record('app-lock')) ? { ...record('app-lock') } : null,
    preferences: { ...defaults, ...Object.fromEntries(preferences.filter(item =>
      Object.hasOwn(defaults, item.id) && validSetting(item.id, item.value)).map(item => [item.id, item.value])) },
    favorites: favorites.map(item => item.id).filter(validFavorite),
  };
}

async function connectWithRetry() {
  try { return await connect(); }
  catch (error) {
    // A blocked upgrade needs the other tab closed. Retry other one-off failures once.
    if (error.reason === 'blocked' || error.reason === 'timeout') throw error;
    await new Promise(resolve => setTimeout(resolve, 400));
    return connect();
  }
}

export async function storagePersistence(request = false) {
  const manager = globalThis.navigator?.storage;
  if (!manager?.persisted) return 'unsupported';
  try {
    if (await manager.persisted()) return 'persisted';
    if (request && manager.persist && await manager.persist()) return 'persisted';
  } catch {
    // Some browsers reject the request outside a secure context.
  }
  return 'best-effort';
}

export async function openStorage({ onClose } = {}) {
  let database;
  let state = empty();
  let failure = null;
  let closed = false;
  let externalChange = null;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : null;
  // Without a channel, other tabs' changes can only be found by rereading on focus.
  let stale = !channel;
  try {
    database = await connectWithRetry();
    const close = () => {
      if (closed) return;
      closed = true;
      database.close();
      onClose?.();
    };
    // A newer version of the app in another tab needs this connection closed to upgrade.
    database.onversionchange = close;
    // The browser closed the connection, for example when site data was cleared.
    database.onclose = close;
    state = await load(database);
  } catch (error) {
    failure = error?.reason === 'blocked' ? 'blocked' : 'unavailable';
    database?.close();
    database = null;
  }
  channel?.addEventListener('message', () => {
    stale = true;
    externalChange?.();
  });

  async function write(stores, change, updateLocal, reload = false) {
    if (!database) {
      updateLocal();
      return;
    }
    if (closed) throw new Error(`Newleaf was updated or closed in another tab. Reload this page to keep saving.`);
    const transaction = database.transaction(stores, 'readwrite');
    const done = completed(transaction);
    try {
      change(name => transaction.objectStore(name));
    } catch (error) {
      transaction.abort();
      await done.catch(() => {});
      throw error;
    }
    await done;
    channel?.postMessage({ stores });
    // Most changes update the visible state directly. A full restore rereads everything it replaced.
    if (!reload) { updateLocal(); return; }
    try { state = await load(database); }
    catch {
      // The transaction committed. Keep the visible state in sync with it.
      updateLocal();
    }
  }

  return {
    get state() { return state; },
    get stale() { return stale; },
    get closed() { return closed; },
    persistent: Boolean(database),
    failure,
    onExternalChange(callback) { externalChange = callback; },
    update({ date, preferences = {}, sponsor, backupContact }) {
      if (date !== undefined && !validUserDate(date)) throw new Error('Choose a valid date up to today.');
      const contacts = Object.entries({ sponsor, backupContact }).filter(([, value]) => value !== undefined);
      if (contacts.some(([, value]) => !validContact(value))) throw new Error('Enter a phone number with at least three digits.');
      const entries = Object.entries(preferences);
      if (entries.some(([key, value]) => !Object.hasOwn(defaults, key) || !validSetting(key, value))) {
        throw new Error('Choose a supported preference.');
      }
      return write(['profile', 'preferences'], store => {
        if (date === null) store('profile').delete('sobriety');
        else if (date !== undefined) store('profile').put({ id: 'sobriety', value: date });
        for (const [id, value] of entries) store('preferences').put({ id, value });
        for (const [key, value] of contacts) {
          const id = CONTACT_KEYS[key];
          if (value === null) store('profile').delete(id);
          else store('profile').put({ id, value });
        }
      }, () => {
        if (date !== undefined) state.date = date;
        for (const [key, value] of contacts) state[key] = value && { name: value.name, phone: value.phone };
        state.preferences = { ...state.preferences, ...preferences };
      });
    },
    toggle(id) {
      if (!validFavorite(id)) throw new Error('This resource cannot be saved.');
      const saved = state.favorites.includes(id);
      return write(['favorites'], store => {
        if (saved) store('favorites').delete(id);
        else store('favorites').put({ id });
      }, () => {
        // Match the key order IndexedDB returns on the next load.
        state.favorites = saved ? state.favorites.filter(item => item !== id) : [...state.favorites, id].sort();
      });
    },
    saveEntry(entry) {
      if (!validEntry(entry)) throw new Error('This journal entry could not be saved. Check its length and date.');
      const record = entryRecord(entry);
      return write(JOURNAL_STORES, store => {
        store('journal').put(record);
        store('journalDrafts').delete(record.id);
      }, () => {
        state.journal = [record, ...state.journal.filter(item => item.id !== record.id)].sort(byNewest);
        state.journalDrafts = state.journalDrafts.filter(item => item.id !== record.id);
      });
    },
    deleteEntry(id) {
      return write(JOURNAL_STORES, store => {
        store('journal').delete(id);
        store('journalDrafts').delete(id);
      }, () => {
        state.journal = state.journal.filter(item => item.id !== id);
        state.journalDrafts = state.journalDrafts.filter(item => item.id !== id);
      });
    },
    async saveJournalDraft(entry) {
      if (!validEntry(entry)) throw new Error('This draft could not be saved. Check its length and date.');
      const record = entryRecord(entry);
      const keep = record.reflection || record.gratitude.some(Boolean) || state.journal.some(item => item.id === record.id);
      await write(['journalDrafts'], store => keep ? store('journalDrafts').put(record) : store('journalDrafts').delete(record.id), () => {
        const other = state.journalDrafts.filter(item => item.id !== record.id);
        state.journalDrafts = keep ? [record, ...other].sort(byNewest) : other;
      });
      return Boolean(keep);
    },
    discardJournalDraft(id) {
      return write(['journalDrafts'], store => store('journalDrafts').delete(id), () => {
        state.journalDrafts = state.journalDrafts.filter(item => item.id !== id);
      });
    },
    saveInventoryEntry(entry, draftId = entry.id) {
      if (!validInventoryEntry(entry)) throw new Error('This inventory entry could not be saved. Check its length.');
      const record = inventoryRecord(entry);
      return write(INVENTORY_STORES, store => {
        store('inventory').put(record);
        store('inventoryDrafts').delete(draftId);
      }, () => {
        state.inventory = [record, ...state.inventory.filter(item => item.id !== record.id)].sort(inventoryNewest);
        state.inventoryDrafts = state.inventoryDrafts.filter(item => item.id !== draftId);
      });
    },
    deleteInventoryEntry(id) {
      return write(INVENTORY_STORES, store => {
        store('inventory').delete(id);
        store('inventoryDrafts').delete(id);
      }, () => {
        state.inventory = state.inventory.filter(item => item.id !== id);
        state.inventoryDrafts = state.inventoryDrafts.filter(item => item.id !== id);
      });
    },
    async saveInventoryDraft(draft) {
      if (!validInventoryDraft(draft)) throw new Error('This Step Four draft could not be saved.');
      const record = inventoryDraftRecord(draft);
      const keep = record.answers.some(answer => answer.trim()) || state.inventory.some(item => item.id === record.id);
      await write(['inventoryDrafts'], store => {
        if (keep) store('inventoryDrafts').put(record);
        else store('inventoryDrafts').delete(record.id);
      }, () => {
        const other = state.inventoryDrafts.filter(item => item.id !== record.id);
        state.inventoryDrafts = keep ? [record, ...other].sort(inventoryNewest) : other;
      });
      return keep;
    },
    discardInventoryDraft(id) {
      return write(['inventoryDrafts'], store => store('inventoryDrafts').delete(id), () => {
        state.inventoryDrafts = state.inventoryDrafts.filter(item => item.id !== id);
      });
    },
    recordBackupExport(value) {
      return write(['profile'], store => store('profile').put({ id: 'last-backup', value }), () => {
        state.lastBackup = value;
      });
    },
    snoozeBackupReminder(until) {
      if (!validTimestamp(until)) throw new Error('The reminder could not be updated.');
      return write(['profile'], store => store('profile').put({ id: 'backup-reminder', value: until }), () => {
        state.backupSnooze = until;
      });
    },
    setLock(lock) {
      if (lock !== null && !validLock(lock)) throw new Error('The passcode could not be saved.');
      const value = lock && { salt: lock.salt, hash: lock.hash, iterations: lock.iterations };
      return write(['profile'], store => value ? store('profile').put({ id: 'app-lock', value }) : store('profile').delete('app-lock'), () => {
        state.lock = value;
      });
    },
    async refresh() {
      if (!database || closed) return;
      state = await load(database);
      if (channel) stale = false;
    },
    replace(snapshot) {
      const next = snapshot ?? empty();
      const profile = Object.hasOwn(next, 'date');
      const records = DATA_STORES.filter(name => Object.hasOwn(next, name));
      const stores = [...(profile ? PROFILE_STORES : []), ...records];
      return write(stores, store => {
        // A restore keeps this device's lock, backup date and reminder. Clearing data removes everything.
        for (const name of stores) if (!snapshot || name !== 'profile') store(name).clear();
        for (const name of records) {
          for (const entry of next[name]) store(name).put(entry);
        }
        if (!profile) return;
        for (const [key, id] of Object.entries({ date: 'sobriety', ...CONTACT_KEYS })) {
          if (!Object.hasOwn(next, key)) continue;
          const value = next[key];
          if (value === null) store('profile').delete(id);
          else store('profile').put({ id, value });
        }
        for (const [id, value] of Object.entries(next.preferences)) {
          if (value !== defaults[id]) store('preferences').put({ id, value });
        }
        for (const id of next.favorites) store('favorites').put({ id });
      }, () => { state = snapshot ? { ...state, ...structuredClone(next) } : empty(); }, true);
    },
  };
}

// Settings applied before the first paint by theme.js. IndexedDB stays authoritative.
const hints = { theme: 'daymark.theme', size: 'daymark.size', motion: 'daymark.motion' };

export function applyPreferences(preferences, persistent) {
  const root = document.documentElement;
  root.dataset.theme = preferences.theme;
  root.dataset.size = preferences.size;
  root.dataset.motion = preferences.motion;
  if (!persistent) return;
  for (const [key, name] of Object.entries(hints)) {
    try {
      if (preferences[key] === defaults[key]) localStorage.removeItem(name);
      else localStorage.setItem(name, preferences[key]);
    } catch {
      // The app still works when the synchronous hints cannot be stored.
    }
  }
}
