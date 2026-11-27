import { config, shareURL } from './config.js';
import { loadContent } from './core/content.js';
import { daypart, formatDate, today } from './core/dates.js';
import { canEncrypt, downloadBackup, maxPassphrase, minPassphrase, readBackup, unlockBackup } from './core/backup.js';
import { applyPreferences, backupSections, limits, makeBackupSections, openStorage } from './core/storage.js';
import { escape, heading, icon, prefersReducedMotion } from './core/ui.js';
import { navigation, registry } from './registry.js';
import { renderPrayerResults } from './modules/prayers.js';
import { preferenceField } from './modules/settings.js';
import { newJournalFilters, readEntry } from './modules/journal.js';
import { inventoryRoute, readInventoryDraft } from './modules/step-four.js';

const byId = id => document.getElementById(id);
const main = byId('main');
const dialog = byId('dialog');
const filters = { query: '', category: '', favorites: false };
const journalFilters = newJournalFilters();
const app = { content: null, storage: null, page: null, installPrompt: null, update: null, pwaStatus: '', offlineUnavailable: false, date: today(), daypart: daypart() };
let enterTimer;
const scheme = matchMedia('(prefers-color-scheme: dark)');
const pending = new WeakSet();
let toastTimer;
let dialogOrigin;
let dialogSubmit;
let pendingJournalDraft;
let pendingInventoryDraft;

function context(parts = []) {
  return { parts, registry, filters, journalFilters, content: app.content, state: app.storage.state, installable: Boolean(app.installPrompt),
    offlineUnavailable: app.offlineUnavailable };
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
  const brand = `<a class="wordmark" href="#/today" aria-label="${escape(config.name)} · Today">
    <span class="wordmark-icon"><img src="${escape(config.brandMark)}" alt="" width="192" height="192"></span>
    <strong>${escape(config.name)}</strong></a>`;
  byId('sidebar').innerHTML = `${brand}<nav aria-label="Main navigation">${navLinks(feature?.nav, current)}</nav>
    ${moment ? '' : `<a class="side-moment" href="#/moment">${icon('pause')} <span>I Need a Moment</span></a>`}
    <a href="#/privacy" class="side-note">${icon('lock')} <span>Private by design</span></a>`;
  byId('topbar').innerHTML = `${brand}<div class="top-actions">
    ${!moment && feature?.id !== 'today' ? `<a class="icon-button moment-shortcut" href="#/moment" aria-label="I Need a Moment" title="I Need a Moment">${icon('pause')}</a>` : ''}
    ${moment ? '' : `<a class="icon-button" href="#/settings" aria-label="Settings" title="Settings">${icon('settings')}</a>`}</div>`;
  byId('mobile-nav').innerHTML = navLinks(feature?.nav, current);
  document.body.classList.toggle('is-moment', moment);
}

