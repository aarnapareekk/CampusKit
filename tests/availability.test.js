import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shift, suggestDates } from '../src/library.js';

// Fix the clock so calendar boundaries are reproducible on every machine.
const now = '2028-02-27';
const range = (a, b) => ({ start: shift(now, a), end: shift(now, b) });
const booked = (a, b, status = 'reserved') => ({ ...range(a, b), status });
const suggest = (busy, request) => suggestDates({ busy }, request, now);

test('preserves a three-day loan and can start inside the original range', () => {
  const next = suggest([booked(0, 0)], range(0, 2));
  assert.deepEqual(next, { start: '2028-02-28', end: '2028-03-01' });
});

test('skips gaps that are too short, regardless of booking order', () => {
  const busy = [booked(2, 2), booked(0, 0), booked(5, 7)];
  assert.deepEqual(suggest(busy, range(0, 1)), range(3, 4));
  assert.deepEqual(suggest(busy, range(0, 2)), range(8, 10));
});

test('includes the last bookable day without overrunning it', () => {
  assert.deepEqual(suggest([booked(89, 89)], range(89, 89)), range(90, 90));
  assert.equal(suggest([booked(89, 89)], range(89, 90)), null);
  assert.equal(suggest([booked(90, 90)], range(90, 90)), null);
});

test('waits for overdue gear and allows a full loan after a scheduled return', () => {
  assert.equal(suggest([booked(-3, -1, 'collected')], range(0, 1)), null);
  assert.deepEqual(suggest([booked(-1, 1, 'collected')], range(0, 13)), range(2, 15));
});

test('leaves valid free dates and invalid requests alone', () => {
  assert.equal(suggest([], range(0, 0)), null);
  for (const dates of [range(-1, 1), range(2, 1), range(0, 14), range(90, 91)]) {
    assert.equal(suggest([booked(0, 90)], dates), null);
  }
});
