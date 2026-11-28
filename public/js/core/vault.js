// Optional encryption of private records with a key protected by the passcode.
// A random AES-GCM data key encrypts records. The passcode only wraps that key, so changing the
// passcode rewraps one small record instead of re-encrypting everything.
const iterations = 310_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
export const canVault = Boolean(globalThis.crypto?.subtle);

export function toBase64(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const chunks = [];
  for (let offset = 0; offset < view.length; offset += 0x8000) {
    chunks.push(String.fromCharCode(...view.subarray(offset, offset + 0x8000)));
  }
  return btoa(chunks.join(''));
}

export function fromBase64(value) {
  const decoded = atob(value);
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index++) bytes[index] = decoded.charCodeAt(index);
  return bytes;
}

async function wrappingKey(passcode, salt, rounds) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(passcode), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: rounds, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
}

async function wrap(key, passcode) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrapper = await wrappingKey(passcode, salt, iterations);
  const wrapped = await crypto.subtle.wrapKey('raw', key, wrapper, { name: 'AES-GCM', iv });
  return { salt: toBase64(salt), iv: toBase64(iv), wrapped: toBase64(wrapped), iterations };
}

// Returns the stored vault record and the data key for this session.
export async function createVault(passcode) {
  if (!canVault) throw new Error('Open Newleaf over HTTPS to encrypt your writing.');
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  return { record: await wrap(key, passcode), key };
}

// Unwraps the data key. Throws when the passcode is wrong.
export async function openVault(record, passcode, { extractable = false } = {}) {
  const wrapper = await wrappingKey(passcode, fromBase64(record.salt), record.iterations);
  try {
    return await crypto.subtle.unwrapKey('raw', fromBase64(record.wrapped), wrapper, { name: 'AES-GCM', iv: fromBase64(record.iv) },
      { name: 'AES-GCM', length: 256 }, extractable, ['encrypt', 'decrypt']);
  } catch {
    throw new Error('That passcode doesn’t match.');
  }
}

// Wraps the same data key with a new passcode.
export async function rewrapVault(record, currentPasscode, nextPasscode) {
  return wrap(await openVault(record, currentPasscode, { extractable: true }), nextPasscode);
}

// The store name and record ID are authenticated, so a sealed record can't be moved to another place.
const context = (store, id) => encoder.encode(`newleaf:${store}:${id}`);

export async function sealRecord(key, store, record) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: context(store, record.id) }, key,
    encoder.encode(JSON.stringify(record)));
  return { id: record.id, sealed: { iv: toBase64(iv), data: toBase64(data) } };
}

export async function openRecord(key, store, stored) {
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(stored.sealed.iv),
    additionalData: context(store, stored.id) }, key, fromBase64(stored.sealed.data));
  const record = JSON.parse(decoder.decode(plaintext));
  if (record?.id !== stored.id) throw new Error('A sealed record does not match its key.');
  return record;
}
