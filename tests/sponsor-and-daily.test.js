// Sponsor mode, the principle of the day, milestone card messages and the meeting finder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SEALED_STORES, parseBackupSections } from '../public/js/core/storage.js';
import { shiftDate, today } from '../public/js/core/dates.js';
import { addLogEntry, checkinDue, sponseeSummary, upcomingMilestone } from '../public/js/modules/sponsees.js';
import { principleFor } from '../public/js/modules/principles.js';
import { messageLines } from '../public/js/modules/milestone-card.js';
import { mapSearchURL } from '../public/js/modules/meetings.js';
import { protectedRoute } from '../public/js/modules/privacy-lock.js';

const content = JSON.parse(readFileSync(new URL('../public/content/library.json', import.meta.url), 'utf8'));
const sponsee = (overrides = {}) => ({ id: '8d4cd2d6-1a51-44eb-bf51-2c803e8aee8b', name: 'Alex', phone: '555-0100', date: null,
  step: 3, notes: '', log: [], updated: 1, ...overrides });

test('sponsees are private, locked and restorable from a backup', () => {
  assert.ok(SEALED_STORES.includes('sponsees'));
  assert.ok(protectedRoute('sponsees') && protectedRoute('sponsees/new'));
  const restored = parseBackupSections({ sponsees: [sponsee({ phone: '', date: '2026-01-01',
    log: [{ date: '2026-02-01', note: 'Called' }, { date: '2026-03-01', note: '' }] })] }).sponsees;
  assert.deepEqual(restored[0].log.map(item => item.date), ['2026-03-01', '2026-02-01']);
  for (const bad of [{ name: '' }, { step: 13 }, { phone: '12' }, { date: shiftDate(today(), 5) }, { log: [{ date: 'soon', note: '' }] }]) {
    assert.throws(() => parseBackupSections({ sponsees: [sponsee(bad)] }), /invalid data/);
  }
});

test('check-ins are due after a week, and milestones show a week ahead', () => {
  const now = '2026-12-03';
  assert.equal(checkinDue(sponsee(), now), true);
  assert.equal(checkinDue(sponsee({ log: [{ date: '2026-11-30', note: '' }] }), now), false);
  assert.equal(checkinDue(sponsee({ log: [{ date: '2026-11-26', note: '' }] }), now), true);
  assert.deepEqual(upcomingMilestone(sponsee({ date: '2026-09-07' }), now), { label: '90 days', date: '2026-12-06', inDays: 3 });
  assert.equal(upcomingMilestone(sponsee({ date: '2026-09-04' }), now).inDays, 0);
  assert.equal(upcomingMilestone(sponsee({ date: '2026-08-01' }), now), null);
  const log = addLogEntry([{ date: '2026-12-01', note: 'a' }], { date: '2026-12-02', note: 'b' });
  assert.deepEqual(log.map(item => item.note), ['b', 'a']);
});

test('the Today summary counts sponsees without naming them', () => {
  const summary = sponseeSummary({ vaultLocked: false, sponsees: [sponsee({ name: 'Jordan Q.' }), sponsee({ id: 'x', name: 'Sam' })] });
  assert.doesNotMatch(summary, /Jordan|Sam/);
  assert.match(summary, /2 sponsees/);
  assert.match(sponseeSummary({ vaultLocked: true, sponsees: [] }), /Unlock/);
});

test('the principle of the day reaches every principle', () => {
  const seen = new Set();
  for (let day = 0; day < content.principles.length; day++) seen.add(principleFor(content, shiftDate('2026-01-01', day)).id);
  assert.equal(seen.size, content.principles.length);
  for (const item of content.principles) {
    assert.ok(item.title && item.summary && item.reflection.length && item.practice && item.question, item.id);
    if (item.step) assert.ok(content.steps.some(step => step.number === item.step), item.id);
  }
});

test('milestone card messages fit on two lines', () => {
  assert.deepEqual(messageLines('tagline'), ['Just for today.', 'Keep growing.']);
  assert.deepEqual(messageLines('none'), []);
  assert.deepEqual(messageLines('custom', '  Proud of you  '), ['Proud of you']);
  const lines = messageLines('custom', 'Six months of showing up for my kids');
  assert.equal(lines.length, 2);
  assert.equal(lines.join(' '), 'Six months of showing up for my kids');
  assert.ok(messageLines('custom', 'x'.repeat(200))[0].length <= 48);
});

test('map searches open the maps app without sending a location', () => {
  assert.equal(mapSearchURL('AA meetings', true), 'https://maps.apple.com/?q=AA%20meetings');
  assert.equal(mapSearchURL('AA meetings', false), 'https://www.google.com/maps/search/?api=1&query=AA%20meetings%20near%20me');
  for (const finder of content.meetingFinders) assert.match(finder.url, /^https:\/\//);
});
