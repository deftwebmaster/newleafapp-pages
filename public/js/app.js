import { config, shareURL } from './config.js';
import { loadContent } from './core/content.js';
import { daypart, formatDate, periodProblem, today } from './core/dates.js';
import { canEncrypt, encryptBackup, maxPassphrase, minPassphrase, readBackup, unlockBackup } from './core/backup.js';
import { canShareFile, homeScreenApp, saveFile } from './core/files.js';
import { canLock, checkPasscodeFormat, createLock, matchesLock } from './core/passcode.js';
import { applyPreferences, backupSections, limits, makeBackupSections, openStorage, storagePersistence } from './core/storage.js';
import { escape, heading, icon, prefersReducedMotion, smsHref } from './core/ui.js';
import { navigation, registry } from './registry.js';
import { renderPrayerResults } from './modules/prayers.js';
import { preferenceField } from './modules/settings.js';
import { newJournalFilters, readEntry } from './modules/journal.js';
import { inventoryRoute, readInventoryDraft } from './modules/step-four.js';
import { lockPage, passcodeField, protectedRoute } from './modules/privacy-lock.js';
import { meetingCalendar, reminderCalendar, reminderFields } from './modules/reminders.js';
import { createVault, openVault, rewrapVault } from './core/vault.js';
import { readCheckin } from './modules/checkin.js';
import { readMeeting, weekdayOptions } from './modules/meetings.js';
import { amendsRoute, readAmend } from './modules/amends.js';
import { prefillAmendName } from './modules/toolkit.js';

const byId = id => document.getElementById(id);
const main = byId('main');
const dialog = byId('dialog');
const filters = { query: '', category: '', favorites: false };
const journalFilters = newJournalFilters();
const app = { content: null, storage: null, page: null, installPrompt: null, update: null, registration: null, pwaStatus: '',
  offlineUnavailable: false, storageClosed: false, persistence: 'unsupported', unlocked: false, hiddenAt: 0,
  lockFailures: 0, lockUntil: 0, pendingFile: null, date: today(), daypart: daypart() };
const DRAFT_DELAY = 500;
const RELOCK_AFTER = 60_000;
const UPDATE_CHECK_INTERVAL = 60 * 60_000;
let enterTimer;
const scheme = matchMedia('(prefers-color-scheme: dark)');
const pending = new WeakSet();
let toastTimer;
let dialogOrigin;
let dialogSubmit;
let pendingJournalDraft;
let pendingInventoryDraft;
let lastUpdateCheck = Date.now();
let persistenceRequested = false;
const draftTimers = new Map();

// Locked until the passcode is entered. With encryption on, also locked until the data key is open.
const isLocked = () => Boolean(app.storage?.state.lock) &&
  (!app.unlocked || (Boolean(app.storage.state.vault) && !app.storage.unlocked));

function context(parts = []) {
  return { parts, registry, filters, journalFilters, content: app.content, state: app.storage.state, installable: Boolean(app.installPrompt),
    offlineUnavailable: app.offlineUnavailable, persistence: app.persistence, canLock, locked: isLocked(),
    persistent: Boolean(app.storage?.persistent) };
}

function route() {
  const hash = location.hash;
  if (!hash || hash === '#/') return 'today';
  return /^#\/[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?$/.test(hash) ? hash.slice(2).replace(/\/$/, '') : '';
}

function navLinks(active, current) {
  return navigation.map(feature => `<a href="#/${feature.id}" ${active === feature.id ?
    `aria-current="${current === feature.id ? 'page' : 'location'}"` : ''}>${icon(feature.icon)}<span>${escape(feature.name)}</span></a>`).join('');
}

function renderChrome(feature, current) {
  const moment = feature?.id === 'moment';
  const canLockNow = app.storage?.state.lock && !isLocked() && protectedRoute(current);
  const brand = `<a class="wordmark" href="#/today" aria-label="${escape(config.name)} · Today">
    <span class="wordmark-icon"><img src="${escape(config.brandMark)}" alt="" width="192" height="192"></span>
    <strong>${escape(config.name)}</strong></a>`;
  byId('sidebar').innerHTML = `${brand}<nav aria-label="Main navigation">${navLinks(feature?.nav, current)}</nav>
    ${moment ? '' : `<a class="side-moment" href="#/moment">${icon('pause')} <span>I Need a Moment</span></a>`}
    <a href="#/privacy" class="side-note">${icon('lock')} <span>Private by design</span></a>`;
  byId('topbar').innerHTML = `${brand}<div class="top-actions">
    ${canLockNow ? `<button class="icon-button" type="button" data-action="lock-now" aria-label="Lock now" title="Lock now">${icon('lock')}</button>` : ''}
    ${!moment && feature?.id !== 'today' ? `<a class="icon-button moment-shortcut" href="#/moment" aria-label="I Need a Moment" title="I Need a Moment">${icon('pause')}</a>` : ''}
    ${moment ? '' : `<a class="icon-button" href="#/settings" aria-label="Settings" title="Settings">${icon('settings')}</a>`}</div>`;
  byId('mobile-nav').innerHTML = navLinks(feature?.nav, current);
  document.body.classList.toggle('is-moment', moment);
}

function render({ navigate = false, chrome = false } = {}) {
  if (!app.content || !app.storage) return;
  const current = route();
  const [id, ...parts] = current.split('/');
  const feature = registry.find(item => item.id === id);
  const active = document.activeElement;
  const activeValue = active?.value;
  const activeName = active?.name;
  const activeAction = active?.dataset?.action;
  const locked = isLocked() && protectedRoute(current);
  const show = (locked ? lockPage(current) : feature?.render(context(parts))) ?? {
    title: 'Page unavailable',
    html: `${heading({ title: 'This page could not be found', intro: 'Use the navigation to find a prayer, reflection, or recovery resource.' })}
      <a class="button" href="#/today">Back to Today ${icon('arrow')}</a>`,
  };
  const preferenceDetails = [...main.querySelectorAll('details')].map(item => item.open);
  app.page = show;
  main.innerHTML = show.html;
  main.removeAttribute('aria-busy');
  show.mount?.(main, clipboard, app.storage, { navigate });
  if (navigate || chrome || !byId('sidebar').innerHTML) renderChrome(feature, current);
  document.title = `${show.title} · ${config.name}`;
  renderPrayerResults(context());

  if (navigate) {
    clearTimeout(enterTimer);
    if (prefersReducedMotion()) delete main.dataset.enter;
    else {
      main.dataset.enter = '';
      enterTimer = setTimeout(() => { delete main.dataset.enter; }, 900);
    }
    byId('toast').hidden = true;
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
    main.querySelector('[data-autofocus]')?.focus({ preventScroll: true });
  } else {
    main.querySelectorAll('details').forEach((item, index) => { item.open = Boolean(preferenceDetails[index]); });
    if (activeName || activeAction) {
      const replacement = [...main.querySelectorAll('input, select, button')].find(item =>
        activeAction ? item.dataset.action === activeAction :
          item.name === activeName && (item.type !== 'radio' || item.value === activeValue));
      replacement?.focus({ preventScroll: true });
    }
  }
}

// A background redraw would throw away typing. Any form with unsaved changes, or with focus, holds it off.
const editing = () => Boolean(main.querySelector('form[data-dirty], form:focus-within'));
// Forms without drafts. Their typing exists only on the page until it's saved.
const UNDRAFTED_FORMS = ['checkin-form', 'meeting-form', 'amend-form'];

