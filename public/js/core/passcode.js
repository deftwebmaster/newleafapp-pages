// Passcode checks for the optional journal lock. Only a salted PBKDF2 hash is stored.
// The lock hides pages from someone using this device. It does not encrypt stored data.
const iterations = 310_000;
export const minPasscode = 4;
export const maxPasscode = 64;
export const canLock = Boolean(globalThis.crypto?.subtle);
const encoder = new TextEncoder();

const toBase64 = bytes => btoa(String.fromCharCode(...bytes));
const fromBase64 = value => Uint8Array.from(atob(value), character => character.charCodeAt(0));

async function derive(passcode, salt, rounds) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(passcode), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: rounds, hash: 'SHA-256' }, material, 256));
}

export function checkPasscodeFormat(passcode) {
  if (typeof passcode !== 'string' || passcode.length < minPasscode) throw new Error(`Use at least ${minPasscode} characters.`);
  if (passcode.length > maxPasscode) throw new Error(`Use ${maxPasscode} characters or fewer.`);
}

export async function createLock(passcode) {
  if (!canLock) throw new Error('Open Newleaf over HTTPS to set a passcode.');
  checkPasscodeFormat(passcode);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: toBase64(salt), hash: toBase64(await derive(passcode, salt, iterations)), iterations };
}

export async function matchesLock(lock, passcode) {
  if (!canLock || !lock || typeof passcode !== 'string' || !passcode || passcode.length > maxPasscode) return false;
  const expected = fromBase64(lock.hash);
  const actual = await derive(passcode, fromBase64(lock.salt), lock.iterations);
  let difference = expected.length ^ actual.length;
  for (let index = 0; index < expected.length; index++) difference |= expected[index] ^ (actual[index] ?? 0);
  return difference === 0;
}
