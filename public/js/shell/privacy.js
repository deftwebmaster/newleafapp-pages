// Passcode, encryption, backups and clearing data.
import { config } from '../config.js';
import { canEncrypt, encryptBackup, maxPassphrase, minPassphrase, readBackup, unlockBackup } from '../core/backup.js';
import { homeScreenApp, saveFile } from '../core/files.js';
import { checkPasscodeFormat, createLock, matchesLock } from '../core/passcode.js';
import { backupSections, makeBackupSections, storagePersistence } from '../core/storage.js';
import { createVault, openVault, rewrapVault } from '../core/vault.js';
import { escape } from '../core/ui.js';
import { newJournalFilters } from '../modules/journal.js';
import { passcodeField } from '../modules/privacy-lock.js';
import { announce, app, byId, dialog, filters, isLocked, journalFilters, keepData, main, setPreferences, shell } from './context.js';
import { fileReady, openDialog } from './dialog.js';
import { cancelAllDrafts, flushDrafts, settleDrafts } from './drafts.js';

// Passcode checks slow down after repeated mistakes.
export async function verifyPasscode(passcode) {
  const wait = app.lockUntil - Date.now();
  if (wait > 0) throw new Error(`Too many attempts. Try again in ${Math.ceil(wait / 1000)} seconds.`);
  const value = String(passcode ?? '');
  if (await matchesLock(app.storage.state.lock, value)) {
    app.lockFailures = 0;
    const { vault } = app.storage.state;
    if (vault && !app.storage.unlocked) await app.storage.unlockVault(await openVault(vault, value));
    app.unlocked = true;
    return;
  }
  app.lockFailures += 1;
  if (app.lockFailures >= 5) app.lockUntil = Date.now() + 30_000 * 2 ** Math.min(app.lockFailures - 5, 5);
  throw new Error('That passcode doesn’t match.');
}

// Exports and restores include private writing, so they ask for the passcode while locked.
const lockedField = () => isLocked() ? passcodeField('lock-passcode', `${config.name} passcode`) : '';
async function checkLockedField(data) {
  if (isLocked()) await verifyPasscode(data.get('lock-passcode'));
}

function exportBackup(origin) {
  openDialog({ title: 'Create an encrypted backup', origin, confirm: 'Create backup',
    body: `<p>Choose what to include. Keep the password somewhere safe. You’ll need it to restore this file.</p>
      <fieldset class="backup-sections"><legend>Include in this backup</legend>
      ${Object.entries(backupSections).map(([key, label]) =>
        `<label class="check-field"><input type="checkbox" name="section" value="${key}" checked> ${label}</label>`).join('')}
      </fieldset>
      ${lockedField()}
      <label class="field"><span>Backup password</span><input type="password" name="password" autocomplete="new-password" minlength="${minPassphrase}" maxlength="${maxPassphrase}" required data-initial-focus></label>
      <p class="muted">Use a password or passphrase with at least ${minPassphrase} characters.</p>
      <label class="field"><span>Confirm password</span><input type="password" name="confirm-password" autocomplete="new-password" minlength="${minPassphrase}" maxlength="${maxPassphrase}" required></label>`,
    submit: async data => {
      const sections = data.getAll('section');
      const password = data.get('password');
      if (!sections.length) throw new Error('Choose at least one section to back up.');
      if (password !== data.get('confirm-password')) throw new Error('The passwords do not match.');
      await checkLockedField(data);
      await app.storage.refresh();
      const file = await encryptBackup(makeBackupSections(app.storage.state, sections), password);
      return fileReady({ title: 'Backup ready', file,
        intro: 'Save the file somewhere you’ll find it later, such as Files, iCloud Drive, Google Drive or another device.',
        saved: async result => {
          const done = result === 'shared' ? 'Backup shared.' : 'Backup download started.';
          try {
            await app.storage.recordBackupExport(Date.now());
            return `${done} Keep the file and its password together.`;
          } catch {
            return `${done} The backup date could not be recorded.`;
          }
        } });
    } });
}

function confirmBackup(snapshot, legacy = false) {
  const sections = Object.entries(backupSections).filter(([key]) =>
    Object.hasOwn(snapshot, key === 'profile' ? 'date' : key));
  return { title: 'Restore backup?', confirm: 'Restore backup', danger: true,
    body: `<p>This replaces the following data on this device with the contents of the backup.</p>
      <ul class="reading-list">${sections.map(([key, label]) =>
        `<li>${legacy && key === 'profile' ? 'Sobriety date, sponsor contact, preferences and favorites' : label}</li>`).join('')}</ul>
      ${lockedField()}`,
    submit: async data => {
      await checkLockedField(data);
      await app.storage.replace(snapshot);
      setPreferences();
      announce('Backup restored.');
      keepData();
    } };
}

export async function importBackup(target) {
  const origin = main.querySelector('[data-action="choose-import"]');
  const file = target.files[0];
  target.value = '';
  const { snapshot, encrypted } = await readBackup(file);
  if (!target.isConnected || dialog.open) return;
  if (snapshot) openDialog({ ...confirmBackup(snapshot, true), origin });
  else if (!canEncrypt) announce('Open Newleaf over HTTPS to use encrypted backups.');
  else openDialog({ title: 'Unlock encrypted backup', confirm: 'Unlock backup', origin,
    body: `<label class="field"><span>Backup password</span>
      <input name="password" type="password" autocomplete="off" maxlength="${maxPassphrase}" required data-initial-focus></label>`,
    submit: async data => confirmBackup(await unlockBackup(encrypted, data.get('password'))) });
}

const privateWriting = 'Your journal, check-ins, Step Four inventory, amends list and sponsee notes';