function notices() {
  const el = byId('notices');
  const reload = '<button class="button quiet" data-action="reload">Reload</button>';
  const storage = app.storage;
  const messages = [
    storage?.failure === 'blocked' ? `<p>Another ${escape(config.name)} tab is holding your saved data. Close other ${escape(config.name)} tabs, then reload. Changes made now won’t be kept. ${reload}</p>` : '',
    storage?.failure === 'unavailable' ? `<p>Your saved data couldn’t be opened. Changes made now will be lost when you close or reload this page. ${reload}</p>` : '',
    app.storageClosed ? `<p>${escape(config.name)} was updated or closed in another tab. Reload to keep saving. ${reload}</p>` : '',
    !navigator.onLine ? '<p>You’re offline. Saved recovery resources are available.</p>' : '',
    app.pwaStatus ? `<p>${escape(app.pwaStatus)}</p>` : '',
    app.update ? '<p>An update is ready. <button class="button quiet" data-action="update">Reload to update</button></p>' : '',
  ].join('');
  el.hidden = !messages;
  el.innerHTML = messages;
}

function announce(message) {
  const toast = byId('toast');
  byId('status').textContent = message;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
}

function setPreferences() {
  applyPreferences(app.storage.state.preferences, app.storage.persistent);
  setThemeColor();
}

function setThemeColor() {
  const theme = document.documentElement.dataset.theme;
  const color = theme === 'system' ? (scheme.matches ? 'dark' : 'light') : theme;
  document.querySelector('meta[name="theme-color"]').content = config.themeColor[color];
}
scheme.addEventListener('change', setThemeColor);

// Ask the browser to keep Newleaf's data once there is something worth keeping.
// Chrome and Safari decide quietly. Firefox may ask the user, so this follows a save the user made.
async function keepData() {
  if (persistenceRequested || !app.storage?.persistent || app.persistence !== 'best-effort') return;
  persistenceRequested = true;
  app.persistence = await storagePersistence(true);
}

function openDialog({ title, body, confirm, cancel = 'Cancel', submit, danger = false, origin = document.activeElement }) {
  dialogOrigin = origin;
  dialogSubmit = submit;
  dialog.innerHTML = `<form>
    <div class="dialog-head"><h2 id="dialog-title">${escape(title)}</h2>
    <button class="icon-button" type="button" data-action="dismiss-dialog" aria-label="Close dialog">${icon('close')}</button></div>
    ${body}
    <p class="form-error" role="alert"></p>
    <div class="actions dialog-actions"><button class="button secondary" type="button" data-action="dismiss-dialog">${escape(cancel)}</button>
    ${confirm ? `<button class="button ${danger ? 'danger' : ''}" type="submit">${escape(confirm)}</button>` : ''}</div>
    </form>`;
  if (!dialog.open) dialog.showModal();
  (dialog.querySelector('[data-initial-focus]') ?? dialog.querySelector('.dialog-actions button')).focus();
}

dialog.addEventListener('close', () => {
  if (dialog.open) return;
  if (dialogOrigin?.isConnected) dialogOrigin.focus();
  else main.focus({ preventScroll: true });
  dialogOrigin = null;
  dialogSubmit = null;
  app.pendingFile = null;
  dialog.replaceChildren();
});

dialog.addEventListener('submit', async event => {
  event.preventDefault();
  if (!dialogSubmit || dialog.dataset.busy) return;
  dialog.dataset.busy = 'true';
  dialog.querySelector('.form-error').textContent = '';
  dialog.querySelectorAll('button').forEach(button => { button.disabled = true; });
  try {
    const next = await dialogSubmit(new FormData(event.target));
    if (next) openDialog({ ...next, origin: dialogOrigin });
    else {
      dialog.close();
      render({ chrome: true });
    }
  } catch (error) {
    dialog.querySelector('.form-error').textContent = error.message || 'This change could not be saved.';
  } finally {
    dialog.removeAttribute('data-busy');
    dialog.querySelectorAll('button').forEach(button => { button.disabled = false; });
  }
});

dialog.addEventListener('cancel', event => {
  if (dialog.dataset.busy) event.preventDefault();
});

// Passcode checks slow down after repeated mistakes.
async function verifyPasscode(passcode) {
  const wait = app.lockUntil - Date.now();
  if (wait > 0) throw new Error(`Too many attempts. Try again in ${Math.ceil(wait / 1000)} seconds.`);
  const value = String(passcode ?? '');
  if (await matchesLock(app.storage.state.lock, value)) {
    app.lockFailures = 0;
    const { vault } = app.storage.state;
    if (vault && !app.storage.unlocked) await app.storage.unlockVault(await openVault(vault, value));
    app.unlocked = true;
    return;
  }
  app.lockFailures += 1;
  if (app.lockFailures >= 5) app.lockUntil = Date.now() + 30_000 * 2 ** Math.min(app.lockFailures - 5, 5);
  throw new Error('That passcode doesn’t match.');
}

// Exports and restores include journal and inventory data, so they ask for the passcode while locked.
const lockedField = () => isLocked() ? passcodeField('lock-passcode', `${config.name} passcode`) : '';
async function checkLockedField(data) {
  if (isLocked()) await verifyPasscode(data.get('lock-passcode'));
}

function dateField(date, optional = false) {
  const current = today();
  return `<label class="field"><span>Sobriety date</span>
    <input type="date" name="date" value="${escape(date)}" min="0001-01-01" max="${current}" data-initial-focus ${optional ? '' : 'required'}>
    </label><p class="muted">Choose today or an earlier date.${optional ? ' You can leave this blank during setup.' : ''}</p>`;
}

function editContact(trigger, key, label) {
  const contact = app.storage.state[key];
  const title = contact ? `Edit ${label.toLowerCase()}` :
    key === 'sponsor' ? 'Add your sponsor' : 'Add a backup contact';
  openDialog({ title, confirm: 'Save contact', origin: trigger,
    body: `<p>This stays on this device. You can include it in an encrypted backup.</p>
      <label class="field"><span>Name</span><input name="name" maxlength="${limits.name}" autocomplete="off" value="${escape(contact?.name ?? '')}" placeholder="Optional" data-initial-focus></label>
      <label class="field"><span>Phone number</span><input name="phone" type="tel" inputmode="tel" maxlength="${limits.phone}" autocomplete="off" required value="${escape(contact?.phone ?? '')}"></label>`,
    submit: async data => {
      await app.storage.update({ [key]: { name: String(data.get('name')).trim(), phone: String(data.get('phone')).trim() } });
      announce(`${label} saved.`);
      keepData();
    } });
}

function removeContact(trigger, key, label) {
  openDialog({ title: `Remove ${label.toLowerCase()}?`,
    body: '<p>The name and number will be removed from this device.</p>', origin: trigger,
    confirm: 'Remove', danger: true, submit: async () => {
      await app.storage.update({ [key]: null });
      announce(`${label} removed.`);
    } });
}

// A generated file is saved from its own button so the share sheet or download has a fresh tap.
function fileReady({ title, intro, file, saved }) {
  app.pendingFile = { file, saved };
  const shareChoice = canShareFile(file) && !homeScreenApp();
  return { title, cancel: 'Done', body: `<p>${escape(intro)}</p>
    <p class="muted file-name">${icon('file')} ${escape(file.name)}</p>
    <div class="actions"><button class="button" type="button" data-action="save-file" data-initial-focus>${icon('download')} ${homeScreenApp() ? 'Save or share file' : 'Save file'}</button>
    ${shareChoice ? `<button class="button secondary" type="button" data-action="save-file" data-share="true">${icon('share')} Share file</button>` : ''}</div>
    <p class="muted file-status" role="status"></p>` };
}

