import { parseDate, shiftDate, today } from './dates.js';
import { openRecord, sealRecord } from './vault.js';

const SCHEMA = 6;
const PROFILE_STORES = ['profile', 'preferences', 'favorites'];
const DATA_STORES = ['journal', 'journalDrafts', 'inventory', 'inventoryDrafts', 'amends', 'meetings', 'checkins', 'sponsees'];
// Stores that hold private writing. They're hidden by the passcode lock and sealed when encryption is on.
export const SEALED_STORES = Object.freeze(['journal', 'journalDrafts', 'inventory', 'inventoryDrafts', 'amends', 'checkins', 'sponsees']);
const STORE_NAMES = [...PROFILE_STORES, ...DATA_STORES];
const OPEN_TIMEOUT = 10_000;
const CHANNEL = 'newleaf-storage';
export const backupSections = Object.freeze({
  profile: 'Sobriety date and history, contacts, meeting setup, preferences and favorites',
  journal: 'Saved journal entries',
  journalDrafts: 'Journal drafts',
  inventory: 'Step Four inventory',
  inventoryDrafts: 'Step Four drafts',
  amends: 'Step Eight amends list',
  meetings: 'Meeting log',
  checkins: 'Daily check-ins',
  sponsees: 'Sponsees and sponsor notes',
});
const JOURNAL_STORES = ['journal', 'journalDrafts'];
const INVENTORY_STORES = ['inventory', 'inventoryDrafts'];
export const newInventoryDraftId = worksheet => `new-${worksheet}`;
export const shareMinutes = Object.freeze([1, 2, 3, 4, 5]);
export const maxHostPresets = 20;
export const limits = Object.freeze({ name: 60, phone: 24, gratitude: 280, reflection: 4000, entries: 40000,
  inventoryAnswer: 4000, role: 40, phoneList: 50, history: 100, meetingName: 80, meetingNote: 280, amendName: 80,
  amendText: 2000, checkinNote: 500, sponsees: 100, sponseeNotes: 4000, sponseeLog: 100, sponseeLogNote: 280 });
export const defaults = Object.freeze({
  theme: 'system', language: 'original', size: 'standard', motion: 'system', shortcut: 'none', onboarding: false,
  hideJournalPreviews: false, hostPresets: Object.freeze([]), stepBookmark: null, showTotalDays: false, sponsorMode: false,
});
export const choices = Object.freeze({
  theme: ['system', 'light', 'dark'],
  language: ['original', 'modern'],
  size: ['standard', 'large', 'largest'],
  motion: ['system', 'reduced'],
  shortcut: ['none', 'journal', 'host', 'morning', 'step-work', 'check-in'],
});
export const amendStatuses = Object.freeze(['not-ready', 'willing', 'made']);
export const checkinTriggers = Object.freeze(['hungry', 'angry', 'lonely', 'tired', 'stressed', 'bored', 'people-places', 'celebrating', 'pain']);

const empty = () => ({ date: null, preferences: { ...defaults }, favorites: [], sponsor: null, backupContact: null,
  history: [], phoneList: [], homeGroup: null, meetingGoal: null,
  journal: [], journalDrafts: [], inventory: [], inventoryDrafts: [], amends: [], meetings: [], checkins: [], sponsees: [],
  lastBackup: null, backupSnooze: null, pushReminders: null, lock: null, vault: null, vaultLocked: false, sealedCount: 0 });
// Saved and restored records may be dated up to two days ahead. Time zones differ by up to 26 hours,
// so a backup made after midnight in one place can be restored where it is still the previous day.
export const latestRecordDate = () => shiftDate(today(), 2);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value, max, { required = false } = {}) => typeof value === 'string' && value.length <= max && (!required || value.trim().length > 0);
const recordDate = value => Boolean(parseDate(value)) && value <= latestRecordDate();
const validDate = date => date === null || recordDate(date);
const validUserDate = date => date === null || (Boolean(parseDate(date)) && date <= today());
const validTimestamp = value => Number.isFinite(value) && Math.abs(value) <= 8.64e15;
const base64 = (value, max = 128) => typeof value === 'string' && value.length <= max && /^[A-Za-z0-9+/]+=*$/.test(value);
const validLock = value => isRecord(value) && base64(value.salt) && base64(value.hash) &&
  Number.isInteger(value.iterations) && value.iterations >= 100_000 && value.iterations <= 5_000_000;
