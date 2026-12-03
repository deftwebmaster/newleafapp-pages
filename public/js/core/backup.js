import { parseBackupSections, parseLegacyBackup } from './storage.js';

const format = 'newleaf-encrypted-backup';
// Version 3 added the amends, meeting and check-in sections. Version 4 adds sponsees.
// Older apps refuse a newer version with an update message.
const version = 4;
const iterations = 600_000;
// Base64 grows data by a third. Leave room for the JSON wrapper.
const maxDataSize = 48 * 1024 * 1024;
const maxFileSize = 72 * 1024 * 1024;
export const maxPassphrase = 256;
export const minPassphrase = 12;
export const canEncrypt = Boolean(globalThis.crypto?.subtle);
const encoder = new TextEncoder();
const versionData = value => encoder.encode(`${format}:${value}`);

function toBase64(bytes) {
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)));
  }
  return btoa(chunks.join(''));
}

function fromBase64(value, { min, max = min }) {
  if (typeof value !== 'string' || value.length % 4 || value.length > Math.ceil(max / 3) * 4) {
    throw new Error('The encrypted backup is incomplete or damaged.');
  }
  let decoded;
  try { decoded = atob(value); } catch {
    throw new Error('The encrypted backup is incomplete or damaged.');
  }
  if (decoded.length < min || decoded.length > max) throw new Error('The encrypted backup is incomplete or damaged.');
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index++) bytes[index] = decoded.charCodeAt(index);
  return bytes;
}

async function backupKey(passphrase, salt, usage) {
  if (!canEncrypt) throw new Error('Open Newleaf over HTTPS to use encrypted backups.');
  if (!passphrase || passphrase.length > maxPassphrase) throw new Error('Enter the backup password.');
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, [usage]);
}

export async function readBackup(file) {
  if (file.size > maxFileSize) throw new Error('The backup file is too large.');
  let parsed;
  try { parsed = JSON.parse(await file.text()); } catch {
    throw new Error('This file does not contain readable JSON.');
  }
  if (parsed?.format !== format) return { snapshot: parseLegacyBackup(parsed) };
  if (![1, 2, 3, version].includes(parsed.version)) throw new Error('This backup version is unsupported. Try a newer version of Newleaf.');
  return { encrypted: {
    version: parsed.version,
    salt: fromBase64(parsed.salt, { min: 16 }),
    iv: fromBase64(parsed.iv, { min: 12 }),
    ciphertext: fromBase64(parsed.ciphertext, { min: 17, max: maxDataSize + 16 }),
  } };
}

export async function unlockBackup({ version, salt, iv, ciphertext }, passphrase) {
  const key = await backupKey(passphrase, salt, 'decrypt');
  let plaintext;
  try {
    plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: versionData(version) }, key, ciphertext);
  } catch {
    throw new Error('Could not unlock this backup. Check the password and make sure the file is intact.');
  }
  let parsed;
  try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext)); } catch {
    throw new Error('The backup contents could not be read.');
  }
  return parseBackupSections(parsed);
}

// Encrypts the chosen sections and returns a file ready to save or share.
export async function encryptBackup(sections, passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < minPassphrase) throw new Error(`Use at least ${minPassphrase} characters.`);
  // Validate the same sections here and on import so an export is always restorable.
  parseBackupSections(sections);
  const plaintext = encoder.encode(JSON.stringify(sections));
  if (plaintext.byteLength > maxDataSize) throw new Error('The backup is too large. Export the journal and Step Four sections in separate files.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await backupKey(passphrase, salt, 'encrypt');
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: versionData(version) }, key, plaintext);
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
  return new File([JSON.stringify({ format, version, salt: toBase64(salt), iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)) })], `newleaf-backup-${stamp}.json`, { type: 'application/json' });
}
