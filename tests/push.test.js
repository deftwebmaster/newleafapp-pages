// Reminder notifications: payload encryption, VAPID signing, request validation and scheduling.
import test from 'node:test';
import assert from 'node:assert/strict';
import { base64url, deriveContentKeys, encryptPayload, fromBase64url, nextReminderAt, parseSubscription, pushRequest,
  vapidAuthorization, vapidKeys, zonedTime } from '../edge/push/lib.js';

// Plays the browser's part: a subscription key pair and auth secret.
async function browserSubscription() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { pair, publicKey, auth, keys: { p256dh: base64url(publicKey), auth: base64url(auth) } };
}

// RFC 8291 decryption, as the browser does it.
async function decrypt(body, { pair, publicKey, auth }) {
  const salt = body.slice(0, 16);
  const recordSize = new DataView(body.buffer, body.byteOffset).getUint32(16);
  const idLength = body[20];
  const senderPublic = body.slice(21, 21 + idLength);
  const ciphertext = body.slice(21 + idLength);
  const senderKey = await crypto.subtle.importKey('raw', senderPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: senderKey }, pair.privateKey, 256));
  const { cek, nonce } = await deriveContentKeys({ secret, auth, receiverPublic: publicKey, senderPublic, salt });
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const padded = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ciphertext));
  assert.equal(recordSize, 4096);
  assert.equal(padded.at(-1), 2, 'last-record delimiter');
  return new TextDecoder().decode(padded.slice(0, -1));
}

test('payloads round-trip through aes128gcm encryption', async () => {
  const browser = await browserSubscription();
  const message = JSON.stringify({ title: 'Morning reflection', body: 'Take a few quiet minutes.', url: '/#/practice/morning' });
  const body = await encryptPayload(message, browser.keys);
  assert.equal(await decrypt(body, browser), message);
  // A fresh salt and key each time.
  assert.notDeepEqual(await encryptPayload(message, browser.keys), body);
});

test('VAPID authorization is a valid ES256 JWT for the push service origin', async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const keys = await vapidKeys(await crypto.subtle.exportKey('jwk', pair.privateKey));
  const header = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', keys, 'https://newleafapp.org', 1_700_000_000_000);
  const [, token, publicKey] = /^vapid t=([^,]+), k=(.+)$/.exec(header);
  assert.equal(publicKey, keys.publicKey);
  assert.equal(fromBase64url(publicKey).length, 65);
  const [head, claims, signature] = token.split('.');
  const decoded = JSON.parse(new TextDecoder().decode(fromBase64url(claims)));
  assert.deepEqual(decoded, { aud: 'https://fcm.googleapis.com', exp: 1_700_000_000 + 12 * 3600, sub: 'https://newleafapp.org' });
  const verified = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, fromBase64url(signature),
    new TextEncoder().encode(`${head}.${claims}`));
  assert.ok(verified);
});

test('push requests carry the encryption and TTL headers', async () => {
  const browser = await browserSubscription();
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const keys = await vapidKeys(await crypto.subtle.exportKey('jwk', pair.privateKey));
  const request = await pushRequest({ endpoint: 'https://web.push.apple.com/abc', ...browser.keys }, { title: 'Hi' }, keys,
    'https://newleafapp.org', { topic: 'morning' });
  assert.equal(request.method, 'POST');
  assert.equal(request.headers.get('Content-Encoding'), 'aes128gcm');
  assert.equal(request.headers.get('TTL'), String(4 * 3600));
  assert.equal(request.headers.get('Topic'), 'morning');
  const body = new Uint8Array(await request.arrayBuffer());
  assert.equal(JSON.parse(await decrypt(body, browser)).title, 'Hi');
});

test('subscriptions are validated before they are stored', async () => {
  const { keys } = await browserSubscription();
  const valid = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys, timeZone: 'America/Chicago',
    reminders: [{ kind: 'morning', time: '07:30' }, { kind: 'checkin', time: '12:00' }] };
  assert.deepEqual(parseSubscription(valid).reminders, valid.reminders);
  const bad = [
    { ...valid, endpoint: 'https://evil.example/push' },
    { ...valid, endpoint: 'http://fcm.googleapis.com/x' },
    { ...valid, timeZone: 'Mars/Olympus' },
    { ...valid, keys: { ...keys, auth: 'AAAA' } },
    { ...valid, reminders: [{ kind: 'morning', time: '7:30' }] },
    { ...valid, reminders: [{ kind: 'morning', time: '07:30' }, { kind: 'morning', time: '08:00' }] },
    { ...valid, reminders: [{ kind: 'journal-contents', time: '07:30' }] },
  ];
  for (const value of bad) assert.throws(() => parseSubscription(value));
});

test('reminders follow local time across daylight saving changes', () => {
  const zone = 'America/New_York';
  // 2026-03-08 is the spring-forward day in the U.S. 07:30 is EDT (UTC-4) that day, EST (UTC-5) the day before.
  assert.equal(new Date(zonedTime({ year: 2026, month: 3, day: 7 }, '07:30', zone)).toISOString(), '2026-03-07T12:30:00.000Z');
  assert.equal(new Date(zonedTime({ year: 2026, month: 3, day: 8 }, '07:30', zone)).toISOString(), '2026-03-08T11:30:00.000Z');
  const after = Date.parse('2026-03-07T13:00:00Z');
  assert.equal(new Date(nextReminderAt('07:30', zone, after)).toISOString(), '2026-03-08T11:30:00.000Z');
  // Later the same day when the time hasn't passed yet.
  assert.equal(new Date(nextReminderAt('21:00', 'Europe/London', Date.parse('2026-07-01T10:00:00Z'))).toISOString(), '2026-07-01T20:00:00.000Z');
  // Ahead of UTC, the local date can already be tomorrow.
  assert.equal(new Date(nextReminderAt('07:00', 'Pacific/Auckland', Date.parse('2026-07-01T20:00:00Z'))).toISOString(), '2026-07-02T19:00:00.000Z');
});