const validVault = value => isRecord(value) && base64(value.salt) && base64(value.iv) && base64(value.wrapped) &&
  Number.isInteger(value.iterations) && value.iterations >= 100_000 && value.iterations <= 5_000_000;
const slug = value => typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value);
const uuid = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const validHostPreset = value => isRecord(value) && typeof value.name === 'string' && value.name === value.name.trim() &&
  value.name.length > 0 && value.name.length <= 40 && shareMinutes.includes(value.length) &&
  typeof value.sound === 'boolean' && slug(value.category) && slug(value.style);
export const validStepBookmark = value => typeof value === 'string' &&
  /^toolkit\/(?:steps\/step-(?:[1-9]|1[0-2])|steps\/step-4\/inventory\/[a-z0-9-]+|steps\/step-8\/amends|(?:worksheets|printables)\/[a-z0-9-]+)$/.test(value);
function validSetting(key, value) {
  if (['onboarding', 'hideJournalPreviews', 'showTotalDays', 'sponsorMode'].includes(key)) return typeof value === 'boolean';
  if (key === 'stepBookmark') return value === null || validStepBookmark(value);
  if (key === 'hostPresets') return Array.isArray(value) && value.length <= maxHostPresets && value.every(validHostPreset) &&
    new Set(value.map(preset => preset.name.toLowerCase())).size === value.length;
  return choices[key]?.includes(value);
}
const validPhone = value => typeof value === 'string' && value.length <= limits.phone && /^\+?[\d\s().-]{3,}$/.test(value) && /\d{3}/.test(value.replace(/\D/g, ''));
const validContact = value => value === null || (isRecord(value) && text(value.name, limits.name) && validPhone(value.phone));
const validPeriod = value => isRecord(value) && Boolean(parseDate(value.start)) && Boolean(parseDate(value.end)) &&
  value.start <= value.end && value.end <= latestRecordDate();
const validPerson = value => isRecord(value) && uuid(value.id) && text(value.name, limits.name, { required: true }) &&
  validPhone(value.phone) && text(value.role ?? '', limits.role);
const validGoal = value => value === null || (isRecord(value) && recordDate(value.start));
export const pushReminderKinds = Object.freeze(['morning', 'evening', 'checkin', 'principle']);
// Reminder notification settings for this device. Not backed up: a subscription belongs to one browser.
const validPushReminders = value => isRecord(value) && typeof value.timeZone === 'string' && value.timeZone.length <= 64 &&
  (value.synced === undefined || validTimestamp(value.synced)) &&
  Array.isArray(value.reminders) && value.reminders.length <= pushReminderKinds.length && value.reminders.every(item =>
    isRecord(item) && pushReminderKinds.includes(item.kind) && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.time)) &&
  new Set(value.reminders.map(item => item.kind)).size === value.reminders.length;

// Profile values kept as individual records in the profile store.
const PROFILE_KEYS = Object.freeze({
  date: { id: 'sobriety', valid: validDate, clean: value => value },
  sponsor: { id: 'sponsor', valid: validContact, clean: value => value && { name: value.name, phone: value.phone } },
  backupContact: { id: 'backup-contact', valid: validContact, clean: value => value && { name: value.name, phone: value.phone } },
  history: { id: 'sobriety-history', fallback: [],
    valid: value => Array.isArray(value) && value.length <= limits.history && value.every(validPeriod),
    clean: value => value.map(({ start, end }) => ({ start, end })).sort((a, b) => b.start.localeCompare(a.start)) },
  phoneList: { id: 'phone-list', fallback: [],
    valid: value => Array.isArray(value) && value.length <= limits.phoneList && value.every(validPerson) &&
      new Set(value.map(person => person.id)).size === value.length,
    clean: value => value.map(({ id, name, phone, role = '' }) => ({ id, name, phone, role })) },
  homeGroup: { id: 'home-group', valid: value => value === null || text(value, limits.meetingName, { required: true }), clean: value => value },
  meetingGoal: { id: 'meeting-goal', valid: validGoal, clean: value => value && { start: value.start } },
});
const userProfileCheck = { date: validUserDate };

