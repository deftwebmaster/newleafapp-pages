// Creates a VAPID key pair for newleaf-push.
//   node edge/push/vapid-keys.mjs
// Writes the private key to edge/push/.vapid-private.jwk (git-ignored) and prints the public key
// for config.push.vapidPublicKey in public/js/config.js. Upload the private key with:
//   npx wrangler secret put VAPID_PRIVATE_JWK --config edge/push/wrangler.toml < edge/push/.vapid-private.jwk
// Changing the key pair invalidates every existing subscription, so do this once.
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { vapidKeys } from './lib.js';

const target = fileURLToPath(new URL('.vapid-private.jwk', import.meta.url));
if (existsSync(target)) {
  console.error(`${target} already exists. Delete it first if you really want a new key pair.`);
  process.exit(1);
}
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
writeFileSync(target, JSON.stringify(jwk), { mode: 0o600 });
console.log(`Public key: ${(await vapidKeys(jwk)).publicKey}`);
