import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { DEFAULT_SEARCH_DAYS, MAX_RESULTS, MAX_SEARCH_DAYS, createRunFormatter, matchesCron, nextRuns, parseCron } = require('../cronwell.js');

const localDate = (year, month, day, hour = 0, minute = 0) => new Date(year, month - 1, day, hour, minute, 0, 0);
const localParts = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes()];
const asMinutes = (field) => field.values;

test('parses the five documented numeric fields and wildcard values', () => {
  const schedule = parseCron('* * * * *');
  assert.equal(schedule.kind, 'cronwell-schedule');
  assert.equal(schedule.fieldList.length, 5);
  assert.deepEqual(schedule.fieldList.map((field) => field.key), ['minute', 'hour', 'dayOfMonth', 'month', 'dayOfWeek']);
  assert.deepEqual(schedule.fields.minute.values, Array.from({ length: 60 }, (_, index) => index));
  assert.deepEqual(schedule.fields.hour.values, Array.from({ length: 24 }, (_, index) => index));
  assert.deepEqual(schedule.fields.dayOfMonth.values, Array.from({ length: 31 }, (_, index) => index + 1));
  assert.deepEqual(schedule.fields.month.values, Array.from({ length: 12 }, (_, index) => index + 1));
  assert.deepEqual(schedule.fields.dayOfWeek.values, [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(schedule.fieldList.map((field) => field.hasWildcard), [true, true, true, true, true]);
  assert.equal(schedule.dayMode, 'both-fields');
});

test('expands lists, inclusive ranges, wildcard steps, range steps and single-value steps', () => {
  const schedule = parseCron('1,5-13/4,*/30 8-10/2 2,10-14/2 */3 1,5-7');
  assert.deepEqual(asMinutes(schedule.fields.minute), [0, 1, 5, 9, 13, 30]);
  assert.deepEqual(schedule.fields.hour.values, [8, 10]);
  assert.deepEqual(schedule.fields.dayOfMonth.values, [2, 10, 12, 14]);
  assert.deepEqual(schedule.fields.month.values, [1, 4, 7, 10]);
  assert.deepEqual(schedule.fields.dayOfWeek.values, [0, 1, 5, 6]);
  assert.deepEqual(asMinutes(parseCron('5/10 * * * *').fields.minute), [5, 15, 25, 35, 45, 55]);
  assert.deepEqual(asMinutes(parseCron('3/15 * * * *').fields.minute), [3, 18, 33, 48]);
  assert.deepEqual(asMinutes(parseCron('10-20/50 * * * *').fields.minute), [10]);
});

test('strictly rejects missing fields, malformed grammar, names and out-of-range values', () => {
  for (const expression of ['', '   ', '* * * *', '* * * * * *']) {
    assert.throws(() => parseCron(expression), { code: expression.trim() ? 'field-count' : 'missing-expression' }, JSON.stringify(expression));
  }
  for (const expression of ['0 0 1 JAN *', '0 0 1 * MON']) {
    assert.throws(() => parseCron(expression), (error) => error.code === 'invalid-field', expression);
  }
  for (const expression of [
    '60 * * * *', '-1 * * * *', '+1 * * * *', '1.5 * * * *', '1e2 * * * *',
    '*/0 * * * *', '*/-2 * * * *', '*/1.5 * * * *', '1//2 * * * *', '1/2/3 * * * *',
    ',1 * * * *', '1,,2 * * * *', '2-1 * * * *', '1- * * * *', '*-2 * * * *',
    '* 24 * * *', '* * 0 * *', '* * 32 * *', '* * * 0 *', '* * * 13 *', '* * * * 8',
  ]) {
    assert.throws(() => parseCron(expression), (error) => error instanceof RangeError && error.code === 'invalid-field', expression);
  }
  assert.throws(() => parseCron(`${'0'.repeat(257)} * * * *`), { code: 'expression-too-long' });
  assert.throws(() => parseCron(null), { code: 'invalid-expression' });
});

test('day-of-week 0 and 7 both mean Sunday, including range endpoints', () => {
  const zero = parseCron('0 9 * * 0');
  const seven = parseCron('0 9 * * 7');
  const range = parseCron('0 9 * * 5-7');
  assert.deepEqual(zero.fields.dayOfWeek.values, [0]);
  assert.deepEqual(seven.fields.dayOfWeek.values, [0]);
  assert.deepEqual(range.fields.dayOfWeek.values, [0, 5, 6]);
  assert.equal(matchesCron(zero, localDate(2025, 1, 5, 9)), true);
  assert.equal(matchesCron(seven, localDate(2025, 1, 5, 9)), true);
  assert.equal(matchesCron(range, localDate(2025, 1, 6, 9)), false);
});

test('day-of-month and day-of-week use OR only when neither field contains a wildcard', () => {
  const both = parseCron('0 9 1 * 1');
  assert.equal(both.dayMode, 'either-day');
  assert.equal(matchesCron(both, localDate(2025, 9, 8, 9)), true); // Monday, not the first
  assert.equal(matchesCron(both, localDate(2025, 9, 1, 9)), true); // first, also Monday
  assert.equal(matchesCron(both, localDate(2025, 9, 2, 9)), false);

  const monday = parseCron('0 9 * * 1');
  assert.equal(monday.dayMode, 'both-fields');
  assert.equal(matchesCron(monday, localDate(2025, 9, 8, 9)), true);
  assert.equal(matchesCron(monday, localDate(2025, 9, 9, 9)), false);

  const first = parseCron('0 9 1 * *');
  assert.equal(first.dayMode, 'both-fields');
  assert.equal(matchesCron(first, localDate(2025, 9, 1, 9)), true);
  assert.equal(matchesCron(first, localDate(2025, 9, 8, 9)), false);

  assert.equal(parseCron('0 9 */1 * 1').dayMode, 'both-fields');
  assert.equal(parseCron('0 9 1-31 * 1').dayMode, 'either-day');
  const stepped = parseCron('0 9 */2 * 1');
  assert.equal(matchesCron(stepped, localDate(2025, 9, 8, 9)), false);
  assert.equal(matchesCron(stepped, localDate(2025, 9, 15, 9)), true);
  const steppedRuns = nextRuns(stepped, { after: localDate(2025, 9, 2, 9), count: 1 });
  assert.deepEqual(steppedRuns.runs.map((run) => localParts(run)), [[2025, 9, 15, 9, 0]]);
  const fullRange = nextRuns('0 9 1-31 * 1', { after: localDate(2025, 9, 2, 9), count: 3 });
  assert.deepEqual(fullRange.runs.map((run) => localParts(run)), [
    [2025, 9, 3, 9, 0], [2025, 9, 4, 9, 0], [2025, 9, 5, 9, 0],
  ]);
});

test('matcher checks every field in local time and accepts expression strings', () => {
  const expression = '15 8-10 2,10-14/2 */3 1,5-7';
  assert.equal(matchesCron(expression, localDate(2025, 1, 10, 8, 15)), true);
  assert.equal(matchesCron(expression, localDate(2025, 1, 15, 8, 15)), false);
  assert.equal(matchesCron(expression, localDate(2025, 2, 10, 8, 15)), false);
  assert.equal(matchesCron(expression, localDate(2025, 1, 10, 11, 15)), false);
  assert.equal(matchesCron(expression, localDate(2025, 1, 10, 8, 16)), false);
  assert.throws(() => matchesCron('* * * * *', '2025-01-01'), { code: 'invalid-date' });
  assert.throws(() => matchesCron('* * * * *', new Date(NaN)), { code: 'invalid-date' });
});

test('next runs are strictly after the reference instant and honor lists and steps', () => {
  const after = localDate(2025, 1, 6, 8, 1);
  const result = nextRuns('*/20 8-9 * * 1-5', { after, count: 5 });
  assert.equal(result.complete, true);
  assert.equal(result.horizonReached, false);
  assert.equal(result.count, 5);
  assert.deepEqual(result.runs.map((run) => localParts(run)), [
    [2025, 1, 6, 8, 20], [2025, 1, 6, 8, 40], [2025, 1, 6, 9, 0], [2025, 1, 6, 9, 20], [2025, 1, 6, 9, 40],
  ]);
  assert.ok(result.runs.every((run) => run.getTime() > after.getTime()));
  assert.ok(result.runs.every((run) => matchesCron('*/20 8-9 * * 1-5', run)));

  const exactMinute = nextRuns('* * * * *', { after: localDate(2025, 1, 6, 8, 0), count: 2 });
  assert.deepEqual(exactMinute.runs.map((run) => localParts(run)), [[2025, 1, 6, 8, 1], [2025, 1, 6, 8, 2]]);
});

test('next runs cross month, year and leap-day boundaries', () => {
  const newYear = nextRuns('0 0 1 1 *', { after: localDate(2025, 12, 31, 23, 59), count: 2 });
  assert.deepEqual(newYear.runs.map((run) => localParts(run)), [[2026, 1, 1, 0, 0], [2027, 1, 1, 0, 0]]);

  const leapDay = nextRuns('0 0 29 2 *', { after: localDate(2024, 3, 1), count: 1 });
  assert.deepEqual(leapDay.runs.map((run) => localParts(run)), [[2028, 2, 29, 0, 0]]);

  const monthTurn = nextRuns('0 0 1 */2 *', { after: localDate(2025, 12, 31, 23, 59), count: 2 });
  assert.deepEqual(monthTurn.runs.map((run) => localParts(run)), [[2026, 1, 1, 0, 0], [2026, 3, 1, 0, 0]]);
});

test('day matching honors OR semantics while finding upcoming runs', () => {
  const result = nextRuns('0 9 1 * 1', { after: localDate(2025, 9, 2, 9), count: 3 });
  assert.deepEqual(result.runs.map((run) => localParts(run)), [
    [2025, 9, 8, 9, 0], [2025, 9, 15, 9, 0], [2025, 9, 22, 9, 0],
  ]);
});

test('local run formatter distinguishes repeated wall-clock times at DST fall-back', () => {
  const formatter = createRunFormatter('en-US', 'America/New_York');
  const first = formatter.format(new Date(Date.UTC(2025, 10, 2, 5, 30)));
  const second = formatter.format(new Date(Date.UTC(2025, 10, 2, 6, 30)));
  assert.notEqual(first, second);
  assert.match(first, /EDT/);
  assert.match(second, /EST/);
});

test('bounded search reports no match and partial matches at its horizon', () => {
  const impossible = nextRuns('0 0 31 2 *', { after: localDate(2025, 1, 1), count: 5, maxDays: 40 });
  assert.deepEqual(impossible.runs, []);
  assert.equal(impossible.complete, false);
  assert.equal(impossible.horizonReached, true);
  assert.equal(impossible.searchedDays, 40);
  assert.equal(impossible.maxDays, 40);

  const partial = nextRuns('0 0 1 1 *', { after: localDate(2025, 1, 2), count: 3, maxDays: 730 });
  assert.deepEqual(partial.runs.map((run) => localParts(run)), [[2026, 1, 1, 0, 0], [2027, 1, 1, 0, 0]]);
  assert.equal(partial.complete, false);
  assert.equal(partial.searchedDays, 730);
});

test('run count, search horizon and schedule arguments are bounded and validated', () => {
  assert.equal(DEFAULT_SEARCH_DAYS, 1830);
  assert.equal(MAX_SEARCH_DAYS, 3660);
  assert.equal(MAX_RESULTS, 50);
  for (const count of [0, -1, 1.5, 51]) {
    assert.throws(() => nextRuns('* * * * *', { count }), (error) => error.code === 'invalid-result-count');
  }
  for (const maxDays of [0, -2, 1.5, MAX_SEARCH_DAYS + 1]) {
    assert.throws(() => nextRuns('* * * * *', { maxDays }), (error) => error.code === 'invalid-search-horizon');
  }
  assert.throws(() => nextRuns({}, { after: localDate(2025, 1, 1) }), { code: 'invalid-schedule' });
  assert.throws(() => nextRuns('* * * * *', { after: new Date(NaN) }), { code: 'invalid-date' });
});
