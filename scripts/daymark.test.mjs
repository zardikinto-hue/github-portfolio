import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  MAX_BUSINESS_DAYS, MAX_HOLIDAYS, daysInMonth, difference, formatDate, humanDate, isLeapYear, isWeekendDay,
  normalizeHolidays, parseBusinessDays, parseDate, parseHolidays, resultToJson, resultToText, shiftBusinessDays, weekdayOf,
} = require('../daymark.js');

const shiftUtc = (iso, offset) => {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day) + offset * 86400000).toISOString().slice(0, 10);
};
const series = (start, count) => Array.from({ length: count }, (_, index) => shiftUtc(start, index));
const counts = (result) => ({
  calendarDays: result.calendarDays, businessDays: result.businessDays, weekendDays: result.weekendDays,
  holidayCount: result.holidayCount, weekdayHolidayCount: result.weekdayHolidayCount, weekendHolidayCount: result.weekendHolidayCount,
});

test('leap years and month lengths follow the Gregorian rules', () => {
  assert.equal(isLeapYear(2024), true);
  assert.equal(isLeapYear(2000), true);
  assert.equal(isLeapYear(2400), true);
  assert.equal(isLeapYear(0), true);
  assert.equal(isLeapYear(2023), false);
  assert.equal(isLeapYear(1900), false);
  assert.equal(isLeapYear(2100), false);
  assert.equal(daysInMonth(2024, 2), 29);
  assert.equal(daysInMonth(1900, 2), 28);
  assert.equal(daysInMonth(2024, 4), 30);
  assert.equal(daysInMonth(2024, 12), 31);
  assert.equal(parseDate('2024-02-29').iso, '2024-02-29');
  assert.equal(parseDate('2000-02-29').iso, '2000-02-29');
  assert.equal(parseDate('2024-03-01').dayNumber - parseDate('2024-02-29').dayNumber, 1);
  assert.equal(parseDate('2023-03-01').dayNumber - parseDate('2023-02-28').dayNumber, 1);
});

test('Gregorian dates are validated strictly instead of rolling over', () => {
  for (const bad of ['2023-02-29', '1900-02-29', '2100-02-29', '2024-02-30', '2024-04-31', '2024-06-31', '2024-09-31', '2024-11-31']) {
    assert.throws(() => parseDate(bad), (error) => error.code === 'invalid-date' && /does not exist/.test(error.message));
  }
  assert.throws(() => parseDate('2023-02-29'), /2023 is not a leap year/);
  assert.throws(() => parseDate('2024-04-31'), /April has 30 days/);
  assert.throws(() => parseDate('2024-02-30'), /February has 29 days/);
  for (const bad of ['2024-00-10', '2024-13-01']) {
    assert.throws(() => parseDate(bad), (error) => error.code === 'invalid-date' && /month must be 01–12/.test(error.message));
  }
  for (const bad of ['2024-01-00', '2024-01-32']) {
    assert.throws(() => parseDate(bad), (error) => error.code === 'invalid-date' && /January has 31 days/.test(error.message));
  }
});

test('date text must be exactly YYYY-MM-DD after trimming outer whitespace', () => {
  assert.equal(parseDate(' 2024-02-29 ').iso, '2024-02-29');
  for (const bad of ['2024-2-09', '2024-02-9', '24-02-09', '2024/02/09', '2024-02-09T00:00:00Z', '2024-02-09 extra', '20240209', '2024-02-09,']) {
    assert.throws(() => parseDate(` ${bad} `), (error) => error.code === 'invalid-date-format' && error.field === 'date');
  }
  assert.throws(() => parseDate(''), (error) => error.code === 'missing-date' && /YYYY-MM-DD/.test(error.message));
  assert.throws(() => parseDate(20240229, { field: 'start', label: 'start date' }), (error) => error.code === 'missing-date' && error.field === 'start' && /start date/.test(error.message));
  assert.throws(() => parseDate('', { field: 'end', label: 'end date' }), (error) => error.code === 'missing-date' && error.field === 'end' && /end date/.test(error.message));
});

