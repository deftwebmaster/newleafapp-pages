// Service worker registration, updates and installation.
import { config } from '../config.js';
import { announce, app, dialog, editing, keepData, route, shell } from './context.js';
import { flushDrafts } from './drafts.js';

const UPDATE_CHECK_INTERVAL = 60 * 60_000;
let lastUpdateCheck = Date.now();

export function checkForUpdate() {
  if (!app.registration || !navigator.onLine || Date.now() - lastUpdateCheck < UPDATE_CHECK_INTERVAL) return;
  lastUpdateCheck = Date.now();
  app.registration.update().catch(() => { /* Try again on a later visit. */ });
}

const onSettings = () => route().startsWith('settings') && !dialog.open;

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  app.installPrompt = event;
  if (onSettings()) shell.render();
});
window.addEventListener('appinstalled', () => {
  app.installPrompt = null;
  if (onSettings()) shell.render();
  announce(`${config.name} installed.`);
  keepData();
});

// Swaps in the waiting worker and reloads. Resolves false if it didn't take over in time.
async function activateWaiting(worker) {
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
  if (active || worker.state === 'activated') {
    location.reload();
    return true;
  }
  return false;
}

// An update prepared on an earlier visit is applied when the app is opened or comes back after a while,
// before the person starts doing anything, so nobody has to notice the banner to stay current.
// It never interrupts writing or an open dialog, and tries at most once a minute so a stuck worker can't loop.
const AUTO_UPDATE_KEY = 'daymark.autoUpdate';
export async function applyUpdateQuietly() {
  const worker = app.registration?.waiting;
  if (!worker || !navigator.serviceWorker.controller || dialog.open || editing()) return;
  try {
    if (Date.now() - Number(sessionStorage.getItem(AUTO_UPDATE_KEY) ?? 0) < 60_000) return;
    sessionStorage.setItem(AUTO_UPDATE_KEY, String(Date.now()));
  } catch { return; /* Without session storage there is no loop guard. Leave it to the banner. */ }
  await activateWaiting(worker);
}

export async function startWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    app.registration = registration;
    const showUpdate = () => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        app.update = registration.waiting;
        shell.notices();
      }
    };
    function watchInstallation() {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed') showUpdate();
        if (worker.state === 'redundant' && !navigator.serviceWorker.controller) {
          app.pwaStatus = `Offline files could not be saved. Reopen ${config.name} online to try again.`;
          shell.notices();
        }
      });
    }
    showUpdate();
    // Opened fresh with an update already waiting: apply it before the first tap.
    if (!navigator.userActivation?.hasBeenActive) await applyUpdateQuietly();
    watchInstallation();
    registration.addEventListener('updatefound', watchInstallation);
  } catch {
    // Shown quietly in Settings instead of as a banner on every page.
    app.offlineUnavailable = true;
    if (onSettings()) shell.render();
  }
}

export const pwaActions = {
  install: async () => {
    const prompt = app.installPrompt;
    if (!prompt) return;
    app.installPrompt = null;
    await prompt.prompt();
    shell.render();
  },
  reload: async () => {
    await flushDrafts();
    location.reload();
  },
  update: async () => {
    const worker = app.update;
    if (!worker) return;
    if (!await activateWaiting(worker)) announce('The update is still preparing. Try again in a moment.');
  },
};