function exportBackup(origin) {
  openDialog({ title: 'Create an encrypted backup', origin, confirm: 'Create backup',
    body: `<p>Choose what to include. Keep the password somewhere safe. You’ll need it to restore this file.</p>
      <fieldset class="backup-sections"><legend>Include in this backup</legend>
      ${Object.entries(backupSections).map(([key, label]) =>
        `<label class="check-field"><input type="checkbox" name="section" value="${key}" checked> ${label}</label>`).join('')}
      </fieldset>
      ${lockedField()}
      <label class="field"><span>Backup password</span><input type="password" name="password" autocomplete="new-password" minlength="${minPassphrase}" maxlength="${maxPassphrase}" required data-initial-focus></label>
      <p class="muted">Use a password or passphrase with at least ${minPassphrase} characters.</p>
      <label class="field"><span>Confirm password</span><input type="password" name="confirm-password" autocomplete="new-password" minlength="${minPassphrase}" maxlength="${maxPassphrase}" required></label>`,
    submit: async data => {
      const sections = data.getAll('section');
      const password = data.get('password');
      if (!sections.length) throw new Error('Choose at least one section to back up.');
      if (password !== data.get('confirm-password')) throw new Error('The passwords do not match.');
      await checkLockedField(data);
      await app.storage.refresh();
      const file = await encryptBackup(makeBackupSections(app.storage.state, sections), password);
      return fileReady({ title: 'Backup ready', file,
        intro: 'Save the file somewhere you’ll find it later, such as Files, iCloud Drive, Google Drive or another device.',
        saved: async result => {
          const done = result === 'shared' ? 'Backup shared.' : 'Backup download started.';
          try {
            await app.storage.recordBackupExport(Date.now());
            return `${done} Keep the file and its password together.`;
          } catch {
            return `${done} The backup date could not be recorded.`;
          }
        } });
    } });
}

function confirmBackup(snapshot, legacy = false) {
  const sections = Object.entries(backupSections).filter(([key]) =>
    Object.hasOwn(snapshot, key === 'profile' ? 'date' : key));
  return { title: 'Restore backup?', confirm: 'Restore backup', danger: true,
    body: `<p>This replaces the following data on this device with the contents of the backup.</p>
      <ul class="reading-list">${sections.map(([key, label]) =>
        `<li>${legacy && key === 'profile' ? 'Sobriety date, sponsor contact, preferences and favorites' : label}</li>`).join('')}</ul>
      ${lockedField()}`,
    submit: async data => {
      await checkLockedField(data);
      await app.storage.replace(snapshot);
      setPreferences();
      announce('Backup restored.');
      keepData();
    } };
}

function setup() {
  const { date, preferences } = app.storage.state;
  openDialog({ title: `Set up ${config.name}`, confirm: 'Save preferences', cancel: 'Close',
    body: `<p>Choose how you’d like the app to feel. You can change these settings anytime.</p>
      ${dateField(date, true)}
      ${preferenceField('theme', 'Theme', preferences.theme)}
      ${preferenceField('language', 'Prayer language', preferences.language)}`,
    submit: async data => {
      await app.storage.update({ date: data.get('date') || undefined,
        preferences: { theme: data.get('theme'), language: data.get('language'), onboarding: true } });
      setPreferences();
      announce('Setup saved.');
      if (data.get('date')) keepData();
    } });
}

function editDate() {
  const { date } = app.storage.state;
  openDialog({ title: date ? 'Edit sobriety date' : 'Set sobriety date', confirm: 'Save date',
    body: dateField(date),
    submit: async data => {
      await app.storage.update({ date: data.get('date') });
      announce('Sobriety date saved.');
      keepData();
    } });
}

function startAgain(trigger) {
  const { date, history } = app.storage.state;
  if (!date) return editDate();
  const current = today();
  openDialog({ title: 'Start again', origin: trigger, confirm: 'Save new start date',
    body: `<p>Starting again takes courage. The time you had still counts, and what you learned stays with you.</p>
      <label class="field"><span>New start date</span><input type="date" name="date" value="${current}" min="${escape(date)}" max="${current}" required data-initial-focus></label>
      <label class="check-field"><input type="checkbox" name="keep" checked> Keep my time since ${escape(formatDate(date))} in my journey</label>
      <p class="muted">Today may be a good day to call your sponsor or someone on your phone list.</p>`,
    submit: async data => {
      const next = String(data.get('date'));
      if (!next || next < date || next > today()) throw new Error(`Choose a date from ${formatDate(date)} to today.`);
      const keep = Boolean(data.get('keep')) && next > date;
      await app.storage.update({ date: next, history: keep ? [{ start: date, end: next }, ...history].slice(0, 100) : undefined });
      announce('Your new start date is saved. One day at a time.');
    } });
}

function addPeriod(trigger) {
  const current = today();
  openDialog({ title: 'Add earlier sober time', origin: trigger, confirm: 'Add to journey',
    body: `<p>Record a time you were sober before your current date. It’s added to your total.</p>
      <label class="field"><span>Started</span><input type="date" name="start" max="${escape(app.storage.state.date ?? current)}" required data-initial-focus></label>
      <label class="field"><span>Ended</span><input type="date" name="end" max="${escape(app.storage.state.date ?? current)}" required></label>`,
    submit: async data => {
      const start = String(data.get('start'));
      const end = String(data.get('end'));
      const { history, date } = app.storage.state;
      const problem = periodProblem({ start, end }, history, date);
      if (problem) throw new Error(problem);
      if (history.length >= 100) throw new Error('Your journey can hold up to 100 earlier periods.');
      await app.storage.update({ history: [...history, { start, end }] });
      announce('Earlier time added to your journey.');
    } });
}

function editPerson(trigger) {
  const { phoneList } = app.storage.state;
  const person = phoneList.find(item => item.id === trigger.dataset.id);
  openDialog({ title: person ? `Edit ${person.name}` : 'Add to your phone list', origin: trigger, confirm: 'Save',
    body: `<p>This stays on this device. You can include it in an encrypted backup.</p>
      <label class="field"><span>Name</span><input name="name" maxlength="${limits.name}" autocomplete="off" required value="${escape(person?.name ?? '')}" data-initial-focus></label>
      <label class="field"><span>Phone number</span><input name="phone" type="tel" inputmode="tel" maxlength="${limits.phone}" autocomplete="off" required value="${escape(person?.phone ?? '')}"></label>
      <label class="field"><span>How you know them</span><input name="role" maxlength="${limits.role}" autocomplete="off" placeholder="Optional, such as Home group" value="${escape(person?.role ?? '')}"></label>`,
    submit: async data => {
      const next = { id: person?.id ?? crypto.randomUUID(), name: String(data.get('name')).trim(),
        phone: String(data.get('phone')).trim(), role: String(data.get('role')).trim() };
      if (!next.name) throw new Error('Enter a name.');
      const list = person ? phoneList.map(item => item.id === person.id ? next : item) : [...phoneList, next];
      if (list.length > limits.phoneList) throw new Error(`Your phone list can hold up to ${limits.phoneList} people.`);
      await app.storage.update({ phoneList: list });
      announce(`${next.name} saved.`);
      keepData();
    } });
}

function gratitudeMessage(form) {
  const items = new FormData(form).getAll('gratitude').map(item => String(item).trim()).filter(Boolean);
  if (!items.length) return '';
  return `Today I’m grateful for:\n${items.map((item, index) => `${index + 1}. ${item}`).join('\n')}`;
}