test('pure civil day numbers round-trip and weekdays match known dates', () => {
  assert.equal(parseDate('1970-01-01').dayNumber, 0);
  const weekdays = [
    ['1970-01-01', 4], ['2000-01-01', 6], ['2024-02-29', 4], ['2024-03-01', 5],
    ['2025-01-01', 3], ['2025-01-02', 4], ['2025-01-04', 6], ['2025-01-06', 1], ['2025-01-15', 3],
  ];
  for (const [iso, weekday] of weekdays) assert.equal(parseDate(iso).weekday, weekday, iso);
  assert.equal(humanDate('2025-01-02'), 'Thu, 2 Jan 2025');
  assert.equal(humanDate('2025-01-02', 'long'), 'Thursday, 2 January 2025');
  for (const iso of ['0000-01-01', '0001-12-31', '1582-10-15', '1970-01-01', '2000-02-29', '2024-02-29', '9999-12-31']) {
    const parsed = parseDate(iso);
    assert.equal(parsed.iso, iso);
    assert.equal(formatDate(parsed.dayNumber), iso);
  }
  assert.equal(parseDate('2025-01-15').dayNumber - parseDate('2025-01-02').dayNumber, 13);
  assert.equal(weekdayOf(parseDate('2025-01-04').dayNumber), 6);
  assert.equal(isWeekendDay(parseDate('2025-01-04').dayNumber), true);
  assert.equal(isWeekendDay(parseDate('2025-01-05').dayNumber), true);
  assert.equal(isWeekendDay(parseDate('2025-01-03').dayNumber), false);
  assert.equal(isWeekendDay(parseDate('2025-01-06').dayNumber), false);
});

test('difference example counts [start, end) with weekday and weekend holidays', () => {
  const result = difference({ start: '2025-01-02', end: '2025-01-15', holidays: '2025-01-06, 2025-01-11' });
  assert.equal(result.kind, 'difference');
  assert.equal(result.convention, '[start, end) - start included, end excluded');
  assert.equal(result.startWeekday, 'Thursday');
  assert.equal(result.endWeekday, 'Wednesday');
  assert.deepEqual(counts(result), { calendarDays: 13, businessDays: 8, weekendDays: 4, holidayCount: 2, weekdayHolidayCount: 1, weekendHolidayCount: 1 });
  assert.deepEqual(result.holidaysInRange, ['2025-01-06', '2025-01-11']);
  assert.deepEqual(result.listedHolidays, ['2025-01-06', '2025-01-11']);

  const plain = difference({ start: '2025-01-02', end: '2025-01-15' });
  assert.deepEqual(counts(plain), { calendarDays: 13, businessDays: 9, weekendDays: 4, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });
  assert.deepEqual(plain.holidaysInRange, []);
  assert.deepEqual(plain.listedHolidays, []);

  const messy = difference({ start: '2025-01-02', end: '2025-01-15', holidays: ' 2025-01-11\r\n2025-01-06,\n2025-01-06, ,2025-01-11 ' });
  assert.deepEqual(messy.listedHolidays, ['2025-01-06', '2025-01-11']);
  assert.deepEqual(counts(messy), counts(result));
});

