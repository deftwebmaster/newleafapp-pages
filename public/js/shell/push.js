// Reminder notifications: turning them on and off, and keeping the schedule current.
import { pushState, sendSchedule, sendTest, subscribe, timeZone, unsubscribe } from '../core/push.js';
import { readPushForm } from '../modules/notifications.js';
import { announce, app, dialog, main, pending, route, shell } from './context.js';
import { openDialog } from './dialog.js';
import { formHandlers, UNDRAFTED_FORMS } from './writing.js';

// The service removes subscriptions it hasn't heard from in six months, so an open app checks in weekly.
const RESYNC_AFTER = 7 * 86_400_000;

// Reads the browser's subscription. Resends the schedule weekly and after a time zone change.
export async function refreshPush() {
  try {
    const { support, permission, subscription } = await pushState(app.registration);
    const saved = app.storage?.state.pushReminders;
    app.push = { support, permission, subscribed: Boolean(subscription), lost: Boolean(saved && !subscription), subscription };
    const stale = !saved?.synced || Date.now() - saved.synced > RESYNC_AFTER;
    if (subscription && saved && (saved.timeZone !== timeZone() || stale) && navigator.onLine) {
      await sendSchedule(subscription, saved.reminders);
      await app.storage.savePushReminders({ ...saved, timeZone: timeZone(), synced: Date.now() });
    }
  } catch {
    // Keep the last known state. Settings offers to try again.
  }
  if (route().startsWith('settings') && !dialog.open && !main.querySelector('#push-form[data-dirty]')) shell.render();
}

UNDRAFTED_FORMS.push('push-form');

formHandlers['push-form'] = async form => {
  if (pending.has(form)) return;
  const status = form.querySelector('[role="alert"]');
  const submit = form.querySelector('[type="submit"]');
  status.textContent = '';
  const reminders = readPushForm(form);
  if (!reminders.length) {
    status.textContent = 'Choose at least one reminder, or turn notifications off.';
    return;
  }
  pending.add(form);
  submit.disabled = true;
  try {
    if (!app.registration) throw new Error('Notifications need the app to finish loading. Reload and try again.');
    const wasOn = app.push?.subscribed;
    const subscription = await subscribe(app.registration, reminders);
    await app.storage.savePushReminders({ timeZone: timeZone(), reminders, synced: Date.now() });
    app.push = { ...app.push, permission: 'granted', subscribed: true, lost: false, subscription };
    announce(wasOn ? 'Reminder times saved.' : 'Notifications are on.');
    delete form.dataset.dirty;
    shell.render();
  } catch (error) {
    if (form.isConnected) status.textContent = error?.message || 'Notifications couldn’t be turned on.';
    app.push = { ...app.push, permission: globalThis.Notification?.permission ?? 'default' };
  } finally {
    submit.disabled = false;
    pending.delete(form);
  }
};

export async function turnOffPush() {
  await unsubscribe(app.push?.subscription);
  await app.storage.savePushReminders(null);
  app.push = { ...app.push, subscribed: false, lost: false, subscription: null };
}
// Clearing personal data also stops reminders.
shell.beforeClear.push(() => app.push?.subscription && turnOffPush());

export const pushActions = {
  'push-test': async () => {
    if (!app.push?.subscription) return;
    await sendTest(app.push.subscription);
    announce('Test sent. It should arrive in a moment.');
  },
  'push-off': trigger => openDialog({ title: 'Turn off notifications?', origin: trigger, confirm: 'Turn off',
    body: '<p>Your reminder times will be removed from the notification service.</p>',
    submit: async () => {
      await turnOffPush();
      announce('Notifications are off.');
    } }),
};
