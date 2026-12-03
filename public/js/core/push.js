// Reminder notifications through Web Push. The newleaf-push Worker keeps this browser's push address,
// its time zone and the chosen times, and sends fixed reminder text. Nothing written in the app is sent.
import { config } from '../config.js';

export const pushKinds = Object.freeze({
  morning: { label: 'Morning reflection', time: '07:30' },
  checkin: { label: 'Daily check-in', time: '12:00' },
  principle: { label: 'Principle for today', time: '08:00', off: true },
  evening: { label: 'Evening reflection', time: '21:00' },
});

const standalone = () => globalThis.matchMedia?.('(display-mode: standalone)').matches || globalThis.navigator?.standalone === true;
const appleMobile = () => /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

// 'ready', 'install' (iPhone and iPad need the Home Screen app), or 'unsupported'.
export function pushSupport() {
  if (!globalThis.isSecureContext || !('serviceWorker' in navigator)) return 'unsupported';
  if (!('PushManager' in globalThis) || !('Notification' in globalThis)) return appleMobile() && !standalone() ? 'install' : 'unsupported';
  return 'ready';
}

export const timeZone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
};

function applicationServerKey() {
  const value = config.push.vapidPublicKey.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(value + '='.repeat((4 - value.length % 4) % 4));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function call(path, method, body) {
  let response;
  try {
    response = await fetch(`${config.push.endpoint}${path}`, { method, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch {
    throw new Error('Couldn’t reach the notification service. Check your connection and try again.');
  }
  if (!response.ok) throw new Error('The notification service couldn’t save this. Try again later.');
}

export async function pushState(registration) {
  const support = pushSupport();
  if (support !== 'ready' || !registration) return { support, permission: 'default', subscription: null };
  const subscription = await registration.pushManager.getSubscription().catch(() => null);
  return { support, permission: Notification.permission, subscription };
}

// Asks for permission if needed, subscribes and sends the schedule. Must start from a tap.
export async function subscribe(registration, reminders) {
  if (Notification.permission !== 'granted') {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error(permission === 'denied' ?
      'Notifications are blocked for Newleaf. Allow them in your device or browser settings, then try again.' : 'Notifications weren’t turned on.');
  }
  const subscription = await registration.pushManager.getSubscription() ??
    await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey() });
  await sendSchedule(subscription, reminders);
  return subscription;
}

export function sendSchedule(subscription, reminders) {
  const { endpoint, keys } = subscription.toJSON();
  return call('/subscriptions', 'POST', { endpoint, keys, timeZone: timeZone(), reminders });
}

export async function unsubscribe(subscription) {
  if (!subscription) return;
  const { endpoint } = subscription;
  // Stop the browser subscription even if the service can't be reached. Its address then stops working.
  await subscription.unsubscribe().catch(() => {});
  await call('/subscriptions', 'DELETE', { endpoint }).catch(() => {});
}

export const sendTest = subscription => call('/test', 'POST', { endpoint: subscription.endpoint });
