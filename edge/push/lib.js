// Web Push helpers for the newleaf-push Worker, with no dependencies.
// RFC 8291 payload encryption (aes128gcm), RFC 8292 VAPID signing, and reminder scheduling by time zone.
// Shared with tests/push.test.js, which runs them in Node.

const encoder = new TextEncoder();

// Reminder kinds the app offers. Notifications only ever show this fixed text.
export const reminderKinds = Object.freeze({
  morning: { title: 'Morning reflection', body: 'Take a few quiet minutes to begin the day.', url: '/#/practice/morning' },
  evening: { title: 'Evening reflection', body: 'Look back on the day and write a few honest lines.', url: '/#/practice/evening' },
  checkin: { title: 'Daily check-in', body: 'How are you doing today? Take a moment to check in.', url: '/#/check-in' },
  principle: { title: 'Principle for today', body: 'A spiritual principle to practice today is waiting.', url: '/#/principles' },
});
export const maxReminders = Object.keys(reminderKinds).length;

// Push services used by Chrome, Edge, Firefox and Safari. Others are refused.
const pushHosts = ['fcm.googleapis.com', 'push.apple.com', 'push.services.mozilla.com', 'notify.windows.com'];

export function base64url(bytes) {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64url(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]*$/.test(value)) throw new Error('Invalid base64url.');
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

// Derives the content key and nonce shared by encryption and the test's decryption.
export async function deriveContentKeys({ secret, auth, receiverPublic, senderPublic, salt }) {
  const keyInfo = concat(encoder.encode('WebPush: info\0'), receiverPublic, senderPublic);
  const ikm = await hkdf(auth, secret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12);
  return { cek, nonce };
}

// Encrypts a payload for one subscription. Returns the request body.
export async function encryptPayload(payload, { p256dh, auth }) {
  const receiverPublic = fromBase64url(p256dh);
  const authSecret = fromBase64url(auth);
  const receiverKey = await crypto.subtle.importKey('raw', receiverPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const sender = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const senderPublic = new Uint8Array(await crypto.subtle.exportKey('raw', sender.publicKey));
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: receiverKey }, sender.privateKey, 256));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const { cek, nonce } = await deriveContentKeys({ secret, auth: authSecret, receiverPublic, senderPublic, salt });
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // One record: the payload, then the 0x02 delimiter that marks the last record.
  const plaintext = concat(encoder.encode(payload), new Uint8Array([2]));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plaintext));
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = senderPublic.length;
  return concat(header, senderPublic, ciphertext);
}

// The VAPID private key is stored as a JWK secret. The public key is its uncompressed point.
export async function vapidKeys(jwkText) {
  const jwk = typeof jwkText === 'string' ? JSON.parse(jwkText) : jwkText;
  const privateKey = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const publicKey = base64url(concat(new Uint8Array([4]), fromBase64url(jwk.x), fromBase64url(jwk.y)));
  return { privateKey, publicKey };
}

export async function vapidAuthorization(endpoint, { privateKey, publicKey }, subject, now = Date.now()) {
  const header = base64url(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = base64url(encoder.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, encoder.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${base64url(signature)}, k=${publicKey}`;
}

export async function pushRequest(subscription, message, keys, subject, { ttl = 4 * 3600, topic } = {}) {
  const body = await encryptPayload(JSON.stringify(message), subscription);
  const headers = {
    Authorization: await vapidAuthorization(subscription.endpoint, keys, subject),
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(ttl),
    Urgency: 'normal',
  };
  if (topic) headers.Topic = topic;
  return new Request(subscription.endpoint, { method: 'POST', headers, body });
}

export function validEndpoint(value) {
  if (typeof value !== 'string' || value.length > 1024) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  return url.protocol === 'https:' && pushHosts.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`));
}

export function validTimeZone(value) {
  if (typeof value !== 'string' || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch { return false; }
}

const validTime = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

// Checks a subscription request from the app. Returns the cleaned value or throws.
export function parseSubscription(value) {
  const fail = () => { throw new Error('Invalid subscription.'); };
  if (!value || typeof value !== 'object') fail();
  const { endpoint, keys, timeZone, reminders } = value;
  if (!validEndpoint(endpoint) || !keys || !validTimeZone(timeZone)) fail();
  let p256dh;
  let auth;
  try {
    p256dh = fromBase64url(keys.p256dh);
    auth = fromBase64url(keys.auth);
  } catch { fail(); }
  if (p256dh.length !== 65 || p256dh[0] !== 4 || auth.length !== 16) fail();
  if (!Array.isArray(reminders) || reminders.length > maxReminders) fail();
  const kinds = new Set();
  for (const reminder of reminders) {
    if (!reminder || !Object.hasOwn(reminderKinds, reminder.kind) || !validTime(reminder.time) || kinds.has(reminder.kind)) fail();
    kinds.add(reminder.kind);
  }
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth, timeZone,
    reminders: reminders.map(({ kind, time }) => ({ kind, time })) };
}

// The wall-clock parts of an instant in a time zone.
function zoneParts(instant, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(new Date(instant)).filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
  return parts;
}

// The UTC instant for a local date and time in a time zone. In a daylight saving gap it moves forward.
export function zonedTime({ year, month, day }, time, timeZone) {
  const [hour, minute] = time.split(':').map(Number);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  let guess = wall;
  for (let index = 0; index < 3; index++) {
    const parts = zoneParts(guess, timeZone);
    const shown = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    const next = guess + (wall - shown);
    if (next === guess) break;
    guess = next;
  }
  return guess;
}

// The next time after `after` that the local clock in `timeZone` reads `time`.
export function nextReminderAt(time, timeZone, after = Date.now()) {
  const today = zoneParts(after, timeZone);
  for (let offset = 0; offset < 3; offset++) {
    const date = new Date(Date.UTC(today.year, today.month - 1, today.day + offset));
    const at = zonedTime({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() }, time, timeZone);
    if (at > after) return at;
  }
  throw new Error('No upcoming reminder time.');
}

export async function subscriptionId(endpoint) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(endpoint));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