function setLock(trigger) {
  openDialog({ title: 'Set a passcode', origin: trigger, confirm: 'Set passcode',
    body: `<p>${privateWriting} will ask for this passcode when ${escape(config.name)} opens and after a minute in the background.</p>
      ${passcodeField('passcode', 'New passcode', { initial: true, create: true })}
      ${passcodeField('confirm-passcode', 'Confirm passcode', { create: true })}
      <p class="muted">There’s no way to recover a forgotten passcode. Clearing personal data removes it along with your data.</p>`,
    submit: async data => {
      const passcode = String(data.get('passcode'));
      checkPasscodeFormat(passcode);
      if (passcode !== data.get('confirm-passcode')) throw new Error('The passcodes do not match.');
      await app.storage.setLock(await createLock(passcode));
      app.unlocked = true;
      announce('Passcode set.');
    } });
}

function changeLock(trigger) {
  openDialog({ title: 'Change passcode', origin: trigger, confirm: 'Change passcode',
    body: `${passcodeField('current', 'Current passcode', { initial: true })}
      ${passcodeField('passcode', 'New passcode', { create: true })}
      ${passcodeField('confirm-passcode', 'Confirm new passcode', { create: true })}`,
    submit: async data => {
      const passcode = String(data.get('passcode'));
      checkPasscodeFormat(passcode);
      if (passcode !== data.get('confirm-passcode')) throw new Error('The new passcodes do not match.');
      const current = String(data.get('current'));
      await verifyPasscode(current);
      // With encryption on, the same data key is rewrapped with the new passcode.
      // Both are prepared first, then saved together.
      const { vault } = app.storage.state;
      const nextVault = vault ? await rewrapVault(vault, current, passcode) : null;
      await app.storage.changePasscode(await createLock(passcode), nextVault);
      announce('Passcode changed.');
    } });
}

function removeLock(trigger) {
  openDialog({ title: 'Remove passcode?', origin: trigger, confirm: 'Remove passcode', danger: true,
    body: `<p>Your private writing will open without a passcode.${app.storage.state.vault ? ' Encryption will be turned off first.' : ''}</p>
      ${passcodeField('current', 'Current passcode', { initial: true })}`,
    submit: async data => {
      await verifyPasscode(data.get('current'));
      await flushDrafts();
      if (app.storage.state.vault) await app.storage.disableVault();
      await app.storage.setLock(null);
      announce('Passcode removed.');
    } });
}

function enableVault(trigger) {
  openDialog({ title: 'Encrypt your writing', origin: trigger, confirm: 'Encrypt', danger: true,
    body: `<p>${privateWriting} will be encrypted on this device with your passcode.</p>
      <p><strong>If you forget your passcode, encrypted writing can’t be recovered</strong>, even by clearing data. Keep an encrypted backup with its own password.</p>
      ${passcodeField('current', 'Passcode', { initial: true })}`,
    submit: async data => {
      const passcode = String(data.get('current'));
      await verifyPasscode(passcode);
      await flushDrafts();
      const { record, key } = await createVault(passcode);
      await app.storage.enableVault(record, key);
      announce('Your writing is now encrypted.');
    } });
}

function disableVault(trigger) {
  openDialog({ title: 'Turn off encryption?', origin: trigger, confirm: 'Turn off encryption', danger: true,
    body: `<p>Your writing will be stored without encryption. The passcode will still hide it from view.</p>
      ${passcodeField('current', 'Passcode', { initial: true })}`,
    submit: async data => {
      await verifyPasscode(data.get('current'));
      await flushDrafts();
      await app.storage.disableVault();
      announce('Encryption turned off.');
    } });
}

// Hides private pages and forgets the encryption key until the passcode is entered again.
export async function lockApp() {
  await flushDrafts();
  app.unlocked = false;
  app.storage.lockVault();
}

export const privacyActions = {
  export: exportBackup,
  'choose-import': () => byId('import-file').click(),
  'save-file': async trigger => {
    const pendingFile = app.pendingFile;
    if (!pendingFile) return;
    const status = dialog.querySelector('.file-status');
    const result = await saveFile(pendingFile.file, { share: trigger.dataset.share === 'true' || homeScreenApp() });
    if (result === 'cancelled') return;
    const message = await pendingFile.saved(result);
    if (status?.isConnected) status.textContent = message;
    else announce(message);
  },
  'snooze-backup': async () => {
    await app.storage.snoozeBackupReminder(Date.now() + 14 * 86_400_000);
    announce('We’ll remind you again in two weeks.');
    shell.render();
  },
  'persist-storage': async () => {
    app.persistence = await storagePersistence(true);
    announce(app.persistence === 'persisted' ? 'This browser will keep Newleaf’s data.' :
      'This browser didn’t agree to keep the data. Install the app and keep a recent backup.');
    shell.render();
  },
  'set-lock': setLock,
  'change-lock': changeLock,
  'remove-lock': removeLock,
  'lock-now': async () => {
    await lockApp();
    announce('Locked.');
    shell.render({ chrome: true });
  },
  'enable-vault': enableVault,
  'disable-vault': disableVault,
  'clear-data': () => openDialog({
    title: 'Clear personal data?', body: '<p>This removes your sobriety date and history, contacts and phone list, journal, check-ins, meeting log, Step Four inventory, amends list, sponsees, all drafts, preferences, favorites, passcode, encryption and backup export date. You can save an encrypted backup first.</p>',
    confirm: 'Clear data', danger: true, submit: async () => {
      cancelAllDrafts();
      await settleDrafts();
      await Promise.allSettled(shell.beforeClear.map(run => run()));
      await app.storage.replace();
      setPreferences();
      app.unlocked = false;
      Object.assign(filters, { query: '', category: '', favorites: false });
      Object.assign(journalFilters, newJournalFilters());
      announce('Personal data cleared.');
    },
  }),
};
