import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyIndex, durationLabel, shiftDate, sobriety } from '../public/js/core/dates.js';
import { growthStage } from '../public/js/core/growth.js';

test('milestones are sorted and include 1 week and 18 months', () => {
  const stats = sobriety('2025-01-01', '2025-01-01');
  const labels = stats.marks.map(mark => mark.label);
  assert.deepEqual(labels.slice(0, 9), ['24 hours', '1 week', '30 days', '60 days', '90 days', '6 months', '9 months', '1 year', '18 months']);
  const days = stats.marks.map(mark => mark.day);
  assert.deepEqual(days, [...days].sort((a, b) => a - b));
});

test('every growth leaf lands on a milestone day', () => {
  for (const start of ['2025-01-01', '2024-03-01', '2023-08-31', '2024-02-29', '2023-12-31']) {
    const stats = sobriety(start, start);
    assert.equal(stats.leafDays.length, 10);
    for (const day of stats.leafDays) assert.ok(stats.marks.some(mark => mark.day === day), `${start}: leaf on day ${day}`);
  }
});

test('growth leaves land on the milestone days', () => {
  const stats = sobriety('2025-01-01', '2025-07-01');
  assert.equal(stats.marks.find(mark => mark.label === '6 months').day, 181);
  assert.equal(growthStage(sobriety('2025-01-01', '2025-06-30')), 5);
  assert.equal(growthStage(stats), 6);
  assert.equal(growthStage(null), 0);
});

test('a one-year milestone across a leap day takes 366 days', () => {
  const stats = sobriety('2023-08-31', '2024-08-31');
  assert.equal(stats.days, 366);
  assert.equal(stats.reachedToday.label, '1 year');
  assert.equal(durationLabel(stats), '1 year');
});

test('the daily prayer rotation reaches every prayer', () => {
  for (const length of [1, 2, 7, 14, 16, 21, 28, 35, 105]) {
    const seen = new Set(Array.from({ length: length * 2 }, (_, day) => dailyIndex(20_000 + day, length)));
    assert.equal(seen.size, length, `${length} prayers`);
  }
  assert.equal(dailyIndex(5, 0), -1);
  assert.ok(dailyIndex(-3, 16) >= 0);
});

test('shiftDate crosses months, years and leap days', () => {
  assert.equal(shiftDate('2024-02-28', 1), '2024-02-29');
  assert.equal(shiftDate('2023-02-28', 1), '2023-03-01');
  assert.equal(shiftDate('2025-12-31', 2), '2026-01-02');
  assert.equal(shiftDate('nope', 1), null);
});
