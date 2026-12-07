// Entry point: routing, rendering, shared events and startup.
// Actions and form handlers live in js/shell/, grouped by what they change.
import { config, shareURL } from './config.js';
import { loadContent } from './core/content.js';
import { appRouteFor } from './core/guide-routes.js';
import { daypart, today } from './core/dates.js';
import { openStorage, storagePersistence } from './core/storage.js';
import { escape, heading, icon, prefersReducedMotion } from './core/ui.js';
import { navigation, registry } from './registry.js';
import { renderPrayerResults } from './modules/prayers.js';
import { newJournalFilters } from './modules/journal.js';
import { lockPage, protectedRoute } from './modules/privacy-lock.js';
import { announce, app, byId, context, dialog, editing, filters, isLocked, journalFilters, main, pending, route,
  setPreferences, shell } from './shell/context.js';
import { clipboard, dialogOriginElement, openDialog, share } from './shell/dialog.js';
import { flushDrafts, queueDraft, cancelDraft, saveInventoryDraft, saveJournalDraft } from './shell/drafts.js';
import { importBackup, privacyActions } from './shell/privacy.js';
import { profileActions } from './shell/profile.js';
import { formHandlers, UNDRAFTED_FORMS, writingActions } from './shell/writing.js';
import { sponseeActions } from './shell/sponsees.js';
import { pushActions, refreshPush } from './shell/push.js';
import { applyUpdateQuietly, checkForUpdate, pwaActions, startWorker } from './shell/pwa.js';

const RELOCK_AFTER = 60_000;
// Coming back after this long counts as reopening the app, so a waiting update is applied.
const REOPEN_AFTER = 10 * 60_000;
let enterTimer;
// The route on screen. Open sections are kept only when the same page is redrawn.
let renderedRoute = null;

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
  const preferenceDetails = renderedRoute === current ? [...main.querySelectorAll('details')].map(item => item.open) : null;
  renderedRoute = current;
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
    if (preferenceDetails) main.querySelectorAll('details').forEach((item, index) => { item.open = Boolean(preferenceDetails[index]); });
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

Object.assign(shell, { render, notices });

const actions = {
  ...profileActions,
  ...privacyActions,
  ...writingActions,
  ...sponseeActions,
  ...pushActions,
  ...pwaActions,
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
      <img src="./assets/images/newleaf-qr.png" alt="QR code for ${escape(config.deployment)}" width="512" height="512">
      <button class="button secondary" type="button" data-action="copy-qr-link">${icon('copy')} Copy link</button>
      <label class="field share-qr-link" hidden><span>Link</span><input readonly value="${escape(config.deployment)}"></label>
      <p class="share-qr-status muted" role="status"></p>
    </div>` }),
  'copy-qr-link': () => clipboard(config.deployment, 'Link copied.', dialogOriginElement(), dialog.querySelector('.share-qr-status'),
    dialog.querySelector('.share-qr-link input')),
  'copy-prayer': trigger => clipboard(app.page.copyText, 'Text copied.', trigger),
  print: () => window.print(),
  'dismiss-dialog': () => dialog.close(),
};

document.addEventListener('click', async event => {
  if (event.target.closest('.skip')) {
    event.preventDefault();
    main.focus();
    return;
  }
  // Links to the public guide pages open the same content inside the app.
  const link = event.target.closest('a[href]');
  if (link && !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    const url = new URL(link.href, location.href);
    const route = url.origin === location.origin ? appRouteFor(url.pathname) : null;
    if (route) {
      event.preventDefault();
      location.hash = `#/${route}`;
      return;
    }
  }
  const trigger = event.target.closest('[data-action]');
  const action = trigger?.dataset.action;
  if (!action || !Object.hasOwn(actions, action) || pending.has(trigger)) return;
  pending.add(trigger);
  try { await actions[action](trigger); }
  catch (error) { announce(error?.message || 'Something went wrong. Try again.'); }
  finally { pending.delete(trigger); }
});

// No form in the app is ever sent to a server. Cancel every submission, so private text never ends up in a URL.
main.addEventListener('submit', event => {
  event.preventDefault();
  formHandlers[event.target.id]?.(event.target);
});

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

// Checkboxes that save a single preference right away.
const toggles = {
  'show-total-days': { key: 'showTotalDays', on: 'Total days will show on Today.', off: 'Total days hidden on Today.' },
  'sponsor-mode': { key: 'sponsorMode', on: 'Sponsor mode is on.', off: 'Sponsor mode is off.', redraw: true },
};

main.addEventListener('change', async event => {
  const target = event.target;
  const { name, value, checked } = target;
  if (name === 'prayer-category' || name === 'prayer-favorites') {
    if (name === 'prayer-category') filters.category = value;
    else filters.favorites = checked;
    renderPrayerResults(context());
    return;
  }
  if (Object.hasOwn(toggles, name)) {
    const toggle = toggles[name];
    try {
      await app.storage.update({ preferences: { [toggle.key]: checked } });
      announce(checked ? toggle.on : toggle.off);
      if (toggle.redraw && target.isConnected) render();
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
    if (target.id === 'import-file' && target.files[0]) await importBackup(target);
    else if (name === 'prayer-language' || target.closest('#preference-form, #shortcut-form')) {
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
    if (['today', 'sobriety', 'settings', 'sponsees'].includes(route().split('/')[0]) && !dialog.open && !editing()) render();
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
  const reopened = app.hiddenAt && Date.now() - app.hiddenAt > REOPEN_AFTER;
  app.hiddenAt = 0;
  if (reopened) applyUpdateQuietly();
  checkDay();
  checkForUpdate();
  refreshPush();
});
window.addEventListener('pagehide', () => { flushDrafts(); });
window.addEventListener('online', () => {
  notices();
  checkForUpdate();
});
window.addEventListener('offline', notices);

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
  await startWorker();
  refreshPush();
  app.persistence = await storagePersistence(false);
  if (route().startsWith('settings') && !dialog.open) render();
} catch {
  clearTimeout(slowOpen);
  main.removeAttribute('aria-busy');
  renderChrome(null, '');
  main.innerHTML = `${heading({ title: `${config.name} could not open`, intro: 'Reconnect to the internet and try again. Your local data stays in this browser.' })}
    <a class="button" href="./">Try again ${icon('arrow')}</a>`;
}
