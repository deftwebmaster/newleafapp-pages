// Shared state for the app shell. app.js fills in the hooks at startup so the action modules
// can redraw the page without importing app.js.
import { config } from '../config.js';
import { daypart, today } from '../core/dates.js';
import { canLock } from '../core/passcode.js';
import { applyPreferences, storagePersistence } from '../core/storage.js';
import { registry } from '../registry.js';
import { newJournalFilters } from '../modules/journal.js';

export const byId = id => document.getElementById(id);
export const main = byId('main');
export const dialog = byId('dialog');
export const filters = { query: '', category: '', favorites: false };
export const journalFilters = newJournalFilters();
export const app = { content: null, storage: null, page: null, installPrompt: null, update: null, registration: null, pwaStatus: '',
  offlineUnavailable: false, storageClosed: false, persistence: 'unsupported', unlocked: false, hiddenAt: 0,
  lockFailures: 0, lockUntil: 0, pendingFile: null, date: today(), daypart: daypart(), push: null };
// Buttons and forms with an action in progress.
export const pending = new WeakSet();
// beforeClear runs before personal data is cleared, for anything kept outside this browser.
export const shell = { render: () => {}, notices: () => {}, beforeClear: [] };

// Locked until the passcode is entered. With encryption on, also locked until the data key is open.
export const isLocked = () => Boolean(app.storage?.state.lock) &&
  (!app.unlocked || (Boolean(app.storage.state.vault) && !app.storage.unlocked));

export function context(parts = []) {
  return { parts, registry, filters, journalFilters, content: app.content, state: app.storage.state, installable: Boolean(app.installPrompt),
    offlineUnavailable: app.offlineUnavailable, persistence: app.persistence, canLock, locked: isLocked(),
    persistent: Boolean(app.storage?.persistent), push: app.push };
}

export function route() {
  const hash = location.hash;
  if (!hash || hash === '#/') return 'today';
  return /^#\/[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?$/.test(hash) ? hash.slice(2).replace(/\/$/, '') : '';
}

let toastTimer;
export function announce(message) {
  const toast = byId('toast');
  byId('status').textContent = message;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
}

const scheme = matchMedia('(prefers-color-scheme: dark)');
export function setThemeColor() {
  const theme = document.documentElement.dataset.theme;
  const color = theme === 'system' ? (scheme.matches ? 'dark' : 'light') : theme;
  document.querySelector('meta[name="theme-color"]').content = config.themeColor[color];
}
scheme.addEventListener('change', setThemeColor);

export function setPreferences() {
  applyPreferences(app.storage.state.preferences, app.storage.persistent);
  setThemeColor();
}

// Ask the browser to keep Newleaf's data once there is something worth keeping.
// Chrome and Safari decide quietly. Firefox may ask the user, so this follows a save the user made.
let persistenceRequested = false;
export async function keepData() {
  if (persistenceRequested || !app.storage?.persistent || app.persistence !== 'best-effort') return;
  persistenceRequested = true;
  app.persistence = await storagePersistence(true);
}

// A background redraw would throw away typing. Any form with unsaved changes, or with focus, holds it off.
export const editing = () => Boolean(main.querySelector('form[data-dirty], form:focus-within'));
