import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptBackup, readBackup, unlockBackup } from '../public/js/core/backup.js';
import { latestRecordDate, parseBackupSections } from '../public/js/core/storage.js';
import { shiftDate, today } from '../public/js/core/dates.js';

const entry = (id, reflection = 'A good day.') => ({ id, gratitude: ['Coffee', '', ''], reflection });

test('an encrypted backup round-trips', async () => {
  const sections = { journal: [entry('2025-05-01')], inventory: [] };
  const file = await encryptBackup(sections, 'correct horse battery');
  assert.match(file.name, /^newleaf-backup-.+\.json$/);
  const { encrypted } = await readBackup(file);
  const restored = await unlockBackup(encrypted, 'correct horse battery');
  assert.deepEqual(restored.journal, sections.journal);
  await assert.rejects(unlockBackup(encrypted, 'wrong password!!'), /Could not unlock/);
});

test('short backup passwords are refused', async () => {
  await assert.rejects(encryptBackup({ journal: [] }, 'short'), /at least 12/);
});

test('journals larger than ten years of daily entries can be backed up', () => {
  const start = '2000-01-01';
  const journal = Array.from({ length: 5000 }, (_, index) => entry(shiftDate(start, index), ''));
  assert.equal(parseBackupSections({ journal }).journal.length, 5000);
});

test('a backup made in a time zone ahead of this one restores', () => {
  const ahead = shiftDate(today(), 1);
  assert.equal(parseBackupSections({ journal: [entry(ahead)], profile: {
    date: ahead, preferences: {}, favorites: [], sponsor: null, backupContact: null } }).journal[0].id, ahead);
  assert.equal(latestRecordDate(), shiftDate(today(), 2));
  assert.throws(() => parseBackupSections({ journal: [entry(shiftDate(today(), 3))] }), /invalid data/);
});