// Prepares a text to the sponsor or anyone on the phone list. Nothing leaves the device until a button is chosen.
function sendGratitude(trigger) {
  const message = gratitudeMessage(trigger.form ?? main.querySelector('#journal-form'));
  if (!message) {
    announce('Write at least one gratitude first.');
    return;
  }
  const { sponsor, backupContact, phoneList } = app.storage.state;
  const people = [sponsor && { name: sponsor.name || 'your sponsor', phone: sponsor.phone },
    backupContact && { name: backupContact.name || 'your backup contact', phone: backupContact.phone }, ...phoneList].filter(Boolean);
  openDialog({ title: 'Send your gratitude list', origin: trigger, cancel: 'Done',
    body: `<label class="field"><span>Message</span><textarea name="gratitude-message" rows="6" maxlength="1200" data-initial-focus>${escape(message)}</textarea></label>
      ${people.length ? `<div class="actions gratitude-recipients">${people.map(person =>
        `<a class="button secondary" href="${escape(smsHref(person.phone, message))}" data-sms="${escape(person.phone)}">${icon('message')} Text ${escape(person.name)}</a>`).join('')}</div>` :
        '<p class="muted">Add your sponsor in Settings to text them in one tap.</p>'}
      <div class="actions">${navigator.share ? `<button class="button secondary" type="button" data-action="share-gratitude">${icon('share')} Share</button>` : ''}
        <button class="button quiet" type="button" data-action="copy-gratitude">${icon('copy')} Copy</button></div>
      <p class="muted gratitude-status" role="status"></p>` });
}

dialog.addEventListener('input', event => {
  if (event.target.name !== 'gratitude-message') return;
  const body = event.target.value;
  dialog.querySelectorAll('[data-sms]').forEach(link => { link.href = smsHref(link.dataset.sms, body); });
});

function setLock(trigger) {
  openDialog({ title: 'Set a passcode', origin: trigger, confirm: 'Set passcode',
    body: `<p>Your journal and Step Four inventory will ask for this passcode when ${escape(config.name)} opens and after a minute in the background.</p>
      ${passcodeField('passcode', 'New passcode', { initial: true, create: true })}
      ${passcodeField('confirm-passcode', 'Confirm passcode', { create: true })}
      <p class="muted">There’s no way to recover a forgotten passcode. Clearing personal data removes it along with your data.</p>`,
    submit: async data => {
      const passcode = String(data.get('passcode'));
      checkPasscodeFormat(passcode);
      if (passcode !== data.get('confirm-passcode')) throw new Error('The passcodes do not match.');
      await app.storage.setLock(await createLock(passcode));
      app.unlocked = true;
      announce('Passcode set.');
    } });
}

function changeLock(trigger) {
  openDialog({ title: 'Change passcode', origin: trigger, confirm: 'Change passcode',
    body: `${passcodeField('current', 'Current passcode', { initial: true })}
      ${passcodeField('passcode', 'New passcode', { create: true })}
      ${passcodeField('confirm-passcode', 'Confirm new passcode', { create: true })}`,
    submit: async data => {
      const passcode = String(data.get('passcode'));
      checkPasscodeFormat(passcode);
      if (passcode !== data.get('confirm-passcode')) throw new Error('The new passcodes do not match.');
      const current = String(data.get('current'));
      await verifyPasscode(current);
      // With encryption on, the same data key is rewrapped with the new passcode.
      // Both are prepared first, then saved together.
      const { vault } = app.storage.state;
      const nextVault = vault ? await rewrapVault(vault, current, passcode) : null;
      await app.storage.changePasscode(await createLock(passcode), nextVault);
      announce('Passcode changed.');
    } });
}

function removeLock(trigger) {
  openDialog({ title: 'Remove passcode?', origin: trigger, confirm: 'Remove passcode', danger: true,
    body: `<p>Your private writing will open without a passcode.${app.storage.state.vault ? ' Encryption will be turned off first.' : ''}</p>
      ${passcodeField('current', 'Current passcode', { initial: true })}`,
    submit: async data => {
      await verifyPasscode(data.get('current'));
      await flushDrafts();
      if (app.storage.state.vault) await app.storage.disableVault();
      await app.storage.setLock(null);
      announce('Passcode removed.');
    } });
}

function enableVault(trigger) {
  openDialog({ title: 'Encrypt your writing', origin: trigger, confirm: 'Encrypt', danger: true,
    body: `<p>Your journal, check-ins, Step Four inventory and amends list will be encrypted on this device with your passcode.</p>
      <p><strong>If you forget your passcode, encrypted writing can’t be recovered</strong>, even by clearing data. Keep an encrypted backup with its own password.</p>
      ${passcodeField('current', 'Passcode', { initial: true })}`,
    submit: async data => {
      const passcode = String(data.get('current'));
      await verifyPasscode(passcode);
      await flushDrafts();
      const { record, key } = await createVault(passcode);
      await app.storage.enableVault(record, key);
      announce('Your writing is now encrypted.');
    } });
}

function disableVault(trigger) {
  openDialog({ title: 'Turn off encryption?', origin: trigger, confirm: 'Turn off encryption', danger: true,
    body: `<p>Your writing will be stored without encryption. The passcode will still hide it from view.</p>
      ${passcodeField('current', 'Passcode', { initial: true })}`,
    submit: async data => {
      await verifyPasscode(data.get('current'));
      await flushDrafts();
      await app.storage.disableVault();
      announce('Encryption turned off.');
    } });
}

// Hides private pages and forgets the encryption key until the passcode is entered again.
async function lockApp() {
  await flushDrafts();
  app.unlocked = false;
  app.storage.lockVault();
}

function editHomeGroup(trigger) {
  openDialog({ title: 'Home group', origin: trigger, confirm: 'Save',
    body: `<label class="field"><span>Meeting name</span><input name="name" maxlength="${limits.meetingName}" autocomplete="off"
      value="${escape(app.storage.state.homeGroup ?? '')}" placeholder="Leave blank to clear" data-initial-focus></label>`,
    submit: async data => {
      const name = String(data.get('name')).trim();
      await app.storage.update({ homeGroup: name || null });
      announce(name ? 'Home group saved.' : 'Home group cleared.');
    } });
}

function startMeetingGoal(trigger) {
  const current = today();
  openDialog({ title: 'Start 90 in 90', origin: trigger, confirm: 'Start',
    body: `<p>Count meetings for 90 days from your start date. Meetings you’ve already logged since then are included.</p>
      <label class="field"><span>Start date</span><input type="date" name="start" value="${current}" max="${current}" required data-initial-focus></label>`,
    submit: async data => {
      const start = String(data.get('start'));
      if (!start || start > today()) throw new Error('Choose today or an earlier date.');
      await app.storage.update({ meetingGoal: { start } });
      announce('90 in 90 started. Keep coming back.');
      keepData();
    } });
}

function meetingReminder(trigger) {
  openDialog({ title: 'Add a weekly meeting', origin: trigger, confirm: 'Create calendar file',
    body: `<p>Your calendar will remind you 30 minutes before, every week.</p>
      <label class="field"><span>Meeting</span><input name="name" maxlength="${limits.meetingName}" autocomplete="off" required
        value="${escape(app.storage.state.homeGroup ?? '')}" data-initial-focus></label>
      <div class="preferences-grid"><label class="field"><span>Day</span><select name="weekday">${weekdayOptions()}</select></label>
      <label class="field"><span>Time</span><input type="time" name="time" value="19:00" required></label></div>`,
    submit: async data => {
      const name = String(data.get('name')).trim();
      const calendar = meetingCalendar({ name, weekday: Number(data.get('weekday')), time: String(data.get('time')) });
      const file = new File([calendar], `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'meeting'}.ics`, { type: 'text/calendar' });
      return fileReady({ title: 'Calendar file ready', file,
        intro: 'Open the file to add the meeting to your calendar. On iPhone, open it from Safari or Files.',
        saved: async result => result === 'shared' ? 'Calendar file shared.' : 'Calendar file download started. Open it to add the meeting.' });
    } });
}