test('difference is half-open: start counts, end does not, equal dates are empty', () => {
  assert.deepEqual(counts(difference({ start: '2025-01-02', end: '2025-01-03' })), { calendarDays: 1, businessDays: 1, weekendDays: 0, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });
  assert.deepEqual(counts(difference({ start: '2025-01-03', end: '2025-01-04' })), { calendarDays: 1, businessDays: 1, weekendDays: 0, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });
  assert.deepEqual(counts(difference({ start: '2025-01-04', end: '2025-01-05' })), { calendarDays: 1, businessDays: 0, weekendDays: 1, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });

  const startHoliday = difference({ start: '2025-01-02', end: '2025-01-03', holidays: '2025-01-02' });
  assert.deepEqual(counts(startHoliday), { calendarDays: 1, businessDays: 0, weekendDays: 0, holidayCount: 1, weekdayHolidayCount: 1, weekendHolidayCount: 0 });
  assert.deepEqual(startHoliday.holidaysInRange, ['2025-01-02']);

  const endHoliday = difference({ start: '2025-01-02', end: '2025-01-03', holidays: '2025-01-03' });
  assert.deepEqual(counts(endHoliday), { calendarDays: 1, businessDays: 1, weekendDays: 0, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });
  assert.deepEqual(endHoliday.holidaysInRange, []);

  const empty = difference({ start: '2025-01-04', end: '2025-01-04', holidays: '2025-01-04' });
  assert.deepEqual(counts(empty), { calendarDays: 0, businessDays: 0, weekendDays: 0, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });
  assert.deepEqual(empty.listedHolidays, ['2025-01-04']);
});

test('difference counts weekends correctly from any weekday and across year and leap boundaries', () => {
  assert.deepEqual(counts(difference({ start: '2025-01-06', end: '2025-01-13' })), { calendarDays: 7, businessDays: 5, weekendDays: 2, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });
  assert.deepEqual(counts(difference({ start: '2025-01-05', end: '2025-01-12' })), { calendarDays: 7, businessDays: 5, weekendDays: 2, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });
  assert.deepEqual(counts(difference({ start: '2025-01-04', end: '2025-01-11' })), { calendarDays: 7, businessDays: 5, weekendDays: 2, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });
  assert.deepEqual(counts(difference({ start: '2025-01-04', end: '2025-01-08' })), { calendarDays: 4, businessDays: 2, weekendDays: 2, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });

  const yearTurn = difference({ start: '2024-12-30', end: '2025-01-03' });
  assert.deepEqual(counts(yearTurn), { calendarDays: 4, businessDays: 4, weekendDays: 0, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });
  const newYearHoliday = difference({ start: '2024-12-30', end: '2025-01-03', holidays: '2025-01-01' });
  assert.deepEqual(counts(newYearHoliday), { calendarDays: 4, businessDays: 3, weekendDays: 0, holidayCount: 1, weekdayHolidayCount: 1, weekendHolidayCount: 0 });
  assert.deepEqual(counts(difference({ start: '2024-12-31', end: '2025-01-01' })), { calendarDays: 1, businessDays: 1, weekendDays: 0, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });

  assert.deepEqual(counts(difference({ start: '2024-02-28', end: '2024-03-01' })), { calendarDays: 2, businessDays: 2, weekendDays: 0, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });
  assert.deepEqual(counts(difference({ start: '2023-02-28', end: '2023-03-01' })), { calendarDays: 1, businessDays: 1, weekendDays: 0, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });
  assert.deepEqual(counts(difference({ start: '2024-02-29', end: '2024-03-04' })), { calendarDays: 4, businessDays: 2, weekendDays: 2, holidayCount: 0, weekdayHolidayCount: 0, weekendHolidayCount: 0 });
});

test('weekend holidays stay in the total without reducing business days twice, and distant holidays are ignored', () => {
  const weekendOnly = difference({ start: '2025-01-02', end: '2025-01-15', holidays: '2025-01-11' });
  assert.deepEqual(counts(weekendOnly), { calendarDays: 13, businessDays: 9, weekendDays: 4, holidayCount: 1, weekdayHolidayCount: 0, weekendHolidayCount: 1 });
  assert.deepEqual(weekendOnly.holidaysInRange, ['2025-01-11']);

  const listed = difference({ start: '2025-01-02', end: '2025-01-15', holidays: '2025-02-01\n2024-12-25\n2025-01-11' });
  assert.deepEqual(counts(listed), { calendarDays: 13, businessDays: 9, weekendDays: 4, holidayCount: 1, weekdayHolidayCount: 0, weekendHolidayCount: 1 });
  assert.deepEqual(listed.holidaysInRange, ['2025-01-11']);
  assert.deepEqual(listed.listedHolidays, ['2024-12-25', '2025-01-11', '2025-02-01']);

  const both = difference({ start: '2025-01-02', end: '2025-01-15', holidays: '2025-01-06, 2025-01-11' });
  assert.equal(both.calendarDays, both.businessDays + both.weekendDays + both.weekdayHolidayCount);
});

