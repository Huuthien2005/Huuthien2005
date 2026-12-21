import test from 'node:test';
import assert from 'node:assert/strict';
import { streaks, percentages } from './stats.mjs';

const days = counts => counts.map((count, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, count }));

test('streaks', () => {
  const s = streaks(days([1, 2, 3, 0, 1, 1, 0]));
  assert.deepEqual([s.longest.length, s.longest.from, s.longest.to], [3, '2026-01-01', '2026-01-03']);
  assert.equal(s.current.length, 2, 'an empty today keeps the streak');
  assert.equal(s.total, 8);
  assert.equal(streaks(days([1, 0, 0])).current.length, 0);
  assert.equal(streaks(days([0, 0])).longest.length, 0);
  assert.equal(streaks([]).total, 0);
});

test('percentages add up to 100', () => {
  for (const s of [{ a: 1, b: 1, c: 1 }, { a: 9999, b: 1 }, { a: 5, b: 4, c: 3, d: 2, e: 2, f: 1, g: 1, h: 1 }])
    assert.equal(percentages(s).reduce((n, r) => n + r.percent, 0), 100);
  assert.deepEqual(percentages({}), []);
});
