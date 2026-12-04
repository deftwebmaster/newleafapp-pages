// newleaf-push: stores push subscriptions with reminder times and sends the reminders.
// It keeps a browser's push address, its time zone and the chosen times. Nothing else about the person.
// Deploy steps are in edge/push/README.md.
import { nextReminderAt, parseSubscription, pushRequest, reminderKinds, subscriptionId, validEndpoint, vapidKeys } from './lib.js';

const allowedOrigins = new Set(['https://newleafapp.org', 'http://localhost:8765', 'http://127.0.0.1:8765']);
const maxBody = 4096;
// A reminder more than this late (for example after an outage) is skipped and rescheduled.
const staleAfter = 30 * 60_000;
const batchSize = 50;
// Subscriptions the app hasn't refreshed in this long are removed. The app refreshes weekly when opened.
const abandonedAfter = 180 * 86_400_000;
const cleanupCron = '17 4 * * SUN';

// Workers rate limiting. Writes are limited per IP address, test sends per subscription.
async function allowed(limiter, key) {
  if (!limiter) return true;
  try { return (await limiter.limit({ key })).success; } catch { return true; }
}

function cors(origin) {
  return allowedOrigins.has(origin) ? {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  } : {};
}

const reply = (status, origin, body = null) => new Response(body && JSON.stringify(body), {
  status, headers: { ...cors(origin), ...(body ? { 'Content-Type': 'application/json' } : {}), 'Cache-Control': 'no-store' },
});

async function readJson(request) {
  const text = await request.text();
  if (text.length > maxBody) throw new Error('Too large.');
  return JSON.parse(text);
}

async function save(env, value, now) {
  const id = await subscriptionId(value.endpoint);
  const statements = [
    env.DB.prepare(`INSERT INTO subscriptions (id, endpoint, p256dh, auth, time_zone, created, updated) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
      ON CONFLICT(id) DO UPDATE SET p256dh = ?3, auth = ?4, time_zone = ?5, updated = ?6`)
      .bind(id, value.endpoint, value.p256dh, value.auth, value.timeZone, now),
    env.DB.prepare('DELETE FROM reminders WHERE subscription_id = ?1').bind(id),
    ...value.reminders.map(({ kind, time }) => env.DB.prepare(
      'INSERT INTO reminders (subscription_id, kind, time, next_at) VALUES (?1, ?2, ?3, ?4)')
      .bind(id, kind, time, nextReminderAt(time, value.timeZone, now))),
  ];
  await env.DB.batch(statements);
  return id;
}

async function remove(env, endpoint) {
  const id = await subscriptionId(endpoint);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM reminders WHERE subscription_id = ?1').bind(id),
    env.DB.prepare('DELETE FROM subscriptions WHERE id = ?1').bind(id),
  ]);
}

async function send(env, keys, row, message, topic) {
  const request = await pushRequest({ endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth }, message, keys, env.VAPID_SUBJECT, { topic });
  const response = await fetch(request);
  // The browser unsubscribed or the subscription expired.
  if (response.status === 404 || response.status === 410) await remove(env, row.endpoint);
  return response.status;
}

const message = kind => ({ ...reminderKinds[kind], tag: `newleaf-${kind}` });

async function cleanup(env, now = Date.now()) {
  const cutoff = now - abandonedAfter;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM reminders WHERE subscription_id IN (SELECT id FROM subscriptions WHERE updated < ?1)').bind(cutoff),
    env.DB.prepare('DELETE FROM subscriptions WHERE updated < ?1').bind(cutoff),
    env.DB.prepare('DELETE FROM reminders WHERE subscription_id NOT IN (SELECT id FROM subscriptions)'),
  ]);
}

async function sendDue(env, now = Date.now()) {
  const keys = await vapidKeys(env.VAPID_PRIVATE_JWK);
  const { results } = await env.DB.prepare(`SELECT r.subscription_id, r.kind, r.time, r.next_at, s.endpoint, s.p256dh, s.auth, s.time_zone
    FROM reminders r JOIN subscriptions s ON s.id = r.subscription_id WHERE r.next_at <= ?1 ORDER BY r.next_at LIMIT 1000`).bind(now).all();
  for (let index = 0; index < results.length; index += batchSize) {
    await Promise.allSettled(results.slice(index, index + batchSize).map(async row => {
      // Schedule the next one first, so a failed send is never repeated in a loop.
      await env.DB.prepare('UPDATE reminders SET next_at = ?1 WHERE subscription_id = ?2 AND kind = ?3')
        .bind(nextReminderAt(row.time, row.time_zone, now), row.subscription_id, row.kind).run();
      if (now - row.next_at <= staleAfter) await send(env, keys, row, message(row.kind), row.kind);
    }));
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') ?? '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (!allowedOrigins.has(origin)) return reply(403, origin);
    const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    if (!await allowed(env.WRITE_LIMITER, ip)) return reply(429, origin);
    try {
      if (url.pathname === '/subscriptions' && request.method === 'POST') {
        const value = parseSubscription(await readJson(request));
        if (!value.reminders.length) await remove(env, value.endpoint);
        else await save(env, value, Date.now());
        return reply(204, origin);
      }
      if (url.pathname === '/subscriptions' && request.method === 'DELETE') {
        const { endpoint } = await readJson(request);
        if (!validEndpoint(endpoint)) return reply(400, origin);
        await remove(env, endpoint);
        return reply(204, origin);
      }
      // Sent by the app's service worker when the browser replaces a subscription. Keeps the same schedule.
      if (url.pathname === '/resubscribe' && request.method === 'POST') {
        const body = await readJson(request);
        if (!validEndpoint(body.oldEndpoint)) return reply(400, origin);
        const oldId = await subscriptionId(body.oldEndpoint);
        const old = await env.DB.prepare('SELECT time_zone FROM subscriptions WHERE id = ?1').bind(oldId).first();
        if (!old) return reply(404, origin);
        const { results } = await env.DB.prepare('SELECT kind, time FROM reminders WHERE subscription_id = ?1').bind(oldId).all();
        const value = parseSubscription({ endpoint: body.endpoint, keys: body.keys, timeZone: old.time_zone,
          reminders: results.map(({ kind, time }) => ({ kind, time })) });
        await remove(env, body.oldEndpoint);
        if (value.reminders.length) await save(env, value, Date.now());
        return reply(204, origin);
      }
      if (url.pathname === '/test' && request.method === 'POST') {
        const { endpoint } = await readJson(request);
        if (!validEndpoint(endpoint)) return reply(400, origin);
        const id = await subscriptionId(endpoint);
        if (!await allowed(env.TEST_LIMITER, id)) return reply(429, origin);
        const row = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM subscriptions WHERE id = ?1').bind(id).first();
        if (!row) return reply(404, origin);
        const status = await send(env, await vapidKeys(env.VAPID_PRIVATE_JWK), row,
          { title: 'Notifications are on', body: 'Newleaf will remind you at the times you chose.', url: '/#/settings/today', tag: 'newleaf-test' });
        return reply(status < 300 ? 204 : 502, origin);
      }
    } catch {
      return reply(400, origin);
    }
    return reply(404, origin);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(event.cron === cleanupCron ? cleanup(env, event.scheduledTime) : sendDue(env, event.scheduledTime));
  },
};