test('reversed ranges are rejected with swap guidance before holiday parsing', () => {
  assert.throws(
    () => difference({ start: '2025-01-15', end: '2025-01-02' }),
    (error) => error.code === 'reversed-range' && error.field === 'end' && error.fields.includes('start') && error.fields.includes('end') && /before start date/.test(error.message) && /Swap the dates/.test(error.message),
  );
  assert.throws(() => difference({ start: '2025-01-15', end: '2025-01-02', holidays: 'not-a-date' }), (error) => error.code === 'reversed-range');
  assert.throws(() => difference({ start: '', end: '2025-01-02' }), (error) => error.code === 'missing-date' && error.field === 'start');
  assert.throws(() => difference({ start: '2025-01-02', end: '2025-01-02 extra' }), (error) => error.code === 'invalid-date-format' && error.field === 'end' && /end date/.test(error.message));
  assert.throws(() => difference({ start: '2024-02-30', end: '2024-03-01' }), (error) => error.code === 'invalid-date' && error.field === 'start' && error.fields[0] === 'start');
  assert.throws(() => difference({ start: '2025-01-02', end: '2025-01-03', holidays: '2025-02-30' }), (error) => error.code === 'invalid-holiday' && error.field === 'holidays');
});

test('holiday text is split on commas and new lines, deduplicated and sorted', () => {
  assert.deepEqual(parseHolidays(''), []);
  assert.deepEqual(parseHolidays(' , \n \r\n '), []);
  assert.deepEqual(parseHolidays(null), []);
  assert.deepEqual(parseHolidays('2025-01-11,2025-01-06\n\n2025-01-06\r\n2025-01-11,'), ['2025-01-06', '2025-01-11']);
  assert.deepEqual(parseHolidays(' 2025-03-01 \t\n 2025-01-01 '), ['2025-01-01', '2025-03-01']);
  assert.deepEqual(normalizeHolidays(null), []);
  assert.deepEqual(normalizeHolidays(''), []);
  assert.deepEqual(normalizeHolidays(['2025-01-11', ' 2025-01-06 ', '2025-01-11']), ['2025-01-06', '2025-01-11']);
  assert.deepEqual(normalizeHolidays(undefined), []);
});

test('invalid holiday entries report their position and reason', () => {
  const cases = [
    ['2025-01-06, 2025-02-30', /Holiday 2/, /February has 28 days/],
    ['2025-01-06\n2025-13-01', /Holiday 2/, /month must be 01–12/],
    ['2023-02-29', /Holiday 1/, /2023 is not a leap year/],
    ['2025/01/06', /Holiday 1/, /YYYY-MM-DD/],
    ['2025-01-06 2025-01-07', /Holiday 1/, /YYYY-MM-DD/],
    ['2025-01-06;2025-01-07', /Holiday 1/, /YYYY-MM-DD/],
    ['2025-01-06, <img src=x onerror="window.__xss=1">', /Holiday 2/, /YYYY-MM-DD/],
  ];
  for (const [input, position, reason] of cases) {
    assert.throws(() => parseHolidays(input), (error) => error.code === 'invalid-holiday' && error.field === 'holidays' && position.test(error.message) && reason.test(error.message), input);
  }
  assert.throws(() => normalizeHolidays(['2025-01-01', 20250102]), (error) => error.code === 'invalid-holiday' && /Holiday 2/.test(error.message));
  assert.throws(() => normalizeHolidays(42), (error) => error.code === 'invalid-holiday' && error.field === 'holidays');
});