function confirmDelete({ trigger, title, body, run, message, after }) {
  openDialog({ title, origin: trigger, confirm: 'Delete', danger: true, body: `<p>${escape(body)}</p>`,
    submit: async () => {
      await run();
      announce(message);
      after?.();
    } });
}

function reminders(trigger) {
  openDialog({ title: 'Add reminders to your calendar', origin: trigger, confirm: 'Create calendar file',
    body: `<p>Your calendar app will remind you each day. Nothing personal goes into the file, and you can delete the events from your calendar anytime.</p>
      <fieldset class="reminder-choices"><legend>Daily reminders</legend>${reminderFields()}</fieldset>`,
    submit: async data => {
      const choices = data.getAll('kind').map(kind => ({ kind, time: String(data.get(`${kind}-time`)) }));
      const calendar = reminderCalendar(choices);
      const file = new File([calendar], `${config.name.toLowerCase()}-reminders.ics`, { type: 'text/calendar' });
      return fileReady({ title: 'Calendar file ready', file,
        intro: 'Open the file to add the reminders. On iPhone, open it from Safari or Files and choose Add All.',
        saved: async result => result === 'shared' ? 'Calendar file shared.' : 'Calendar file download started. Open it to add the reminders.' });
    } });
}

async function clipboard(value, label, origin, status, fallback) {
  try {
    await navigator.clipboard.writeText(value);
    if (status) status.textContent = label;
    else announce(label);
  } catch {
    // Inside a dialog, reveal a field to copy from instead of replacing the dialog.
    if (fallback?.isConnected) {
      fallback.closest('[hidden]')?.removeAttribute('hidden');
      fallback.focus();
      fallback.select();
      if (status) status.textContent = 'Select and copy the link.';
      return;
    }
    openDialog({ title: 'Copy manually', cancel: 'Done', origin,
      body: `<p>Select and copy the text below.</p><label class="field"><span>Text to copy</span>
        <textarea data-initial-focus rows="5" readonly>${escape(value)}</textarea></label>` });
    dialog.querySelector('textarea').select();
  }
}

