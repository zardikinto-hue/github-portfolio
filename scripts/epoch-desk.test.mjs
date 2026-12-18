import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { convertTime, formatInZone, parseDateTimeLocalUTC, parseISO8601, parseUnix, validateTimeZone } = require('../epoch-desk.js');

test('epoch zero is the UTC epoch', () => {
  const result = convertTime({ mode: 'unix', value: '0', unit: 'seconds', timeZone: 'UTC' });
  assert.equal(result.utcIso, '1970-01-01T00:00:00.000Z');
  assert.equal(result.unixSeconds, '0');
  assert.equal(result.unixMilliseconds, '0');
});

test('negative Unix seconds keep their fractional precision', () => {
  assert.equal(parseUnix('-0.125', 'seconds'), -125);
  const result = convertTime({ mode: 'unix', value: '-0.125', unit: 'seconds', timeZone: 'UTC' });
  assert.equal(result.utcIso, '1969-12-31T23:59:59.875Z');
  assert.equal(result.unixSeconds, '-0.125');
});

test('Unix milliseconds stay explicit and do not get unit guessed', () => {
  const exampleMilliseconds = Date.UTC(2023, 10, 14, 22, 13, 20) + 123;
  const exampleValue = String(exampleMilliseconds);
  assert.equal(parseUnix(exampleValue, 'milliseconds'), exampleMilliseconds);
  assert.throws(() => parseUnix(exampleValue, 'seconds'), /looks like milliseconds/);
  assert.throws(() => parseUnix(`${Math.floor(exampleMilliseconds / 1000)}.123`, 'milliseconds'), /whole number/);
});

test('zoned ISO input converts to the same instant', () => {
  const result = convertTime({ mode: 'iso', value: '2024-03-10T02:30:00-05:00', timeZone: 'UTC' });
  assert.equal(result.utcIso, new Date(Date.UTC(2024, 2, 10, 7, 30)).toISOString());
  assert.ok(result.zoned.endsWith('07:30:00.000 GMT'));
});

test('Intl output shows the DST offset for the selected IANA zone', () => {
  const spring = formatInZone(Date.UTC(2024, 2, 10, 7, 30), 'America/New_York');
  const winter = formatInZone(Date.UTC(2024, 10, 3, 6, 30), 'America/New_York');
  assert.ok(spring.value.startsWith(new Date(Date.UTC(2024, 2, 10)).toISOString().slice(0, 10)));
  assert.ok(spring.value.endsWith('03:30:00.000 GMT-4'));
  assert.ok(winter.value.startsWith(new Date(Date.UTC(2024, 10, 3)).toISOString().slice(0, 10)));
  assert.ok(winter.value.endsWith('01:30:00.000 GMT-5'));
});

test('Unix seconds retain exact millisecond precision at the supported date limit', () => {
  const upperLimit = 8_640_000_000_000_000;
  const milliseconds = upperLimit - 1;
  const result = convertTime({ mode: 'unix', value: String(milliseconds), unit: 'milliseconds', timeZone: 'UTC' });
  const expectedWholeSeconds = [8, 639, 999, 999, 999].join('');
  assert.equal(result.unixMilliseconds, String(milliseconds));
  assert.equal(result.unixSeconds, `${expectedWholeSeconds}.999`);
  assert.equal(result.utcIso, new Date(milliseconds).toISOString());
  assert.match(result.zoned, / AD 23:59:59\.999 GMT$/);
});

test('zoned output labels dates in the BC era', () => {
  const lowerLimit = -8_640_000_000_000_000;
  const result = formatInZone(lowerLimit, 'UTC');
  assert.match(result.value, / BC 00:00:00\.000 GMT$/);
});

test('invalid normalized dates and leap seconds are rejected', () => {
  assert.throws(() => parseISO8601('2023-02-29T12:00:00Z'), /calendar date does not exist/);
  assert.throws(() => parseISO8601('2024-01-01T23:59:60Z'), /Leap seconds/);
  assert.throws(() => parseDateTimeLocalUTC('2024-04-31T12:00'), /calendar date does not exist/);
});

test('ISO values need an explicit zone and time zones must be valid', () => {
  assert.throws(() => parseISO8601('2024-01-01T12:00:00'), /explicit zone/);
  assert.throws(() => validateTimeZone('Mars/Olympus'), /recognized IANA time zone/);
  assert.throws(() => convertTime({ mode: 'unix', value: '0', unit: 'seconds', timeZone: 'Mars/Olympus' }), /recognized IANA time zone/);
});