test('holiday lists are capped at 500 entries before deduplication', () => {
  const dates = series('2025-01-01', MAX_HOLIDAYS + 1);
  assert.equal(MAX_HOLIDAYS, 500);
  assert.equal(parseHolidays(`${dates.slice(0, MAX_HOLIDAYS).join('\n')},`).length, 500);
  assert.deepEqual(normalizeHolidays(dates.slice(0, MAX_HOLIDAYS)), dates.slice(0, MAX_HOLIDAYS));
  assert.throws(() => parseHolidays(dates.join(',')), (error) => error.code === 'too-many-holidays' && error.field === 'holidays' && /at most 500/.test(error.message));
  assert.throws(() => parseHolidays('2025-01-01,\n'.repeat(MAX_HOLIDAYS + 1)), (error) => error.code === 'too-many-holidays');
  assert.throws(() => normalizeHolidays(dates), (error) => error.code === 'too-many-holidays');
  assert.throws(() => difference({ start: '2025-01-02', end: '2025-01-15', holidays: dates.join(',') }), (error) => error.code === 'too-many-holidays');
  assert.throws(() => shiftBusinessDays({ start: '2025-01-02', days: 1, holidays: dates.join(',') }), (error) => error.code === 'too-many-holidays');
});

test('business-day moves add and subtract across holidays and weekends', () => {
  const added = shiftBusinessDays({ start: '2025-01-02', operation: 'add', days: 5, holidays: '2025-01-06, 2025-01-11' });
  assert.deepEqual(added, {
    kind: 'shift', operation: 'add', start: '2025-01-02', startWeekday: 'Thursday', businessDays: 5,
    result: '2025-01-10', resultWeekday: 'Friday', calendarDays: 8, weekendDaysSkipped: 2,
    holidaysSkipped: 1, holidaysSkippedDates: ['2025-01-06'], listedHolidays: ['2025-01-06', '2025-01-11'],
  });
  const subtracted = shiftBusinessDays({ start: '2025-01-10', operation: 'subtract', days: 5, holidays: '2025-01-06, 2025-01-11' });
  assert.deepEqual(subtracted, {
    kind: 'shift', operation: 'subtract', start: '2025-01-10', startWeekday: 'Friday', businessDays: 5,
    result: '2025-01-02', resultWeekday: 'Thursday', calendarDays: 8, weekendDaysSkipped: 2,
    holidaysSkipped: 1, holidaysSkippedDates: ['2025-01-06'], listedHolidays: ['2025-01-06', '2025-01-11'],
  });
  assert.deepEqual(
    pickShift(shiftBusinessDays({ start: '2025-01-03', operation: 'add', days: 1 })),
    { result: '2025-01-06', resultWeekday: 'Monday', calendarDays: 3, weekendDaysSkipped: 2, holidaysSkipped: 0, holidaysSkippedDates: [] },
  );
  assert.deepEqual(
    pickShift(shiftBusinessDays({ start: '2025-01-03', operation: 'add', days: 1, holidays: '2025-01-06' })),
    { result: '2025-01-07', resultWeekday: 'Tuesday', calendarDays: 4, weekendDaysSkipped: 2, holidaysSkipped: 1, holidaysSkippedDates: ['2025-01-06'] },
  );
  assert.deepEqual(
    pickShift(shiftBusinessDays({ start: '2025-01-07', operation: 'subtract', days: 1, holidays: '2025-01-06' })),
    { result: '2025-01-03', resultWeekday: 'Friday', calendarDays: 4, weekendDaysSkipped: 2, holidaysSkipped: 1, holidaysSkippedDates: ['2025-01-06'] },
  );
  assert.equal(shiftBusinessDays({ start: '2025-01-02', days: 1 }).operation, 'add');
  assert.equal(shiftBusinessDays({ start: '2025-01-02', days: 1 }).result, '2025-01-03');
});

function pickShift(result) {
  return {
    result: result.result, resultWeekday: result.resultWeekday, calendarDays: result.calendarDays,
    weekendDaysSkipped: result.weekendDaysSkipped, holidaysSkipped: result.holidaysSkipped, holidaysSkippedDates: result.holidaysSkippedDates,
  };
}