async function share(origin, data) {
  if (navigator.share) {
    try {
      await navigator.share(data);
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  await clipboard(data.url, 'Link copied.', origin);
}

// Drafts save shortly after typing stops, and immediately before navigation or when the app is hidden.
function queueDraft(form, run) {
  clearTimeout(draftTimers.get(form)?.timer);
  draftTimers.set(form, { run, timer: setTimeout(() => {
    draftTimers.delete(form);
    run();
  }, DRAFT_DELAY) });
}

function cancelDraft(form) {
  if (!form) return;
  clearTimeout(draftTimers.get(form)?.timer);
  draftTimers.delete(form);
}

function flushDrafts() {
  for (const [form, { run, timer }] of draftTimers) {
    clearTimeout(timer);
    draftTimers.delete(form);
    run();
  }
  return Promise.allSettled([pendingJournalDraft, pendingInventoryDraft]);
}

const actions = {
  setup,
  'skip-setup': async () => {
    await app.storage.update({ preferences: { onboarding: true } });
    announce('Setup skipped. Preferences are available in Settings.');
    render();
    main.focus({ preventScroll: true });
  },
  'edit-date': editDate,
  'discard-journal-draft': trigger => openDialog({
    title: 'Discard this draft?', body: '<p>This removes your unfinished changes. Any saved entry for this day stays in your journal.</p>',
    origin: trigger, confirm: 'Discard draft', danger: true, submit: async () => {
      cancelDraft(trigger.form);
      await pendingJournalDraft?.catch(() => {});
      await app.storage.discardJournalDraft(trigger.dataset.id);
      announce('Journal draft discarded.');
    },
  }),
  'delete-entry': trigger => openDialog({
    title: 'Delete this entry?', body: '<p>This journal entry will be removed from this device. This can’t be undone unless you have a backup.</p>',
    origin: trigger, confirm: 'Delete entry', danger: true, submit: async () => {
      cancelDraft(trigger.form);
      await pendingJournalDraft?.catch(() => {});
      await app.storage.deleteEntry(trigger.dataset.id);
      announce('Journal entry deleted.');
      if (location.hash !== '#/journal') location.hash = '#/journal';
    },
  }),
  'delete-inventory-entry': trigger => {
    const entry = app.storage.state.inventory.find(item => item.id === trigger.dataset.id);
    if (!entry) return;
    openDialog({ title: 'Delete this inventory entry?', body: '<p>This removes the entry from this browser.</p>',
      origin: trigger, confirm: 'Delete entry', danger: true, submit: async () => {
        cancelDraft(trigger.form);
        await pendingInventoryDraft?.catch(() => {});
        await app.storage.deleteInventoryEntry(entry.id);
        announce('Inventory entry deleted.');
        location.hash = `${inventoryRoute}/${entry.worksheet}`;
      } });
  },
  'discard-inventory-draft': trigger => {
    const { draftId, worksheet, entryId } = trigger.form.dataset;
    openDialog({ title: 'Discard this Step Four draft?', origin: trigger, confirm: 'Discard draft', danger: true,
      body: '<p>This removes your unfinished changes. Any saved inventory entry stays on this device.</p>',
      submit: async () => {
        cancelDraft(trigger.form);
        await pendingInventoryDraft?.catch(() => {});
        await app.storage.discardInventoryDraft(draftId);
        if (!app.storage.state.inventory.some(entry => entry.id === entryId)) location.hash = `${inventoryRoute}/${worksheet}`;
        announce('Step Four draft discarded.');
      } });
  },
  'pin-step-work': async trigger => {
    const { key } = trigger.dataset;
    const { preferences } = app.storage.state;
    const pinned = preferences.shortcut === 'step-work' && preferences.stepBookmark === key;
    await app.storage.update({ preferences: { shortcut: pinned ? 'none' : 'step-work', stepBookmark: pinned ? null : key } });
    trigger.setAttribute('aria-pressed', String(!pinned));
    announce(pinned ? 'Step work shortcut removed.' : 'Step work pinned to Today.');
  },
  'edit-sponsor': trigger => editContact(trigger, 'sponsor', 'Sponsor contact'),
  'remove-sponsor': trigger => removeContact(trigger, 'sponsor', 'Sponsor contact'),
  'edit-backup-contact': trigger => editContact(trigger, 'backupContact', 'Backup contact'),
  'remove-backup-contact': trigger => removeContact(trigger, 'backupContact', 'Backup contact'),
  'reset-date': () => openDialog({
    title: 'Remove sobriety date?', body: '<p>The current date will be removed, and it won’t be added to your journey. To keep this time, choose Start again instead.</p>',
    confirm: 'Remove date', danger: true, submit: async () => {
      await app.storage.update({ date: null });
      announce('Sobriety date removed.');
    },
  }),
  'start-again': startAgain,
  'add-period': addPeriod,
  'remove-period': trigger => {
    const index = Number(trigger.dataset.index);
    const period = app.storage.state.history[index];
    if (!period) return;
    openDialog({ title: 'Remove this period?', origin: trigger, confirm: 'Remove', danger: true,
      body: `<p>${escape(formatDate(period.start))} – ${escape(formatDate(period.end))} will be removed from your journey.</p>`,
      submit: async () => {
        // Match by dates. Another tab may have reloaded the history since the dialog opened.
        const { history } = app.storage.state;
        const remaining = history.filter(item => item.start !== period.start || item.end !== period.end);
        if (remaining.length === history.length) {
          announce('That period was already removed.');
          return;
        }
        await app.storage.update({ history: remaining });
        announce('Period removed.');
      } });
  },
  'edit-person': editPerson,
  'remove-person': trigger => {
    const person = app.storage.state.phoneList.find(item => item.id === trigger.dataset.id);
    if (!person) return;
    openDialog({ title: `Remove ${person.name}?`, origin: trigger, confirm: 'Remove', danger: true,
      body: '<p>Their name and number will be removed from this device.</p>',
      submit: async () => {
        await app.storage.update({ phoneList: app.storage.state.phoneList.filter(item => item.id !== person.id) });
        announce(`${person.name} removed.`);
      } });
  },
  'send-gratitude': sendGratitude,
  'share-gratitude': async () => {
    const text = dialog.querySelector('[name="gratitude-message"]')?.value ?? '';
    try { await navigator.share({ text }); } catch { /* Cancelled or unavailable. */ }
  },
  'copy-gratitude': () => clipboard(dialog.querySelector('[name="gratitude-message"]')?.value ?? '', 'Message copied.',
    dialogOrigin, dialog.querySelector('.gratitude-status'), dialog.querySelector('[name="gratitude-message"]')),
  favorite: async trigger => {
    const id = trigger.dataset.key;
    await app.storage.toggle(id);
    const saved = app.storage.state.favorites.includes(id);
    if (trigger.dataset.key === id) trigger.setAttribute('aria-pressed', String(saved));
    if (id.startsWith('meeting-spark/topic/')) announce(saved ? 'Topic saved.' : 'Topic removed from saved topics.');
    else announce(saved ? 'Added to favorites.' : 'Removed from favorites.');
  },
  share: trigger => share(trigger, { title: trigger.dataset.shareTitle ?? app.page.shareTitle,
    url: shareURL(trigger.dataset.shareRoute ?? location.hash.slice(1)) }),
  'share-app': trigger => share(trigger, { title: config.shareTitle, url: config.deployment }),
  'share-qr': origin => openDialog({ title: `Share ${config.name} by QR code`, origin, cancel: 'Done',
    body: `<div class="share-qr">
      <p>Scan with your phone camera to open ${escape(config.name)}.</p>
      <img src="./assets/images/newleaf-qr.png" alt="QR code for ${escape(config.deployment)}" width="1024" height="1024">
      <button class="button secondary" type="button" data-action="copy-qr-link">${icon('copy')} Copy link</button>
      <label class="field share-qr-link" hidden><span>Link</span><input readonly value="${escape(config.deployment)}"></label>
      <p class="share-qr-status muted" role="status"></p>
    </div>` }),
  'copy-qr-link': () => clipboard(config.deployment, 'Link copied.', dialogOrigin, dialog.querySelector('.share-qr-status'),
    dialog.querySelector('.share-qr-link input')),
  'copy-prayer': trigger => clipboard(app.page.copyText, 'Text copied.', trigger),
  print: () => window.print(),
  'dismiss-dialog': () => dialog.close(),
  'choose-import': () => byId('import-file').click(),
  export: exportBackup,
  'save-file': async trigger => {
    const pendingFile = app.pendingFile;
    if (!pendingFile) return;
    const status = dialog.querySelector('.file-status');
    const result = await saveFile(pendingFile.file, { share: trigger.dataset.share === 'true' || homeScreenApp() });
    if (result === 'cancelled') return;
    const message = await pendingFile.saved(result);
    if (status?.isConnected) status.textContent = message;
    else announce(message);
  },
  'snooze-backup': async () => {
    await app.storage.snoozeBackupReminder(Date.now() + 14 * 86_400_000);
    announce('We’ll remind you again in two weeks.');
    render();
  },
  'persist-storage': async () => {
    app.persistence = await storagePersistence(true);
    announce(app.persistence === 'persisted' ? 'This browser will keep Newleaf’s data.' :
      'This browser didn’t agree to keep the data. Install the app and keep a recent backup.');
    render();
  },
  reminders,
  'set-lock': setLock,
  'change-lock': changeLock,
  'remove-lock': removeLock,
  'lock-now': async () => {
    await lockApp();
    announce('Locked.');
    render({ chrome: true });
  },
  'enable-vault': enableVault,
  'disable-vault': disableVault,
  'edit-home-group': editHomeGroup,
  'start-meeting-goal': startMeetingGoal,
  'stop-meeting-goal': trigger => openDialog({ title: 'Stop tracking 90 in 90?', origin: trigger, confirm: 'Stop',
    body: '<p>Your meeting log stays. Only the 90-day count is cleared.</p>', submit: async () => {
      await app.storage.update({ meetingGoal: null });
      announce('90 in 90 cleared.');
    } }),
  'meeting-reminder': meetingReminder,
  'delete-meeting': trigger => {
    const meeting = app.storage.state.meetings.find(item => item.id === trigger.dataset.id);
    if (meeting) confirmDelete({ trigger, title: 'Remove this meeting?', body: `${meeting.name} on ${formatDate(meeting.date)} will be removed from your log.`,
      run: () => app.storage.deleteMeeting(meeting.id), message: 'Meeting removed.' });
  },
  'delete-checkin': trigger => confirmDelete({ trigger, title: 'Delete this check-in?', body: 'This check-in will be removed from this device.',
    run: () => app.storage.deleteCheckin(trigger.dataset.id), message: 'Check-in deleted.',
    after: () => { if (location.hash !== '#/check-in') location.hash = '#/check-in'; } }),
  'delete-amend': trigger => confirmDelete({ trigger, title: 'Delete this entry?', body: 'This person will be removed from your amends list.',
    run: () => app.storage.deleteAmend(trigger.dataset.id), message: 'Entry deleted.', after: () => { location.hash = amendsRoute; } }),
  'add-amend-suggestion': trigger => {
    prefillAmendName(trigger.dataset.name ?? '');
    location.hash = `${amendsRoute}/new`;
  },
  'clear-data': () => openDialog({
    title: 'Clear personal data?', body: '<p>This removes your sobriety date and history, contacts and phone list, journal, check-ins, meeting log, Step Four inventory, amends list, all drafts, preferences, favorites, passcode, encryption and backup export date. You can save an encrypted backup first.</p>',
    confirm: 'Clear data', danger: true, submit: async () => {
      for (const form of draftTimers.keys()) cancelDraft(form);
      await Promise.allSettled([pendingJournalDraft, pendingInventoryDraft]);
      await app.storage.replace();
      setPreferences();
      app.unlocked = false;
      Object.assign(filters, { query: '', category: '', favorites: false });
      Object.assign(journalFilters, newJournalFilters());
      announce('Personal data cleared.');
    },
  }),
  install: async () => {
    const prompt = app.installPrompt;
    if (!prompt) return;
    app.installPrompt = null;
    await prompt.prompt();
    render();
  },
  reload: async () => {
    await flushDrafts();
    location.reload();
  },
  update: async () => {
    const worker = app.update;
    if (!worker) return;
    await flushDrafts();
    let reloadReady;
    const ready = new Promise(resolve => { reloadReady = resolve; });
    const changed = () => reloadReady(true);
    navigator.serviceWorker.addEventListener('controllerchange', changed, { once: true });
    const timer = setTimeout(() => reloadReady(false), 5000);
    worker.postMessage({ type: 'SKIP_WAITING' });
    const active = await ready;
    clearTimeout(timer);
    navigator.serviceWorker.removeEventListener('controllerchange', changed);
    if (active || worker.state === 'activated') location.reload();
    else announce('The update is still preparing. Try again in a moment.');
  },
};

document.addEventListener('click', async event => {
  if (event.target.closest('.skip')) {
    event.preventDefault();
    main.focus();
    return;
  }
  const trigger = event.target.closest('[data-action]');
  const action = trigger?.dataset.action;
  if (!action || !Object.hasOwn(actions, action) || pending.has(trigger)) return;
  pending.add(trigger);
  try { await actions[action](trigger); }
  catch (error) { announce(error?.message || 'Something went wrong. Try again.'); }
  finally { pending.delete(trigger); }
});

main.addEventListener('submit', async event => {
  const form = event.target;
  if (form.id === 'unlock-form') {
    event.preventDefault();
    if (pending.has(form)) return;
    pending.add(form);
    const status = form.querySelector('[data-lock-status]');
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      await verifyPasscode(new FormData(form).get('passcode'));
      render({ navigate: true });
    } catch (error) {
      status.textContent = error.message;
      const field = form.querySelector('[name="passcode"]');
      field.value = '';
      field.focus();
    } finally {
      button.disabled = false;
      pending.delete(form);
    }
    return;
  }
  if (['checkin-form', 'meeting-form', 'amend-form'].includes(form.id)) {
    event.preventDefault();
    if (pending.has(form)) return;
    const status = form.querySelector('[role="alert"]');
    status.textContent = '';
    pending.add(form);
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      if (form.id === 'checkin-form') {
        const checkin = readCheckin(form);
        if (!checkin.mood) throw new Error('Choose how you’re feeling.');
        await app.storage.saveCheckin(checkin);
        announce(checkin.craving >= 7 ? 'Check-in saved. You don’t have to face this craving alone.' : 'Check-in saved.');
        if (form.isConnected) {
          render();
          // Keep focus on the result instead of dropping it to the top of the page.
          main.querySelector('#checkin-support, #checkin-summary-title')?.focus({ preventScroll: false });
        }
      } else if (form.id === 'meeting-form') {
        const meeting = readMeeting(form);
        if (!meeting.name) throw new Error('Enter the meeting name.');
        if (!meeting.date || meeting.date > today()) throw new Error('Choose today or an earlier date.');
        await app.storage.saveMeeting(meeting);
        announce(`${meeting.name} logged.`);
        if (form.isConnected) {
          render();
          main.querySelector('#meeting-form [name="name"]')?.focus({ preventScroll: true });
        }
      } else {
        const amend = readAmend(form);
        if (!amend.name) throw new Error('Enter a name.');
        await app.storage.saveAmend(amend);
        prefillAmendName('');
        announce('Amends list saved.');
        location.hash = amendsRoute;
      }
      keepData();
    } catch (error) {
      if (form.isConnected) status.textContent = error?.message || 'This could not be saved.';
    } finally {
      submit.disabled = false;
      pending.delete(form);
    }
    return;
  }
  if (form.id === 'inventory-form') {
    event.preventDefault();
    if (pending.has(form)) return;
    cancelDraft(form);
    const status = form.querySelector('[data-inventory-status]');
    const { entryId } = form.dataset;
    const { id: draftId, worksheet, answers, date, updated } = readInventoryDraft(form);
    if (!answers.some(answer => answer.trim())) {
      status.textContent = 'Answer at least one prompt before saving.';
      return;
    }
    pending.add(form);
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    const fields = form.querySelectorAll('textarea');
    fields.forEach(field => { field.readOnly = true; });
    try {
      const id = entryId || crypto.randomUUID();
      await app.storage.saveInventoryEntry({ id, worksheet, answers, date, updated }, draftId);
      keepData();
      if (form.isConnected) location.hash = `${inventoryRoute}/${worksheet}`;
    } catch (error) {
      status.textContent = error.message || 'The inventory entry could not be saved.';
    } finally {
      submit.disabled = false;
      fields.forEach(field => { field.readOnly = false; });
      pending.delete(form);
    }
    return;
  }
  if (form.id !== 'journal-form') return;
  event.preventDefault();
  if (pending.has(form)) return;
  const entry = readEntry(form);
  if (!entry.reflection && !entry.gratitude.some(Boolean)) {
    announce('Write a gratitude or a few lines before saving.');
    return;
  }
  cancelDraft(form);
  pending.add(form);
  try {
    await app.storage.saveEntry(entry);
    announce('Journal entry saved.');
    keepData();
    if (form.isConnected) render();
  } catch (error) {
    announce(error?.message || 'The entry could not be saved.');
  } finally { pending.delete(form); }
});