// Data record types: validation, a clean copy for storage, and display order.
const byNewestId = (a, b) => b.id.localeCompare(a.id);
const byUpdated = (a, b) => b.updated - a.updated || a.id.localeCompare(b.id);
const validEntry = value => isRecord(value) && recordDate(value.id) &&
  Array.isArray(value.gratitude) && value.gratitude.length <= 3 &&
  value.gratitude.every(item => text(item, limits.gratitude)) && text(value.reflection, limits.reflection);
const entryRecord = ({ id, gratitude, reflection }) => ({ id, gratitude: [...gratitude], reflection });
const validInventoryData = value => isRecord(value) && slug(value.worksheet) &&
  Boolean(parseDate(value.date)) && Number.isFinite(value.updated) && Array.isArray(value.answers) &&
  value.answers.length <= 20 && value.answers.every(answer => text(answer, limits.inventoryAnswer));
const inventoryRecord = ({ id, worksheet, date, updated, answers }) => ({ id, worksheet, date, updated, answers: [...answers] });
const RECORDS = {
  journal: { valid: validEntry, clean: entryRecord, order: byNewestId },
  journalDrafts: { valid: validEntry, clean: entryRecord, order: byNewestId },
  inventory: { valid: value => validInventoryData(value) && uuid(value.id), clean: inventoryRecord, order: byUpdated },
  inventoryDrafts: {
    valid: value => validInventoryData(value) && (uuid(value.id) || value.id === newInventoryDraftId(value.worksheet)) &&
      Number.isInteger(value.prompt) && value.prompt >= 0 && value.prompt < value.answers.length,
    clean: value => ({ ...inventoryRecord(value), prompt: value.prompt }), order: byUpdated },
  amends: {
    valid: value => isRecord(value) && uuid(value.id) && text(value.name, limits.amendName, { required: true }) &&
      text(value.harm, limits.amendText) && text(value.amend, limits.amendText) && amendStatuses.includes(value.status) &&
      Boolean(parseDate(value.date)) && validTimestamp(value.updated),
    clean: ({ id, name, harm, amend, status, date, updated }) => ({ id, name, harm, amend, status, date, updated }),
    order: (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id) },
  meetings: {
    valid: value => isRecord(value) && uuid(value.id) && recordDate(value.date) &&
      text(value.name, limits.meetingName, { required: true }) && text(value.note, limits.meetingNote),
    clean: ({ id, date, name, note }) => ({ id, date, name, note }),
    order: (a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id) },
  checkins: {
    valid: value => isRecord(value) && recordDate(value.id) && Number.isInteger(value.mood) && value.mood >= 1 && value.mood <= 5 &&
      Number.isInteger(value.craving) && value.craving >= 0 && value.craving <= 10 && Array.isArray(value.triggers) &&
      value.triggers.every(item => checkinTriggers.includes(item)) && new Set(value.triggers).size === value.triggers.length &&
      text(value.note, limits.checkinNote) && validTimestamp(value.updated),
    clean: ({ id, mood, craving, triggers, note, updated }) => ({ id, mood, craving, triggers: [...triggers], note, updated }),
    order: byNewestId },
  // People this user sponsors. Phone and sobriety date are optional. The log holds dated check-in notes, newest first.
  sponsees: {
    valid: value => isRecord(value) && uuid(value.id) && text(value.name, limits.name, { required: true }) &&
      (value.phone === '' || validPhone(value.phone)) && (value.date === null || recordDate(value.date)) &&
      Number.isInteger(value.step) && value.step >= 0 && value.step <= 12 && text(value.notes, limits.sponseeNotes) &&
      Array.isArray(value.log) && value.log.length <= limits.sponseeLog &&
      value.log.every(item => isRecord(item) && recordDate(item.date) && text(item.note, limits.sponseeLogNote)) &&
      validTimestamp(value.updated),
    clean: ({ id, name, phone, date, step, notes, log, updated }) => ({ id, name, phone, date, step, notes,
      log: log.map(({ date: day, note }) => ({ date: day, note })).sort((a, b) => b.date.localeCompare(a.date)), updated }),
    order: (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id) },
};
const validFavorite = value => typeof value === 'string' && /^(?:(?:prayers|practice|principles)\/[a-z0-9-]+|toolkit\/[a-z0-9-]+\/[a-z0-9-]+|meeting-spark\/topic\/[a-z0-9-]+)$/.test(value);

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
  if (legacy) {
    const contact = value.sponsor ?? null;
    if (!validContact(contact)) throw new Error('The backup contains an invalid contact.');
    profile.sponsor = PROFILE_KEYS.sponsor.clean(contact);
    return profile;
  }
  for (const key of ['sponsor', 'backupContact']) {
    if (!validContact(value[key])) throw new Error('The backup contains an invalid contact.');
    profile[key] = PROFILE_KEYS[key].clean(value[key]);
  }
  // Backups from Newleaf 1.8 and earlier don't have these. A restore keeps this device's values for them.
  for (const key of ['history', 'phoneList', 'homeGroup', 'meetingGoal']) {
    if (!Object.hasOwn(value, key)) continue;
    if (!PROFILE_KEYS[key].valid(value[key])) throw new Error('The backup contains invalid profile data.');
    profile[key] = PROFILE_KEYS[key].clean(value[key]);
  }
  return profile;
}