test('a weekend or holiday start date is not counted in a move', () => {
  assert.deepEqual(
    pickShift(shiftBusinessDays({ start: '2025-01-04', operation: 'add', days: 1 })),
    { result: '2025-01-06', resultWeekday: 'Monday', calendarDays: 2, weekendDaysSkipped: 1, holidaysSkipped: 0, holidaysSkippedDates: [] },
  );
  assert.deepEqual(
    pickShift(shiftBusinessDays({ start: '2025-01-05', operation: 'subtract', days: 1 })),
    { result: '2025-01-03', resultWeekday: 'Friday', calendarDays: 2, weekendDaysSkipped: 1, holidaysSkipped: 0, holidaysSkippedDates: [] },
  );
  assert.deepEqual(
    pickShift(shiftBusinessDays({ start: '2025-01-04', operation: 'add', days: 1, holidays: '2025-01-06' })),
    { result: '2025-01-07', resultWeekday: 'Tuesday', calendarDays: 3, weekendDaysSkipped: 1, holidaysSkipped: 1, holidaysSkippedDates: ['2025-01-06'] },
  );
  const startHoliday = shiftBusinessDays({ start: '2025-01-06', operation: 'add', days: 1, holidays: '2025-01-06' });
  assert.equal(startHoliday.result, '2025-01-07');
  assert.equal(startHoliday.holidaysSkipped, 0);
  assert.deepEqual(startHoliday.holidaysSkippedDates, []);
  assert.deepEqual(startHoliday.listedHolidays, ['2025-01-06']);
  const backFromHoliday = shiftBusinessDays({ start: '2025-01-06', operation: 'subtract', days: 1, holidays: '2025-01-06' });
  assert.deepEqual(pickShift(backFromHoliday), { result: '2025-01-03', resultWeekday: 'Friday', calendarDays: 3, weekendDaysSkipped: 2, holidaysSkipped: 0, holidaysSkippedDates: [] });
});

test('weekend holidays are never counted as skipped holidays in a move', () => {
  const moved = shiftBusinessDays({ start: '2025-01-02', operation: 'add', days: 2, holidays: '2025-01-04, 2025-01-11' });
  assert.equal(moved.result, '2025-01-06');
  assert.equal(moved.resultWeekday, 'Monday');
  assert.equal(moved.calendarDays, 4);
  assert.equal(moved.weekendDaysSkipped, 2);
  assert.equal(moved.holidaysSkipped, 0);
  assert.deepEqual(moved.holidaysSkippedDates, []);
  assert.deepEqual(moved.listedHolidays, ['2025-01-04', '2025-01-11']);
  const same = shiftBusinessDays({ start: '2025-01-02', operation: 'add', days: 2 });
  assert.equal(same.result, moved.result);
  assert.equal(same.calendarDays, moved.calendarDays);
});

test('N = 0 returns the start date unchanged, even on a weekend or holiday', () => {
  for (const operation of ['add', 'subtract']) {
    const zero = shiftBusinessDays({ start: '2025-01-04', operation, days: 0, holidays: '2025-01-04' });
    assert.deepEqual(zero, {
      kind: 'shift', operation, start: '2025-01-04', startWeekday: 'Saturday', businessDays: 0,
      result: '2025-01-04', resultWeekday: 'Saturday', calendarDays: 0,
      weekendDaysSkipped: 0, holidaysSkipped: 0, holidaysSkippedDates: [], listedHolidays: ['2025-01-04'],
    });
  }
  const zeroText = shiftBusinessDays({ start: '2025-01-06', operation: 'add', days: '000', holidays: '2025-01-06' });
  assert.equal(zeroText.result, '2025-01-06');
  assert.equal(zeroText.resultWeekday, 'Monday');
  assert.equal(zeroText.calendarDays, 0);
  assert.equal(zeroText.holidaysSkipped, 0);
});