async function saveInventoryDraft(form) {
  if (pending.has(form)) return;
  const status = form.querySelector('[data-inventory-draft-status]');
  const request = app.storage.saveInventoryDraft(readInventoryDraft(form));
  pendingInventoryDraft = request;
  try {
    const kept = await request;
    if (pendingInventoryDraft !== request) return;
    const message = kept ? (app.storage.persistent ? 'Draft saved on this device.' : 'Draft kept for this visit.') : '';
    if (status.textContent !== message) status.textContent = message;
    form.querySelector('[data-action="discard-inventory-draft"]').hidden = !kept;
  } catch (error) {
    if (pendingInventoryDraft === request) status.textContent = error?.message?.includes('Reload') ? error.message :
      'Draft could not be saved. Try saving the entry before leaving.';
  } finally {
    if (pendingInventoryDraft === request) pendingInventoryDraft = null;
  }
}

async function saveJournalDraft(form) {
  if (pending.has(form)) return;
  const status = form.querySelector('[data-journal-draft-status]');
  const request = app.storage.saveJournalDraft(readEntry(form, false));
  pendingJournalDraft = request;
  try {
    const kept = await request;
    if (pendingJournalDraft !== request) return;
    const message = kept ? (app.storage.persistent ? 'Draft saved on this device.' : 'Draft kept for this visit.') : '';
    if (status.textContent !== message) status.textContent = message;
    form.querySelector('[data-action="discard-journal-draft"]').hidden = !kept;
  } catch (error) {
    if (pendingJournalDraft === request) status.textContent = error?.message?.includes('Reload') ? error.message :
      'Draft could not be saved. Try again before leaving.';
  } finally {
    if (pendingJournalDraft === request) pendingJournalDraft = null;
  }
}

// Moving between prompts saves the current prompt with the draft right away.
main.addEventListener('inventory-draft-change', event => {
  cancelDraft(event.target);
  saveInventoryDraft(event.target);
});
main.addEventListener('input', event => {
  const unsaved = event.target.closest('form');
  if (unsaved && UNDRAFTED_FORMS.includes(unsaved.id)) unsaved.dataset.dirty = '';
  if (event.target.name === 'prayer-search') {
    filters.query = event.target.value;
    renderPrayerResults(context());
    return;
  }
  const inventoryForm = event.target.closest('#inventory-form');
  if (inventoryForm) {
    inventoryForm.dataset.dirty = '';
    queueDraft(inventoryForm, () => saveInventoryDraft(inventoryForm));
    return;
  }
  const form = event.target.closest('#journal-form');
  if (!form || event.target.name === 'journal-date') return;
  queueDraft(form, () => saveJournalDraft(form));
});

