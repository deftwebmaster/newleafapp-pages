import test from 'node:test';
import assert from 'node:assert/strict';
import { periodDays, periodProblem, totalDays } from '../public/js/core/dates.js';
import { createVault, openRecord, openVault, rewrapVault, sealRecord } from '../public/js/core/vault.js';
import { parseBackupSections } from '../public/js/core/storage.js';
import { goalProgress } from '../public/js/modules/meetings.js';
import { suggestions } from '../public/js/modules/amends.js';
import { meetingCalendar } from '../public/js/modules/reminders.js';

const uuid = index => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

test('earlier sober time adds to the total', () => {
  assert.equal(periodDays({ start: '2025-01-10', end: '2026-10-01' }), 629);
  assert.equal(periodDays({ start: '2025-01-10', end: '2025-01-01' }), 0);
  assert.equal(totalDays('2026-10-01', [{ start: '2025-01-10', end: '2026-10-01' }], '2026-11-28'), 58 + 629);
  assert.equal(totalDays(null, [{ start: '2020-01-01', end: '2020-01-31' }], '2026-11-28'), 30);
});

test('earlier sober time cannot overlap other time', () => {
  const history = [{ start: '2024-01-01', end: '2024-06-01' }];
  assert.equal(periodProblem({ start: '2023-01-01', end: '2023-12-31' }, history, '2025-01-01'), '');
  // Touching end to start is fine.
  assert.equal(periodProblem({ start: '2024-06-01', end: '2024-12-01' }, history, '2025-01-01'), '');
  assert.equal(periodProblem({ start: '2023-01-01', end: '2024-01-01' }, history, '2025-01-01'), '');
  assert.match(periodProblem({ start: '2024-03-01', end: '2024-09-01' }, history, '2025-01-01'), /overlaps/);
  assert.match(periodProblem({ start: '2023-01-01', end: '2024-12-01' }, history, '2025-01-01'), /overlaps/);
  assert.match(periodProblem({ start: '2024-03-01', end: '2024-03-01' }, history, '2025-01-01'), /overlaps/);
  assert.match(periodProblem({ start: '2024-10-01', end: '2025-02-01' }, history, '2025-01-01'), /current sobriety date/);
  assert.equal(periodProblem({ start: '2024-10-01', end: '2025-01-01' }, history, '2025-01-01'), '');
  assert.match(periodProblem({ start: '2025-02-01', end: '2025-01-01' }, history, null), /on or before/);
});

test('encrypted records open only with their key, store and ID', async () => {
  const { record, key } = await createVault('2468');
  const entry = { id: '2026-11-20', gratitude: ['Coffee', '', ''], reflection: 'Private words' };
  const sealed = await sealRecord(key, 'journal', entry);
  assert.equal(JSON.stringify(sealed).includes('Private words'), false);
  assert.deepEqual(await openRecord(key, 'journal', sealed), entry);
  await assert.rejects(openRecord(key, 'journalDrafts', sealed));
  await assert.rejects(openRecord(key, 'journal', { ...sealed, id: '2026-11-21' }));
  await assert.rejects(openVault(record, '1357'), /doesn’t match/);
  const reopened = await openVault(record, '2468');
  assert.deepEqual(await openRecord(reopened, 'journal', sealed), entry);
});

test('changing the passcode keeps encrypted records readable', async () => {
  const { record, key } = await createVault('2468');
  const sealed = await sealRecord(key, 'checkins', { id: '2026-11-20', mood: 3 });
  const next = await rewrapVault(record, '2468', '9999');
  await assert.rejects(openVault(next, '2468'));
  assert.equal((await openRecord(await openVault(next, '9999'), 'checkins', sealed)).mood, 3);
});

test('new backup sections validate', () => {
  const snapshot = parseBackupSections({
    amends: [{ id: uuid(1), name: 'Mike', harm: 'I lied.', amend: '', status: 'willing', date: '2026-11-20', updated: 1 }],
    meetings: [{ id: uuid(2), date: '2026-11-21', name: 'Tuesday Night Group', note: '' }],
    checkins: [{ id: '2026-11-20', mood: 4, craving: 2, triggers: ['tired'], note: '', updated: 1 }],
    profile: { date: '2026-10-01', preferences: { showTotalDays: true }, favorites: [], sponsor: null, backupContact: null,
      history: [{ start: '2025-01-10', end: '2026-10-01' }], phoneList: [{ id: uuid(3), name: 'Alex', phone: '555 987 6543', role: '' }],
      homeGroup: 'Tuesday Night Group', meetingGoal: { start: '2026-11-20' } },
  });
  assert.equal(snapshot.amends[0].status, 'willing');
  assert.equal(snapshot.history.length, 1);
  assert.throws(() => parseBackupSections({ checkins: [{ id: '2026-11-20', mood: 9, craving: 2, triggers: [], note: '', updated: 1 }] }), /invalid data/);
  assert.throws(() => parseBackupSections({ amends: [{ id: uuid(1), name: '', harm: '', amend: '', status: 'willing', date: '2026-11-20', updated: 1 }] }), /invalid data/);
  // A 1.8 profile without the new fields still restores.
  const older = parseBackupSections({ profile: { date: null, preferences: {}, favorites: [], sponsor: null, backupContact: null } });
  assert.equal(Object.hasOwn(older, 'phoneList'), false);
});

test('90 in 90 counts meetings inside the window', () => {
  const meetings = ['2026-11-19', '2026-11-20', '2026-11-20', '2026-12-01', '2027-02-18'].map((date, index) => ({ id: uuid(index), date, name: 'M', note: '' }));
  const progress = goalProgress({ start: '2026-11-20' }, meetings, '2026-12-01');
  assert.deepEqual(progress, { day: 12, count: 3, end: '2027-02-17', finished: false });
  assert.equal(goalProgress({ start: '2026-11-20' }, meetings, '2027-03-01').finished, true);
  assert.equal(goalProgress(null, meetings), null);
});

test('amends suggestions come from people named in Step Four', () => {
  const inventory = [
    { worksheet: 'resentment-inventory', answers: ['My brother Mike\nHe never called', ''] },
    { worksheet: 'conduct-inventory', answers: ['Work', 'Snapped', 'My manager'] },
    { worksheet: 'fear-inventory', answers: ['Being alone'] },
    { worksheet: 'resentment-inventory', answers: ['my brother mike'] },
  ];
  assert.deepEqual(suggestions(inventory, []), ['My brother Mike', 'My manager']);
  assert.deepEqual(suggestions(inventory, [{ name: 'My Manager' }]), ['My brother Mike']);
});

test('a weekly meeting reminder repeats on its day', () => {
  const calendar = meetingCalendar({ name: 'Tuesday Night Group', weekday: 2, time: '19:30' },
    { now: new Date(2026, 10, 28, 12), url: route => `https://newleafapp.org/#${route}`, uid: () => 'test' });
  assert.match(calendar, /DTSTART:20261201T193000/);
  assert.match(calendar, /RRULE:FREQ=WEEKLY;BYDAY=TU/);
  assert.throws(() => meetingCalendar({ name: '', weekday: 2, time: '19:30' }), /meeting name/);
});