test('business-day counts accept only whole numbers from 0 through 100000', () => {
  assert.equal(MAX_BUSINESS_DAYS, 100000);
  assert.equal(parseBusinessDays('0'), 0);
  assert.equal(parseBusinessDays('000'), 0);
  assert.equal(parseBusinessDays(' 5 '), 5);
  assert.equal(parseBusinessDays('0005'), 5);
  assert.equal(parseBusinessDays('100000'), 100000);
  assert.equal(parseBusinessDays('000100000'), 100000);
  assert.equal(parseBusinessDays(100000), 100000);
  assert.equal(parseBusinessDays(0), 0);
  for (const bad of ['', ' ', '-1', '+5', '1.5', '5.0', '1e3', '1 0', 'abc', '100001', '9999999', '-0', '0x10', '٥', null, undefined, -1, 1.5, 100001, NaN, Infinity]) {
    assert.throws(() => parseBusinessDays(bad), (error) => error.code === 'invalid-days' && error.field === 'days' && error.fields[0] === 'days' && /0 to 100,000/.test(error.message), String(bad));
  }
});

test('100000 business-day moves succeed and match independent UTC arithmetic', () => {
  const forward = shiftBusinessDays({ start: '2025-01-02', operation: 'add', days: '100000' });
  assert.equal(forward.result, shiftUtc('2025-01-02', 140000));
  assert.equal(forward.resultWeekday, 'Thursday');
  assert.equal(forward.calendarDays, 140000);
  assert.equal(forward.weekendDaysSkipped, 40000);
  assert.equal(forward.holidaysSkipped, 0);
  const backward = shiftBusinessDays({ start: '2024-01-02', operation: 'subtract', days: 100000 });
  assert.equal(backward.result, shiftUtc('2024-01-02', -140000));
  assert.equal(backward.resultWeekday, 'Tuesday');
  assert.equal(backward.calendarDays, 140000);
  assert.equal(backward.weekendDaysSkipped, 40000);
});

test('moves outside years 0000–9999 are rejected and the edges are respected', () => {
  assert.throws(
    () => shiftBusinessDays({ start: '9999-12-31', operation: 'add', days: 1 }),
    (error) => error.code === 'out-of-range' && error.fields.includes('start') && error.fields.includes('days') && /0000–9999/.test(error.message),
  );
  assert.throws(() => shiftBusinessDays({ start: '0000-01-01', operation: 'subtract', days: 1 }), (error) => error.code === 'out-of-range');
  assert.throws(() => shiftBusinessDays({ start: '9800-01-01', operation: 'add', days: 100000 }), (error) => error.code === 'out-of-range');
  assert.equal(shiftBusinessDays({ start: '0000-01-01', operation: 'subtract', days: 0 }).result, '0000-01-01');
  assert.equal(shiftBusinessDays({ start: '9999-12-31', operation: 'add', days: 0 }).result, '9999-12-31');
  const maxWeekday = new Date(Date.UTC(9999, 11, 31)).getUTCDay();
  if (maxWeekday >= 1 && maxWeekday <= 5) {
    const start = shiftUtc('9999-12-31', maxWeekday === 1 ? -4 : -1);
    const nearMax = shiftBusinessDays({ start, operation: 'add', days: 1 });
    assert.equal(nearMax.result, '9999-12-31');
    assert.equal(parseDate(nearMax.result).weekday, maxWeekday);
  }
});

test('shift input validation rejects bad operations, dates, days and holidays', () => {
  assert.throws(() => shiftBusinessDays({ start: '2025-01-02', operation: 'sideways', days: 1 }), (error) => error.code === 'invalid-operation' && error.field === 'operation');
  assert.throws(() => shiftBusinessDays({ start: '2025-01-02', operation: 'add', days: '100001' }), (error) => error.code === 'invalid-days' && error.field === 'days');
  assert.throws(() => shiftBusinessDays({ start: '2025-01-02', operation: 'add', days: 1, holidays: '2025-02-30' }), (error) => error.code === 'invalid-holiday' && error.field === 'holidays');
  assert.throws(() => shiftBusinessDays({ start: '2023-02-29', operation: 'add', days: 1 }), (error) => error.code === 'invalid-date' && error.field === 'start');
  assert.throws(() => shiftBusinessDays({ start: '2025-1-2', operation: 'add', days: 1 }), (error) => error.code === 'invalid-date-format' && error.field === 'start');
  assert.throws(() => shiftBusinessDays({ operation: 'add', days: 1 }), (error) => error.code === 'missing-date' && error.field === 'start');
});