function render({ navigate = false } = {}) {
  if (!app.content || !app.storage) return;
  const current = route();
  const [id, ...parts] = current.split('/');
  const feature = registry.find(item => item.id === id);
  const active = document.activeElement;
  const activeValue = active?.value;
  const activeName = active?.name;
  const activeAction = active?.dataset?.action;
  const show = feature?.render(context(parts)) ?? {
    title: 'Page unavailable',
    html: `${heading({ title: 'This page could not be found', intro: 'Use the navigation to find a prayer, reflection, or recovery resource.' })}
      <a class="button" href="#/today">Back to Today ${icon('arrow')}</a>`,
  };
  const preferenceDetails = [...main.querySelectorAll('details')].map(item => item.open);
  app.page = show;
  main.innerHTML = show.html;
  main.removeAttribute('aria-busy');
  show.mount?.(main, clipboard, app.storage, { navigate });
  if (navigate || !byId('sidebar').innerHTML) renderChrome(feature, current);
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

function notices() {
  const el = byId('notices');
  const messages = [
    app.storage && !app.storage.persistent ? '<p>Browser storage is unavailable. Changes will last until you close or reload this page.</p>' : '',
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
      render();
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

function exportBackup(origin) {
  openDialog({ title: 'Create an encrypted backup', origin, confirm: 'Download backup',
    body: `<p>Choose what to include. Keep the password somewhere safe. You’ll need it to restore this file.</p>
      <fieldset class="backup-sections"><legend>Include in this backup</legend>
      ${Object.entries(backupSections).map(([key, label]) =>
        `<label class="check-field"><input type="checkbox" name="section" value="${key}" checked> ${label}</label>`).join('')}
      </fieldset>
      <label class="field"><span>Backup password</span><input type="password" name="password" autocomplete="new-password" minlength="${minPassphrase}" maxlength="${maxPassphrase}" required data-initial-focus></label>
      <p class="muted">Use a password or passphrase with at least ${minPassphrase} characters.</p>
      <label class="field"><span>Confirm password</span><input type="password" name="confirm-password" autocomplete="new-password" minlength="${minPassphrase}" maxlength="${maxPassphrase}" required></label>`,
    submit: async data => {
      const sections = data.getAll('section');
      const password = data.get('password');
      if (!sections.length) throw new Error('Choose at least one section to back up.');
      if (password !== data.get('confirm-password')) throw new Error('The passwords do not match.');
      await app.storage.refresh();
      await downloadBackup(makeBackupSections(app.storage.state, sections), password);
      try {
        await app.storage.recordBackupExport(Date.now());
        announce('Backup export started. Check your downloads for the file.');
      } catch {
        announce('Backup export started. The export date could not be saved.');
      }
    } });
}

function confirmBackup(snapshot, legacy = false) {
  const sections = Object.entries(backupSections).filter(([key]) =>
    Object.hasOwn(snapshot, key === 'profile' ? 'date' : key));
  return { title: 'Restore backup?', confirm: 'Restore backup', danger: true,
    body: `<p>This replaces the following data on this device with the contents of the backup.</p>
      <ul class="reading-list">${sections.map(([key, label]) =>
        `<li>${legacy && key === 'profile' ? 'Sobriety date, sponsor contact, preferences and favorites' : label}</li>`).join('')}</ul>`,
    submit: async () => {
      await app.storage.replace(snapshot);
      setPreferences();
      announce('Backup restored.');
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
    } });
}

function editDate() {
  const { date } = app.storage.state;
  openDialog({ title: date ? 'Edit sobriety date' : 'Set sobriety date', confirm: 'Save date',
    body: dateField(date),
    submit: async data => {
      await app.storage.update({ date: data.get('date') });
      announce('Sobriety date saved.');
    } });
}

async function clipboard(value, label, origin, status) {
  try {
    await navigator.clipboard.writeText(value);
    if (status) status.textContent = label;
    else announce(label);
  } catch {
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
      await app.storage.discardJournalDraft(trigger.dataset.id);
      announce('Journal draft discarded.');
    },
  }),
  'delete-entry': trigger => openDialog({
    title: 'Delete this entry?', body: '<p>This journal entry will be removed from this device. This can’t be undone unless you have a backup.</p>',
    origin: trigger, confirm: 'Delete entry', danger: true, submit: async () => {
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
        await app.storage.deleteInventoryEntry(entry.id);
        location.hash = `${inventoryRoute}/${entry.worksheet}`;
      } });
  },
  'discard-inventory-draft': trigger => {
    const { draftId, worksheet, entryId } = trigger.form.dataset;
    openDialog({ title: 'Discard this Step Four draft?', origin: trigger, confirm: 'Discard draft', danger: true,
      body: '<p>This removes your unfinished changes. Any saved inventory entry stays on this device.</p>',
      submit: async () => {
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
    title: 'Reset sobriety date?', body: '<p>The current date will be removed. Your journey continues, and you can add a new date whenever you’re ready.</p>',
    confirm: 'Reset date', danger: true, submit: async () => {
      await app.storage.update({ date: null });
      announce('Sobriety date reset.');
    },
  }),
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
  'share-app': trigger => share(trigger, { title: `${config.name} by ${config.organization}`, url: config.deployment }),
  'share-qr': origin => openDialog({ title: `Share ${config.name} by QR code`, origin, cancel: 'Done',
    body: `<div class="share-qr">
      <p>Scan with your phone camera to open ${escape(config.name)}.</p>
      <img src="./assets/images/newleaf-qr.png" alt="QR code for ${escape(config.deployment)}" width="1024" height="1024">
      <button class="button secondary" type="button" data-action="copy-qr-link">${icon('copy')} Copy link</button>
      <p class="share-qr-status muted" role="status"></p>
    </div>` }),
  'copy-qr-link': () => clipboard(config.deployment, 'Link copied.', dialogOrigin, dialog.querySelector('.share-qr-status')),
  'copy-prayer': trigger => clipboard(app.page.copyText, 'Text copied.', trigger),
  print: () => window.print(),
  'dismiss-dialog': () => dialog.close(),
  'choose-import': () => byId('import-file').click(),
  export: exportBackup,
  'clear-data': () => openDialog({
    title: 'Clear personal data?', body: '<p>This removes your sobriety date, recovery contacts, journal, Step Four inventory, all drafts, preferences, favorites and backup export date. You can save an encrypted backup first.</p>',
    confirm: 'Clear data', danger: true, submit: async () => {
      await app.storage.replace();
      setPreferences();
      Object.assign(filters, { query: '', category: '', favorites: false });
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
  update: async () => {
    const worker = app.update;
    if (!worker) return;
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
  if (form.id === 'inventory-form') {
    event.preventDefault();
    if (pending.has(form)) return;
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
  pending.add(form);
  try {
    await app.storage.saveEntry(entry);
    announce('Journal entry saved.');
    if (form.isConnected) render();
  } catch (error) {
    announce(error?.message || 'The entry could not be saved.');
  } finally { pending.delete(form); }
});

async function saveInventoryDraft(form) {
  if (pending.has(form)) return;
  form.dataset.dirty = '';
  const status = form.querySelector('[data-inventory-draft-status]');
  const request = app.storage.saveInventoryDraft(readInventoryDraft(form));
  pendingInventoryDraft = request;
  try {
    const kept = await request;
    if (pendingInventoryDraft !== request) return;
    const message = kept ? (app.storage.persistent ? 'Draft saved on this device.' : 'Draft kept for this visit.') : '';
    if (status.textContent !== message) status.textContent = message;
    form.querySelector('[data-action="discard-inventory-draft"]').hidden = !kept;
  } catch {
    if (pendingInventoryDraft === request) status.textContent = 'Draft could not be saved. Try saving the entry before leaving.';
  } finally {
    if (pendingInventoryDraft === request) pendingInventoryDraft = null;
  }
}

main.addEventListener('inventory-draft-change', event => saveInventoryDraft(event.target));
main.addEventListener('input', async event => {
  if (event.target.name === 'prayer-search') {
    filters.query = event.target.value;
    renderPrayerResults(context());
    return;
  }
  const inventoryForm = event.target.closest('#inventory-form');
  if (inventoryForm) return saveInventoryDraft(inventoryForm);
  const form = event.target.closest('#journal-form');
  if (!form || event.target.name === 'journal-date') return;
  const status = form.querySelector('[data-journal-draft-status]');
  const request = app.storage.saveJournalDraft(readEntry(form, false));
  pendingJournalDraft = request;
  try {
    const kept = await request;
    if (pendingJournalDraft !== request) return;
    const message = kept ? (app.storage.persistent ? 'Draft saved on this device.' : 'Draft kept for this visit.') : '';
    if (status.textContent !== message) status.textContent = message;
    form.querySelector('[data-action="discard-journal-draft"]').hidden = !kept;
  } catch {
    if (pendingJournalDraft === request) status.textContent = 'Draft could not be saved. Try again before leaving.';
  } finally {
    if (pendingJournalDraft === request) pendingJournalDraft = null;
  }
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

let lastRoute;
window.addEventListener('hashchange', async () => {
  if (dialog.open && !dialog.dataset.busy) dialog.close();
  const next = route();
  await Promise.allSettled([pendingJournalDraft, pendingInventoryDraft]);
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
    if (['today', 'sobriety', 'settings'].includes(route()) && !dialog.open) render();
    const input = dialog.querySelector('[name="date"]');
    if (dialog.open && input) input.max = date;
  }
}

window.addEventListener('focus', async () => {
  if (!app.storage) return;
  const previous = JSON.stringify(app.storage.state);
  try { await app.storage.refresh(); } catch { /* Preserve the last visible state. */ }
  if (previous !== JSON.stringify(app.storage.state)) {
    setPreferences();
    if (!dialog.open && !main.querySelector('#inventory-form[data-dirty], #journal-form:focus-within')) render();
  }
  checkDay();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDay(); });
window.addEventListener('online', notices);
window.addEventListener('offline', notices);

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  app.installPrompt = event;
  if (route() === 'settings' && !dialog.open) render();
});
window.addEventListener('appinstalled', () => {
  app.installPrompt = null;
  if (route() === 'settings' && !dialog.open) render();
  announce(`${config.name} installed.`);
});

async function startWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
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
    if (route() === 'settings' && !dialog.open) render();
  }
}

try {
  [app.content, app.storage] = await Promise.all([loadContent(), openStorage()]);
  setPreferences();
  notices();
  lastRoute = route();
  render();
  setInterval(checkDay, 15000);
  startWorker();
} catch {
  main.removeAttribute('aria-busy');
  renderChrome(null, '');
  main.innerHTML = `${heading({ title: `${config.name} could not open`, intro: 'Reconnect to the internet and try again. Your local data stays in this browser.' })}
    <a class="button" href="./">Try again ${icon('arrow')}</a>`;
}
