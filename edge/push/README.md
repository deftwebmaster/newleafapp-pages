# newleaf-push

The Cloudflare Worker that sends Newleaf's optional reminder notifications. Cloudflare Pages doesn't deploy it. Deploy it separately, like `newleaf-analytics`.

Writes are limited to 30 a minute per IP address and test notifications to 3 a minute per subscription, using Workers rate limiting. Every Sunday a second cron trigger removes subscriptions the app hasn't refreshed in 180 days. The app resends its schedule at most once a week when it's opened, so subscriptions in use stay current.

It stores, for each browser that turns notifications on, the Web Push address and keys, the device's time zone, and the chosen reminder kinds and local times. It doesn't receive names, sobriety dates or anything written in the app. A cron trigger runs every minute and sends any reminder that is due, using fixed text from `lib.js`. Reminders follow local time through daylight saving changes. When a push service reports that a subscription is gone (404 or 410), the Worker deletes it.

| File | Purpose |
| --- | --- |
| `worker.js` | HTTP routes and the cron handler |
| `lib.js` | RFC 8291 payload encryption, RFC 8292 VAPID signing, validation and time zone scheduling (tested by `tests/push.test.js`) |
| `schema.sql` | D1 tables |
| `wrangler.toml` | Worker name, custom domain, D1 binding and cron trigger |
| `vapid-keys.mjs` | Creates the VAPID key pair once |

## Routes

All routes accept requests only from `https://newleafapp.org` and the local preview origins.

- `POST /subscriptions` `{ endpoint, keys: { p256dh, auth }, timeZone, reminders: [{ kind, time }] }` saves or replaces the schedule. An empty `reminders` list deletes it.
- `DELETE /subscriptions` `{ endpoint }` deletes it.
- `POST /test` `{ endpoint }` sends a test notification to that subscription.
- `POST /resubscribe` `{ oldEndpoint, endpoint, keys }` moves a schedule to a replacement subscription. The app's service worker calls it on `pushsubscriptionchange`.

## Production

Deployed on 2026-12-03 to the Cloudflare account that manages `newleafapp.org`: Worker `newleaf-push` at `push.newleafapp.org`, D1 database `newleaf-push` (`db40d137-18f8-44a7-993f-a543430b53b7`), cron every minute, secret `VAPID_PRIVATE_JWK` uploaded. To ship a change to the Worker, run `npx wrangler deploy --config edge/push/wrangler.toml`.

## First deployment

From the repository root, with a Cloudflare account that manages `newleafapp.org`:

```sh
npx wrangler login
npx wrangler d1 create newleaf-push
```

Copy the printed `database_id` into `wrangler.toml`, then:

```sh
npx wrangler d1 execute newleaf-push --remote --file=edge/push/schema.sql
npx wrangler secret put VAPID_PRIVATE_JWK --config edge/push/wrangler.toml < edge/push/.vapid-private.jwk
npx wrangler deploy --config edge/push/wrangler.toml
```

`edge/push/.vapid-private.jwk` is git-ignored. Keep a copy somewhere safe, such as a password manager. Its public key is `config.push.vapidPublicKey` in `public/js/config.js`. If the key pair ever changes, every existing subscription stops working and people need to turn notifications on again. Create a new pair only with `node edge/push/vapid-keys.mjs` after deleting the old file, and update `config.js` in the same release.

The custom domain `push.newleafapp.org` is created by the deploy. The app's Content Security Policy in `public/_headers` already allows `connect-src https://push.newleafapp.org`.

## Checking it

After deploying, open Newleaf from the Home Screen on an iPhone (or in Chrome on Android or desktop), go to **Settings → Today and appearance → Reminder notifications**, turn them on and choose **Send a test**. `npx wrangler tail --config edge/push/wrangler.toml` shows requests and cron runs.