test('text export is a complete plain-text report for both modes', () => {
  const diff = difference({ start: '2025-01-02', end: '2025-01-15', holidays: '2025-01-06, 2025-01-11' });
  assert.equal(resultToText(diff), [
    'Daymark - date difference',
    'Convention: [start, end) - start included, end excluded',
    'Start: 2025-01-02 (Thursday)',
    'End: 2025-01-15 (Wednesday)',
    'Calendar days: 13',
    'Business days: 8',
    'Weekend days: 4',
    'Holidays in range: 2 (1 weekday, 1 weekend)',
    'Holidays listed: 2025-01-06, 2025-01-11',
    'Holidays in range dates: 2025-01-06, 2025-01-11',
  ].join('\n'));

  const plain = resultToText(difference({ start: '2025-01-02', end: '2025-01-03' }));
  assert.ok(plain.includes('Holidays in range: 0 (0 weekday, 0 weekend)'));
  assert.ok(plain.includes('Holidays listed: none'));
  assert.ok(plain.includes('Holidays in range dates: none'));

  const moved = shiftBusinessDays({ start: '2025-01-02', operation: 'add', days: 5, holidays: '2025-01-06, 2025-01-11' });
  assert.equal(resultToText(moved), [
    'Daymark - business-day move',
    'Operation: add',
    'Start: 2025-01-02 (Thursday)',
    'Business days: 5',
    'Result: 2025-01-10 (Friday)',
    'Calendar days: 8',
    'Weekend days skipped: 2',
    'Holidays skipped: 1',
    'Holidays skipped dates: 2025-01-06',
    'Holidays listed: 2025-01-06, 2025-01-11',
  ].join('\n'));

  const zero = shiftBusinessDays({ start: '2025-01-04', operation: 'subtract', days: 0 });
  assert.ok(resultToText(zero).includes('Operation: subtract'));
  assert.ok(resultToText(zero).includes('Result: 2025-01-04 (Saturday)'));
  assert.ok(resultToText(zero).includes('Holidays skipped dates: none'));
  assert.ok(resultToText(zero).includes('Holidays listed: none'));
});

test('JSON export round-trips, escapes untrusted text and rejects missing results', () => {
  const diff = difference({ start: '2025-01-02', end: '2025-01-15', holidays: '2025-01-06, 2025-01-11' });
  const json = resultToJson(diff);
  assert.deepEqual(JSON.parse(json), diff);
  assert.ok(json.includes('\n  "kind": "difference"'));
  assert.ok(json.endsWith('}'));

  const tricky = { ...diff, note: 'line "quoted" and \'single\'\n<script>alert("x")</script> \\ backslash' };
  const parsed = JSON.parse(resultToJson(tricky));
  assert.equal(parsed.note, tricky.note);
  assert.equal(parsed.kind, 'difference');

  const moved = shiftBusinessDays({ start: '2025-01-02', operation: 'add', days: 5, holidays: '2025-01-06, 2025-01-11' });
  assert.deepEqual(JSON.parse(resultToJson(moved)), moved);

  for (const bad of [null, undefined, {}, { kind: 'other' }]) {
    assert.throws(() => resultToJson(bad), (error) => error.code === 'invalid-result');
    assert.throws(() => resultToText(bad), (error) => error.code === 'invalid-result');
  }
  assert.throws(() => difference({ start: '2025-01-02', end: '2025-01-03', holidays: '2025-01-02<script>alert(1)</script>' }), (error) => error.code === 'invalid-holiday' && /Holiday 1/.test(error.message));
  assert.throws(() => parseHolidays('2025-01-02\n<b>2025-01-03</b>'), (error) => error.code === 'invalid-holiday' && /Holiday 2/.test(error.message));
});
