import test from 'node:test';
import assert from 'node:assert/strict';
import { createLock, matchesLock } from '../public/js/core/passcode.js';
import { milestoneCalendar, reminderCalendar } from '../public/js/modules/reminders.js';
import { sobriety } from '../public/js/core/dates.js';
import { backupDue } from '../public/js/modules/today.js';
import { inUnitedStates } from '../public/js/modules/recovery.js';
import { protectedRoute } from '../public/js/modules/privacy-lock.js';

test('a passcode lock accepts only its passcode', async () => {
  const lock = await createLock('2468');
  assert.equal(await matchesLock(lock, '2468'), true);
  assert.equal(await matchesLock(lock, '2469'), false);
  assert.equal(await matchesLock(lock, ''), false);
  await assert.rejects(createLock('12'), /at least 4/);
});

test('journal and Step Four routes are protected', () => {
  for (const route of ['journal', 'journal/2025-01-01', 'toolkit/steps/step-4/inventory', 'toolkit/steps/step-4/inventory/review',
    'check-in', 'check-in/2025-01-01', 'toolkit/steps/step-8/amends', 'toolkit/steps/step-8/amends/new']) {
    assert.equal(protectedRoute(route), true, route);
  }
  for (const route of ['today', 'toolkit/steps/step-4', 'toolkit/steps/step-8', 'journaling', 'prayers', 'meetings', 'check-ins']) {
    assert.equal(protectedRoute(route), false, route);
  }
});

test('the reminder calendar has a daily event per choice', () => {
  const calendar = reminderCalendar([{ kind: 'morning', time: '07:30' }, { kind: 'evening', time: '21:15' }], {
    now: new Date('2026-11-27T12:00:00Z'), url: route => `https://newleafapp.org/#${route}`, uid: () => 'test' });
  assert.equal(calendar.match(/BEGIN:VEVENT/g).length, 2);
  assert.match(calendar, /DTSTART:\d{8}T073000\r\n/);
  assert.match(calendar, /DTSTART:\d{8}T211500\r\n/);
  assert.match(calendar, /RRULE:FREQ=DAILY/);
  assert.ok(calendar.split('\r\n').every(line => new TextEncoder().encode(line).length <= 75), 'lines are folded');
  assert.throws(() => reminderCalendar([]), /at least one/);
  assert.throws(() => reminderCalendar([{ kind: 'morning', time: '25:00' }]), /time/);
});

test('the milestone calendar adds only upcoming milestones as all-day events', () => {
  const stats = sobriety('2026-01-01', '2026-11-27');
  const calendar = milestoneCalendar(stats.marks, {
    now: new Date(2026, 10, 27, 12), url: route => `https://newleafapp.org/#${route}`, uid: () => 'test' });
  const upcoming = stats.marks.filter(mark => mark.date > '2026-11-27');
  assert.equal(calendar.match(/BEGIN:VEVENT/g).length, upcoming.length);
  assert.match(calendar, /DTSTART;VALUE=DATE:20270101\r\nDTEND;VALUE=DATE:20270102\r\n/);
  assert.match(calendar, /SUMMARY:Newleaf: 1 year\r\n/);
  assert.doesNotMatch(calendar, /90 days/);
  assert.ok(calendar.split('\r\n').every(line => new TextEncoder().encode(line).length <= 75), 'lines are folded');
  assert.throws(() => milestoneCalendar([{ label: '24 hours', date: '2026-01-02', day: 1 }], { now: new Date(2026, 10, 27) }), /no upcoming/);
});

test('the backup reminder appears only when writing is unprotected', () => {
  const now = Date.UTC(2026, 10, 27);
  const base = { sealedCount: 0, meetings: [], lastBackup: null, backupSnooze: null };
  assert.equal(backupDue(base, now), false);
  assert.equal(backupDue({ ...base, meetings: [{ id: 'x' }] }, now), true);
  const writing = { ...base, sealedCount: 3 };
  assert.equal(backupDue(writing, now), true);
  assert.equal(backupDue({ ...writing, lastBackup: now - 5 * 86_400_000 }, now), false);
  assert.equal(backupDue({ ...writing, lastBackup: now - 40 * 86_400_000 }, now), true);
  assert.equal(backupDue({ ...writing, backupSnooze: now + 1000 }, now), false);
});

test('U.S. crisis numbers lead only in U.S. time zones', () => {
  const zone = process.env.TZ;
  try {
    process.env.TZ = 'America/Chicago';
    assert.equal(inUnitedStates(), true);
    process.env.TZ = 'Europe/London';
    assert.equal(inUnitedStates(), false);
    process.env.TZ = 'America/Toronto';
    assert.equal(inUnitedStates(), false);
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});