main.addEventListener('change', async event => {
  const target = event.target;
  const { name, value, checked } = target;
  if (name === 'prayer-category' || name === 'prayer-favorites') {
    if (name === 'prayer-category') filters.category = value;
    else filters.favorites = checked;
    renderPrayerResults(context());
    return;
  }
  if (name === 'show-total-days') {
    try {
      await app.storage.update({ preferences: { showTotalDays: checked } });
      announce(checked ? 'Total days will show on Today.' : 'Total days hidden on Today.');
    } catch (error) {
      target.checked = !checked;
      announce(error?.message || 'The change could not be saved.');
    }
    return;
  }
  if (name === 'journal-date') {
    if (value && value <= today()) location.hash = `#/journal/${value}`;
    return;
  }
  try {
    if (target.id === 'import-file' && target.files[0]) {
      const origin = main.querySelector('[data-action="choose-import"]');
      const file = target.files[0];
      target.value = '';
      const { snapshot, encrypted } = await readBackup(file);
      if (!target.isConnected || dialog.open) return;
      if (snapshot) openDialog({ ...confirmBackup(snapshot, true), origin });
      else if (!canEncrypt) announce('Open Newleaf over HTTPS to use encrypted backups.');
      else openDialog({ title: 'Unlock encrypted backup', confirm: 'Unlock backup', origin,
        body: `<label class="field"><span>Backup password</span>
          <input name="password" type="password" autocomplete="off" maxlength="${maxPassphrase}" required data-initial-focus></label>`,
        submit: async data => confirmBackup(await unlockBackup(encrypted, data.get('password'))) });
    } else if (name === 'prayer-language' || target.closest('#preference-form, #shortcut-form')) {
      const key = name === 'prayer-language' ? 'language' : name;
      await app.storage.update({ preferences: { [key]: value } });
      setPreferences();
      if (name === 'prayer-language') {
        if (target.isConnected) {
          render();
          byId('status').textContent = value === 'modern' ? 'Modern language selected.' : 'Original selected.';
        }
      } else announce('Preference saved.');
    }
  } catch (error) {
    render();
    announce(error?.message || 'The change could not be saved.');
  }
});

// Print every collapsed section the page marks as printable, then restore it.
let printOpened = [];
window.addEventListener('beforeprint', () => {
  printOpened = [...main.querySelectorAll('details[data-print-open]:not([open])')];
  printOpened.forEach(item => { item.open = true; });
});
window.addEventListener('afterprint', () => {
  printOpened.forEach(item => { item.open = false; });
  printOpened = [];
});

let lastRoute;
window.addEventListener('hashchange', async () => {
  if (dialog.open && !dialog.dataset.busy) dialog.close();
  const next = route();
  await flushDrafts();
  if (next !== route()) return;
  if (lastRoute === 'prayers' || lastRoute?.startsWith('prayers/')) {
    if (next !== 'prayers' && !next.startsWith('prayers/')) Object.assign(filters, { query: '', category: '', favorites: false });
  }
  if (next !== 'journal' && !next.startsWith('journal/')) Object.assign(journalFilters, newJournalFilters());
  lastRoute = next;
  const go = () => render({ navigate: true });
  if (document.startViewTransition && !prefersReducedMotion() && !document.hidden) {
    document.startViewTransition(go).ready.catch(() => { /* A newer navigation replaced this transition. */ });
  } else go();
});

async function checkDay() {
  const date = today();
  const part = daypart();
  if (app.date !== date || app.daypart !== part) {
    app.date = date;
    app.daypart = part;
    if (['today', 'sobriety', 'settings'].includes(route().split('/')[0]) && !dialog.open && !editing()) render();
    const input = dialog.querySelector('[name="date"]');
    if (dialog.open && input) input.max = date;
  }
}

// Rereads storage only when another tab may have changed it.
async function syncFromOtherTabs() {
  if (!app.storage?.stale) return;
  try { await app.storage.refresh(); } catch { return; /* Preserve the last visible state. */ }
  setPreferences();
  if (isLocked() && protectedRoute(route()) && !main.querySelector('#unlock-form')) render({ chrome: true });
  else if (!dialog.open && !editing()) render({ chrome: true });
}

function checkForUpdate() {
  if (!app.registration || !navigator.onLine || Date.now() - lastUpdateCheck < UPDATE_CHECK_INTERVAL) return;
  lastUpdateCheck = Date.now();
  app.registration.update().catch(() => { /* Try again on a later visit. */ });
}

window.addEventListener('focus', () => {
  if (!app.storage) return;
  syncFromOtherTabs();
  checkDay();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    app.hiddenAt = Date.now();
    flushDrafts();
    return;
  }
  // Relock after a minute in the background.
  if (app.storage?.state.lock && app.unlocked && app.hiddenAt && Date.now() - app.hiddenAt > RELOCK_AFTER) {
    app.unlocked = false;
    app.storage.lockVault();
    if (protectedRoute(route())) {
      if (dialog.open && !dialog.dataset.busy) dialog.close();
      render({ chrome: true });
    }
  }
  app.hiddenAt = 0;
  checkDay();
  checkForUpdate();
});
window.addEventListener('pagehide', () => { flushDrafts(); });
window.addEventListener('online', () => {
  notices();
  checkForUpdate();
});
window.addEventListener('offline', notices);

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  app.installPrompt = event;
  if (route().startsWith('settings') && !dialog.open) render();
});
window.addEventListener('appinstalled', () => {
  app.installPrompt = null;
  if (route().startsWith('settings') && !dialog.open) render();
  announce(`${config.name} installed.`);
  keepData();
});

async function startWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    app.registration = registration;
    const showUpdate = () => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        app.update = registration.waiting;
        notices();
      }
    };
    function watchInstallation() {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed') showUpdate();
        if (worker.state === 'redundant' && !navigator.serviceWorker.controller) {
          app.pwaStatus = `Offline files could not be saved. Reopen ${config.name} online to try again.`;
          notices();
        }
      });
    }
    showUpdate();
    watchInstallation();
    registration.addEventListener('updatefound', watchInstallation);
  } catch {
    // Shown quietly in Settings instead of as a banner on every page.
    app.offlineUnavailable = true;
    if (route().startsWith('settings') && !dialog.open) render();
  }
}

const slowOpen = setTimeout(() => {
  const note = main.querySelector('p');
  if (main.hasAttribute('aria-busy') && note) note.textContent = 'Still opening your saved data…';
}, 3000);
try {
  [app.content, app.storage] = await Promise.all([loadContent(), openStorage({ onClose: () => {
    app.storageClosed = true;
    notices();
  } })]);
  clearTimeout(slowOpen);
  app.storage.onExternalChange(() => {
    if (!document.hidden) syncFromOtherTabs();
  });
  setPreferences();
  notices();
  lastRoute = route();
  render();
  setInterval(checkDay, 15000);
  startWorker();
  app.persistence = await storagePersistence(false);
  if (route().startsWith('settings') && !dialog.open) render();
} catch {
  clearTimeout(slowOpen);
  main.removeAttribute('aria-busy');
  renderChrome(null, '');
  main.innerHTML = `${heading({ title: `${config.name} could not open`, intro: 'Reconnect to the internet and try again. Your local data stays in this browser.' })}
    <a class="button" href="./">Try again ${icon('arrow')}</a>`;
}