function validateRecords(key, records) {
  const kind = RECORDS[key];
  if (!Array.isArray(records) || records.length > limits.entries || !records.every(kind.valid) ||
    new Set(records.map(entry => entry.id)).size !== records.length) {
    throw new Error(`The backup contains invalid data for ${backupSections[key].toLowerCase()}.`);
  }
  return records.map(kind.clean).sort(kind.order);
}

export function parseLegacyBackup(value) {
  if (!isRecord(value) || value.format !== 'daymark-backup' || ![1, 2].includes(value.version)) {
    throw new Error('Choose a backup exported from this app in the supported format.');
  }
  return { ...validateProfile(value, true), journal: validateRecords('journal', value.journal ?? []) };
}

export function makeBackupSections(state, keys) {
  const { date, preferences, favorites, sponsor, backupContact, history, phoneList, homeGroup, meetingGoal } = state;
  return Object.fromEntries(keys.map(key => [key, key === 'profile'
    ? { date, preferences, favorites, sponsor, backupContact, history, phoneList, homeGroup, meetingGoal } : state[key]]));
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
      const create = name => request.result.createObjectStore(name, { keyPath: 'id' });
      if (oldVersion < 1) ['profile', 'preferences', 'favorites', 'metadata'].forEach(create);
      if (oldVersion < 2) create('journal');
      if (oldVersion < 3) ['journalDrafts', 'inventory'].forEach(create);
      if (oldVersion < 4) create('inventoryDrafts');
      if (oldVersion < 5) ['amends', 'meetings', 'checkins'].forEach(create);
      if (oldVersion < 6) create('sponsees');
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

// Reads every store. Sealed records are opened with the key, or left out while encryption is locked.
async function load(database, key) {
  const transaction = database.transaction(STORE_NAMES, 'readonly');
  const results = await Promise.all(STORE_NAMES.map(name => requestResult(transaction.objectStore(name).getAll())));
  const stores = Object.fromEntries(STORE_NAMES.map((name, index) => [name, results[index]]));
  const record = id => stores.profile.find(item => item.id === id)?.value;
  const vault = validVault(record('vault')) ? { ...record('vault') } : null;
  const vaultLocked = Boolean(vault) && !key;
  let sealedCount = 0;
  const data = {};
  for (const name of DATA_STORES) {
    const kind = RECORDS[name];
    const opened = await Promise.all(stores[name].map(async item => {
      if (!item?.sealed) return item;
      sealedCount += 1;
      if (!key) return null;
      try { return await openRecord(key, name, item); } catch { return null; }
    }));
    data[name] = opened.filter(item => item && kind.valid(item)).map(kind.clean).sort(kind.order);
  }
  const profile = Object.fromEntries(Object.entries(PROFILE_KEYS).map(([name, spec]) => {
    const value = record(spec.id);
    return [name, value !== undefined && spec.valid(value) ? spec.clean(value) : spec.fallback ?? null];
  }));
  return {
    ...profile,
    ...data,
    lastBackup: validTimestamp(record('last-backup')) ? record('last-backup') : null,
    backupSnooze: validTimestamp(record('backup-reminder')) ? record('backup-reminder') : null,
    pushReminders: validPushReminders(record('push-reminders')) ? structuredClone(record('push-reminders')) : null,
    lock: validLock(record('app-lock')) ? { ...record('app-lock') } : null,
    vault,
    vaultLocked,
    // Lets Today know there's private writing even while it can't be read.
    sealedCount: vaultLocked ? sealedCount : SEALED_STORES.reduce((count, name) => count + data[name].length, 0),
    preferences: { ...defaults, ...Object.fromEntries(stores.preferences.filter(item =>
      Object.hasOwn(defaults, item.id) && validSetting(item.id, item.value)).map(item => [item.id, item.value])) },
    favorites: stores.favorites.map(item => item.id).filter(validFavorite),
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
  let key = null;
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
    state = await load(database, key);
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
    if (closed) throw new Error('Newleaf was updated or closed in another tab. Reload this page to keep saving.');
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
    // Most changes update the visible state directly. Restores and encryption changes reread everything.
    if (!reload) { updateLocal(); return; }
    try { state = await load(database, key); }
    catch {
      // The transaction committed. Keep the visible state in sync with it.
      updateLocal();
    }
  }

  // Encrypts a private record before its transaction starts. Web Crypto can't run inside one.
  async function prepare(store, record) {
    if (!SEALED_STORES.includes(store) || !state.vault || !database) return record;
    if (!key) throw new Error('Unlock Newleaf to save private writing.');
    return sealRecord(key, store, record);
  }

  function check(store, record, message) {
    if (!RECORDS[store].valid(record)) throw new Error(message);
    return RECORDS[store].clean(record);
  }

  const place = (list, record, store) => [record, ...list.filter(item => item.id !== record.id)].sort(RECORDS[store].order);
  const countSealed = () => SEALED_STORES.reduce((count, name) => count + state[name].length, 0);

  async function putRecord(store, record, { alsoDelete } = {}) {
    const stored = await prepare(store, record);
    const stores = alsoDelete ? [store, alsoDelete.store] : [store];
    await write(stores, get => {
      get(store).put(stored);
      if (alsoDelete) get(alsoDelete.store).delete(alsoDelete.id);
    }, () => {
      state[store] = place(state[store], record, store);
      if (alsoDelete) state[alsoDelete.store] = state[alsoDelete.store].filter(item => item.id !== alsoDelete.id);
      state.sealedCount = countSealed();
    });
  }

  function removeRecords(stores, id) {
    return write(stores, get => stores.forEach(name => get(name).delete(id)), () => {
      for (const name of stores) state[name] = state[name].filter(item => item.id !== id);
      state.sealedCount = countSealed();
    });
  }

  // Reads every private record as plain data, for turning encryption on or off.
  const privateRecords = () => Object.fromEntries(SEALED_STORES.map(name => [name, state[name]]));

  return {
    get state() { return state; },
    get stale() { return stale; },
    get closed() { return closed; },
    get unlocked() { return Boolean(key); },
    persistent: Boolean(database),
    failure,
    onExternalChange(callback) { externalChange = callback; },
    update({ preferences = {}, ...profile } = {}) {
      const changes = Object.entries(profile).filter(([, value]) => value !== undefined);
      for (const [name, value] of changes) {
        const spec = PROFILE_KEYS[name];
        if (!spec) throw new Error('This change is not supported.');
        if (!(userProfileCheck[name] ?? spec.valid)(value)) {
          throw new Error(name === 'date' ? 'Choose a valid date up to today.' :
            ['sponsor', 'backupContact', 'phoneList'].includes(name) ? 'Enter a phone number with at least three digits.' :
              'This change could not be saved.');
        }
      }
      const entries = Object.entries(preferences);
      if (entries.some(([name, value]) => !Object.hasOwn(defaults, name) || !validSetting(name, value))) {
        throw new Error('Choose a supported preference.');
      }
      const cleaned = changes.map(([name, value]) => [name, value === null ? null : PROFILE_KEYS[name].clean(value)]);
      return write(['profile', 'preferences'], get => {
        for (const [name, value] of cleaned) {
          const { id } = PROFILE_KEYS[name];
          if (value === null) get('profile').delete(id);
          else get('profile').put({ id, value });
        }
        for (const [id, value] of entries) get('preferences').put({ id, value });
      }, () => {
        for (const [name, value] of cleaned) state[name] = value ?? PROFILE_KEYS[name].fallback ?? null;
        state.preferences = { ...state.preferences, ...preferences };
      });
    },
    toggle(id) {
      if (!validFavorite(id)) throw new Error('This resource cannot be saved.');
      const saved = state.favorites.includes(id);
      return write(['favorites'], get => {
        if (saved) get('favorites').delete(id);
        else get('favorites').put({ id });
      }, () => {
        // Match the key order IndexedDB returns on the next load.
        state.favorites = saved ? state.favorites.filter(item => item !== id) : [...state.favorites, id].sort();
      });
    },
    saveEntry(entry) {
      const record = check('journal', entry, 'This journal entry could not be saved. Check its length and date.');
      return putRecord('journal', record, { alsoDelete: { store: 'journalDrafts', id: record.id } });
    },
    deleteEntry(id) { return removeRecords(JOURNAL_STORES, id); },
    async saveJournalDraft(entry) {
      const record = check('journalDrafts', entry, 'This draft could not be saved. Check its length and date.');
      const keep = Boolean(record.reflection || record.gratitude.some(Boolean) || state.journal.some(item => item.id === record.id));
      if (keep) await putRecord('journalDrafts', record);
      else await removeRecords(['journalDrafts'], record.id);
      return keep;
    },
    discardJournalDraft(id) { return removeRecords(['journalDrafts'], id); },
    saveInventoryEntry(entry, draftId = entry.id) {
      const record = check('inventory', entry, 'This inventory entry could not be saved. Check its length.');
      return putRecord('inventory', record, { alsoDelete: { store: 'inventoryDrafts', id: draftId } });
    },
    deleteInventoryEntry(id) { return removeRecords(INVENTORY_STORES, id); },
    async saveInventoryDraft(draft) {
      const record = check('inventoryDrafts', draft, 'This Step Four draft could not be saved.');
      const keep = record.answers.some(answer => answer.trim()) || state.inventory.some(item => item.id === record.id);
      if (keep) await putRecord('inventoryDrafts', record);
      else await removeRecords(['inventoryDrafts'], record.id);
      return keep;
    },
    discardInventoryDraft(id) { return removeRecords(['inventoryDrafts'], id); },
    saveAmend(amend) { return putRecord('amends', check('amends', amend, 'This amends entry could not be saved. Check its length.')); },
    deleteAmend(id) { return removeRecords(['amends'], id); },
    saveMeeting(meeting) { return putRecord('meetings', check('meetings', meeting, 'This meeting could not be saved. Check its name and date.')); },
    deleteMeeting(id) { return removeRecords(['meetings'], id); },
    saveCheckin(checkin) { return putRecord('checkins', check('checkins', checkin, 'This check-in could not be saved.')); },
    deleteCheckin(id) { return removeRecords(['checkins'], id); },
    saveSponsee(sponsee) {
      if (!state.sponsees.some(item => item.id === sponsee.id) && state.sponsees.length >= limits.sponsees) {
        throw new Error(`Sponsor mode can hold up to ${limits.sponsees} people.`);
      }
      return putRecord('sponsees', check('sponsees', sponsee, 'This sponsee could not be saved. Check the phone number, date and note lengths.'));
    },
    deleteSponsee(id) { return removeRecords(['sponsees'], id); },
    recordBackupExport(value) {
      return write(['profile'], get => get('profile').put({ id: 'last-backup', value }), () => {
        state.lastBackup = value;
      });
    },
    savePushReminders(value) {
      if (value !== null && !validPushReminders(value)) throw new Error('These reminders could not be saved.');
      const clean = value && { timeZone: value.timeZone, synced: value.synced ?? Date.now(),
        reminders: value.reminders.map(({ kind, time }) => ({ kind, time })) };
      return write(['profile'], get => clean ? get('profile').put({ id: 'push-reminders', value: clean }) : get('profile').delete('push-reminders'), () => {
        state.pushReminders = clean;
      });
    },
    snoozeBackupReminder(until) {
      if (!validTimestamp(until)) throw new Error('The reminder could not be updated.');
      return write(['profile'], get => get('profile').put({ id: 'backup-reminder', value: until }), () => {
        state.backupSnooze = until;
      });
    },
    setLock(lock) {
      if (lock !== null && !validLock(lock)) throw new Error('The passcode could not be saved.');
      const value = lock && { salt: lock.salt, hash: lock.hash, iterations: lock.iterations };
      return write(['profile'], get => value ? get('profile').put({ id: 'app-lock', value }) : get('profile').delete('app-lock'), () => {
        state.lock = value;
      });
    },
    // Opens sealed records for this session.
    async unlockVault(dataKey) {
      key = dataKey;
      if (database && !closed) state = await load(database, key);
    },
    // Forgets the key and drops private writing from memory until the next unlock.
    lockVault() {
      if (!state.vault) return;
      key = null;
      const sealedCount = countSealed() || state.sealedCount;
      state = { ...state, ...Object.fromEntries(SEALED_STORES.map(name => [name, []])), vaultLocked: true, sealedCount };
    },
    // Encrypts every private record and stores the wrapped key, in one transaction.
    async enableVault(record, dataKey) {
      if (!validVault(record)) throw new Error('Encryption could not be set up.');
      if (!database) throw new Error('Encryption needs browser storage. Reload and try again.');
      if (state.vaultLocked) throw new Error('Unlock Newleaf first.');
      const plain = privateRecords();
      const sealed = Object.fromEntries(await Promise.all(SEALED_STORES.map(async name =>
        [name, await Promise.all(plain[name].map(item => sealRecord(dataKey, name, item)))])));
      key = dataKey;
      await write(['profile', ...SEALED_STORES], get => {
        for (const name of SEALED_STORES) sealed[name].forEach(item => get(name).put(item));
        get('profile').put({ id: 'vault', value: record });
      }, () => { state.vault = record; }, true);
    },
    // Stores every private record as plain data again and removes the wrapped key.
    async disableVault() {
      if (!state.vault) return;
      if (!key) throw new Error('Unlock Newleaf first.');
      const plain = privateRecords();
      await write(['profile', ...SEALED_STORES], get => {
        for (const name of SEALED_STORES) plain[name].forEach(item => get(name).put(item));
        get('profile').delete('vault');
      }, () => { state.vault = null; }, true);
      key = null;
    },
    // Saves a new passcode check and, with encryption on, the rewrapped key in one transaction.
    // If either part failed alone, the passcode would pass but no longer open the encrypted records.
    changePasscode(lock, vault = null) {
      if (!validLock(lock)) throw new Error('The passcode could not be changed.');
      if (state.vault && !validVault(vault)) throw new Error('The passcode could not be changed.');
      const nextLock = { salt: lock.salt, hash: lock.hash, iterations: lock.iterations };
      return write(['profile'], get => {
        get('profile').put({ id: 'app-lock', value: nextLock });
        if (state.vault) get('profile').put({ id: 'vault', value: vault });
      }, () => {
        state.lock = nextLock;
        if (state.vault) state.vault = vault;
      });
    },
    async refresh() {
      if (!database || closed) return;
      state = await load(database, key);
      if (channel) stale = false;
    },
    async replace(snapshot) {
      const next = snapshot ?? empty();
      const profile = Object.hasOwn(next, 'date');
      const records = DATA_STORES.filter(name => Object.hasOwn(next, name));
      const stores = [...(profile ? PROFILE_STORES : []), ...records];
      // A restore into encrypted storage seals the restored records first.
      const prepared = snapshot && state.vault ? Object.fromEntries(await Promise.all(records.map(async name =>
        [name, await Promise.all(next[name].map(item => prepare(name, item)))]))) : next;
      if (!snapshot) key = null;
      return write(stores, get => {
        // A restore keeps this device's lock, encryption, backup date and reminder. Clearing data removes everything.
        for (const name of stores) if (!snapshot || name !== 'profile') get(name).clear();
        for (const name of records) {
          for (const entry of prepared[name]) get(name).put(entry);
        }
        if (!profile) return;
        for (const [name, spec] of Object.entries(PROFILE_KEYS)) {
          if (!Object.hasOwn(next, name)) continue;
          const value = next[name];
          if (value === null || (Array.isArray(value) && !value.length)) get('profile').delete(spec.id);
          else get('profile').put({ id: spec.id, value });
        }
        for (const [id, value] of Object.entries(next.preferences)) {
          if (value !== defaults[id]) get('preferences').put({ id, value });
        }
        for (const id of next.favorites) get('favorites').put({ id });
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
  for (const [name, hint] of Object.entries(hints)) {
    try {
      if (preferences[name] === defaults[name]) localStorage.removeItem(hint);
      else localStorage.setItem(hint, preferences[name]);
    } catch {
      // The app still works when the synchronous hints cannot be stored.
    }
  }
}
