import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const api = require('../calforge.js');
const { LIMITS, EXAMPLE, parseDate, parseTime, validateEvent, escapeText, foldLine, generateUID, buildCalendar } = api;
const now = new Date(Date.UTC(2026, 0, 2, 3, 4, 5, 987));
const options = { now, uid: 'calforge-test-event' };
const build = (changes = {}, settings = options) => buildCalendar({ ...EXAMPLE, ...changes }, settings);
const unfold = (text) => text.replace(/\r\n[ \t]/g, '');
const reject = (changes, field) => {
  const result = build(changes);
  assert.equal(result.ok, false);
  assert.equal(typeof result.errors[field], 'string');
  assert.equal('output' in result, false);
  return result;
};

test('uninitialized HTML cannot submit named event fields and generation starts disabled', () => {
  const html = readFileSync(new URL('../calforge.html', import.meta.url), 'utf8');
  const form = html.match(/<form\b[^>]*\bid="calforge-form"[^>]*>[\s\S]*?<\/form>/i)?.[0];
  assert.ok(form, 'event form is present');
  assert.doesNotMatch(form, /<(?:input|select|textarea|button)\b[^>]*\sname(?:\s|=|>)/i);
  const generate = form.match(/<button\b[^>]*\bid="generate-event"[^>]*>/i)?.[0];
  assert.ok(generate, 'generation button is present');
  assert.match(generate, /\stype="submit"/i);
  assert.match(generate, /\sdisabled(?:\s|=|>)/i);
});

test('CommonJS API is frozen and has no document dependency', () => {
  assert.equal(Object.isFrozen(api), true);
  assert.equal(Object.isFrozen(LIMITS), true);
  assert.equal(Object.isFrozen(EXAMPLE), true);
  assert.equal(typeof api.initialize, 'function');
  assert.doesNotThrow(() => api.initialize({ getElementById: () => null }));
  assert.equal(build().ok, true);
});

test('strict Gregorian dates reject normalization, impossible dates and years outside bounds', () => {
  for (const value of ['', '2027-2-01', '2027-02-1', '2027-02-29', '1900-02-29', '2100-02-29', '2027-04-31', '2027-00-01', '2027-13-01', '2027-01-00', '2027-01-32', '1899-12-31', '9999-01-01', '0000-01-01', ' 2027-01-01', '2027-01-01\n', '2027-01-01T00:00:00Z', null, 2027]) assert.equal(parseDate(value), null, String(value));
  for (const value of ['1900-01-01', '2000-02-29', '2024-02-29', '2400-02-29', '9998-12-31']) assert.ok(parseDate(value), value);
  assert.equal(parseDate('2000-03-01').ordinal - parseDate('2000-02-28').ordinal, 2);
  assert.equal(parseDate('1900-03-01').ordinal - parseDate('1900-02-28').ordinal, 1);
  for (let year = 1900; year <= 2400; year += 1) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    assert.equal(Boolean(parseDate(`${year}-02-29`)), leap, String(year));
  }
  reject({ startDate: '2027-02-29' }, 'startDate');
  reject({ endDate: '9999-01-01' }, 'endDate');
});

test('times require exact minute precision and ASCII 24-hour HH:MM', () => {
  for (const value of ['', '9:00', '09:0', '24:00', '23:60', '12:00:00', '12:00Z', ' 12:00', '12:00\n', '１２:００', null]) assert.equal(parseTime(value), null, String(value));
  assert.deepEqual(parseTime('00:00'), { hour: 0, minute: 0, minutes: 0, compact: '000000' });
  assert.equal(parseTime('23:59').minutes, 1439);
  reject({ startTime: '09:00:00' }, 'startTime');
  reject({ endTime: '24:00' }, 'endTime');
});

test('UTC output has the full one-event envelope and explicit deterministic stamp and ID', () => {
  const result = build();
  assert.equal(result.ok, true);
  assert.equal(result.durationMinutes, 60);
  assert.equal(result.filename, 'calforge.ics');
  assert.equal(result.mime, 'text/calendar;charset=utf-8');
  assert.equal(result.bytes, Buffer.byteLength(result.output, 'utf8'));
  assert.equal(result.output, [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Calforge//Local calendar event//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    'UID:calforge-test-event', 'DTSTAMP:20260102T030405Z', 'DTSTART:20270415T090000Z', 'DTEND:20270415T100000Z',
    'SUMMARY:Studio planning', 'LOCATION:Workshop room', 'DESCRIPTION:Review the next project.\\nBring your notes.', 'END:VEVENT', 'END:VCALENDAR', ''
  ].join('\r\n'));
  assert.equal(build().output, result.output);
  assert.equal(result.output.includes('METHOD:'), false);
  assert.equal(result.output.includes('ORGANIZER'), false);
  assert.equal(result.output.includes('TZID'), false);
});

test('floating local preserves wall-clock values with no timezone conversion or TZID', () => {
  const result = build({ mode: 'floating', startDate: '2027-11-07', endDate: '2027-11-07', startTime: '01:15', endTime: '01:45' });
  assert.equal(result.ok, true);
  assert.equal(result.durationMinutes, 30);
  assert.match(result.output, /\r\nDTSTART:20271107T011500\r\nDTEND:20271107T014500\r\n/);
  assert.match(result.output, /DTSTAMP:20260102T030405Z/);
  assert.doesNotMatch(result.output, /TZID|VTIMEZONE/);
});

test('calendar output is identical in different system timezones including DST gaps', () => {
  const script = `const a=require(${JSON.stringify(require.resolve('../calforge.js'))});process.stdout.write(a.buildCalendar({...a.EXAMPLE,startDate:'2027-03-14',endDate:'2027-03-14',startTime:'02:10',endTime:'03:10'}, {now:new Date(Date.UTC(2026,0,2,3,4,5)),uid:'zone-test'}).output);`;
  const outputs = ['UTC', 'America/New_York', 'Pacific/Auckland'].map((TZ) => execFileSync(process.execPath, ['-e', script], { env: { ...process.env, TZ }, encoding: 'utf8' }));
  assert.equal(outputs[0], outputs[1]);
  assert.equal(outputs[1], outputs[2]);
});

test('timed end must be strictly later and crossing midnight requires an explicit end date', () => {
  reject({ endTime: EXAMPLE.startTime }, 'endDate');
  reject({ endTime: '08:59' }, 'endDate');
  reject({ endDate: '2027-04-14' }, 'endDate');
  reject({ startTime: '23:30', endTime: '00:30' }, 'endDate');
  const result = build({ startDate: '2027-12-31', endDate: '2028-01-01', startTime: '23:30', endTime: '00:30' });
  assert.equal(result.ok, true);
  assert.equal(result.durationMinutes, 60);
  assert.match(result.output, /DTEND:20280101T003000Z/);
  assert.equal(build({ startDate: '2028-02-28', endDate: '2028-03-01' }).durationMinutes, 2 * 1440 + 60);
});

test('all-day inclusive last day becomes an exclusive date with correct month, leap and year rollover', () => {
  const cases = [
    ['2027-04-15', '2027-04-15', '20270416', 1], ['2027-04-30', '2027-04-30', '20270501', 1],
    ['2028-02-28', '2028-02-29', '20280301', 2], ['1900-02-28', '1900-02-28', '19000301', 1],
    ['2000-02-28', '2000-02-28', '20000229', 1], ['2027-12-31', '2027-12-31', '20280101', 1],
    ['9998-12-31', '9998-12-31', '99990101', 1]
  ];
  for (const [startDate, endDate, exclusive, days] of cases) {
    const result = build({ mode: 'all-day', startDate, endDate, startTime: 'bad ignored', endTime: null });
    assert.equal(result.ok, true, startDate);
    assert.equal(result.durationDays, days);
    assert.match(result.output, new RegExp(`DTSTART;VALUE=DATE:${startDate.replaceAll('-', '')}\\r\\nDTEND;VALUE=DATE:${exclusive}\\r\\n`));
    assert.doesNotMatch(result.output, /DTSTART:|DTEND:|TZID|DURATION:/);
    assert.equal('startTime' in result.event, false);
    assert.equal('durationMinutes' in result, false);
  }
  reject({ mode: 'all-day', startDate: '2027-04-16', endDate: '2027-04-15' }, 'endDate');
});

test('TEXT escapes backslash, comma, semicolon and normalized CRLF/CR/LF without line injection', () => {
  const text = 'First\\part, second; third\r\nEND:VEVENT\rSUMMARY:injected\nlast';
  const result = build({ title: 'Title\\,;', location: 'Room\\,;', description: text });
  assert.equal(result.ok, true);
  const logical = unfold(result.output);
  assert.ok(logical.includes('SUMMARY:Title\\\\\\,\\;\r\n'));
  assert.ok(logical.includes('LOCATION:Room\\\\\\,\\;\r\n'));
  assert.ok(logical.includes('DESCRIPTION:First\\\\part\\, second\\; third\\nEND:VEVENT\\nSUMMARY:injected\\nlast\r\n'));
  assert.equal(logical.split('\r\n').filter((line) => line === 'END:VEVENT').length, 1);
  assert.equal(logical.split('\r\n').filter((line) => line.startsWith('SUMMARY:')).length, 1);
  assert.equal(escapeText('a\r\nb\rc\nd'), 'a\\nb\\nc\\nd');
  reject({ title: 'Title\r\nBEGIN:VEVENT' }, 'title');
  reject({ location: 'Location\nSUMMARY:injected' }, 'location');
  assert.equal(build({ title: '<script>text only</script>' }).ok, true);
});

test('empty optional text is omitted and a whitespace-only title is rejected', () => {
  const result = build({ location: '', description: '' });
  assert.doesNotMatch(result.output, /LOCATION:|DESCRIPTION:/);
  for (const title of ['', ' ', '\u2003']) reject({ title }, 'title');
  assert.equal(buildCalendar({ title: 'Event', mode: 'all-day', startDate: '2027-01-01', endDate: '2027-01-01' }, options).ok, true);
});

test('text length caps count original UTF-16 units and include whitespace and CRLF', () => {
  for (const field of ['title', 'location', 'description']) {
    assert.equal(build({ [field]: 'x'.repeat(LIMITS[field]) }).ok, true, field);
    reject({ [field]: 'x'.repeat(LIMITS[field] + 1) }, field);
    assert.equal(build({ [field]: '😀'.repeat(LIMITS[field] / 2) }).ok, true, field);
    reject({ [field]: '😀'.repeat(LIMITS[field] / 2) + 'x' }, field);
  }
  reject({ description: '\r\n'.repeat(2001) }, 'description');
  assert.equal(build({ description: '\r\n'.repeat(2000) }).event.description.length, 2000);
});

test('unpaired surrogates and forbidden controls are rejected in every text field', () => {
  for (const field of ['title', 'location', 'description']) {
    for (const broken of ['\ud800', '\udfff', 'a\ud800b', '😀\udfff', '\ud800\ud800']) reject({ [field]: broken }, field);
    for (let code = 0; code <= 0x9f; code += 1) {
      if (code >= 0x20 && code < 0x7f || field === 'description' && (code === 10 || code === 13)) continue;
      reject({ [field]: `a${String.fromCharCode(code)}b` }, field);
    }
  }
  assert.equal(build({ title: '😀 Café 漢字', description: 'one\r\ntwo\rthree\nfour' }).ok, true);
});

test('wrong types and unknown modes fail safely with no partial output', () => {
  for (const value of [null, undefined, true, [], 'event', 42]) assert.equal(buildCalendar(value, options).ok, false);
  for (const field of ['title', 'location', 'description']) for (const value of [null, 1, [], {}]) reject({ [field]: value }, field);
  for (const mode of ['', 'local', 'UTC', '__proto__', null]) reject({ mode }, 'mode');
});

test('folding uses 75 UTF-8 bytes including continuation space, with exact ASCII boundaries', () => {
  assert.equal(foldLine('a'.repeat(75)), 'a'.repeat(75));
  assert.equal(foldLine('a'.repeat(76)), 'a'.repeat(75) + '\r\n a');
  assert.equal(foldLine('a'.repeat(149)), 'a'.repeat(75) + '\r\n ' + 'a'.repeat(74));
  assert.equal(foldLine('a'.repeat(150)), 'a'.repeat(75) + '\r\n ' + 'a'.repeat(74) + '\r\n a');
  const acrossEscape = 'a'.repeat(74) + '\\,';
  assert.equal(foldLine(acrossEscape), 'a'.repeat(74) + '\\\r\n ,');
  assert.equal(unfold(foldLine(acrossEscape)), acrossEscape);
});

test('Unicode folding never splits code points and unfolds losslessly at every byte boundary', () => {
  for (let padding = 0; padding < 80; padding += 1) for (const char of ['é', '漢', '😀', 'e\u0301']) {
    const text = 'SUMMARY:' + 'x'.repeat(padding) + char.repeat(100);
    const folded = foldLine(text);
    assert.equal(unfold(folded), text);
    const lines = folded.split('\r\n');
    for (const [index, line] of lines.entries()) {
      assert.ok(Buffer.byteLength(line, 'utf8') <= 75);
      assert.equal(Buffer.from(line, 'utf8').toString('utf8'), line);
      if (index) assert.ok(line.startsWith(' '));
    }
  }
  assert.equal(foldLine('a'.repeat(71) + '😀'), 'a'.repeat(71) + '😀');
  assert.equal(foldLine('a'.repeat(72) + '😀'), 'a'.repeat(72) + '\r\n 😀');
  for (const invalid of ['a\nb', 'a\rb', '\ud800']) assert.throws(() => foldLine(invalid), TypeError);
});

test('complete output has CRLF only, trailing CRLF and bounded physical lines for longest escaped text', () => {
  const result = build({ title: '😀'.repeat(100), location: 'é'.repeat(200), description: '\\,;😀\n'.repeat(600) });
  assert.equal(result.ok, true);
  assert.ok(result.output.endsWith('\r\n'));
  assert.doesNotMatch(result.output.replaceAll('\r\n', ''), /[\r\n]/);
  for (const line of result.output.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75);
  assert.ok(unfold(result.output).includes(`DESCRIPTION:${escapeText(result.event.description)}\r\n`));
  assert.equal(result.bytes, Buffer.byteLength(result.output));
});

test('metadata must be explicit, deterministic and injection-safe', () => {
  for (const settings of [undefined, null, {}, { ...options, now: '2026-01-02' }, { ...options, now: new Date(NaN) }, { ...options, now: new Date(Date.UTC(10000, 0, 1)) }]) assert.equal(buildCalendar(EXAMPLE, settings).ok, false);
  for (const uid of ['', 'x\r\nSUMMARY:bad', 'invalid@uid', 'x y', '😀', 'x'.repeat(101), null]) assert.equal(build({}, { now, uid }).ok, false);
  assert.match(build({}, { now, uid: 'another-id' }).output, /UID:another-id\r\n/);
  assert.match(build({}, { now: new Date(Date.UTC(2028, 1, 29, 23, 59, 58)), uid: options.uid }).output, /DTSTAMP:20280229T235958Z/);
});

test('secure UID uses browser crypto only and formats its secure fallback as UUID v4', () => {
  let calls = 0;
  assert.equal(generateUID({ randomUUID: () => { calls += 1; return 'known-id'; } }), 'known-id');
  assert.equal(calls, 1);
  let fills = 0;
  const uid = generateUID({ getRandomValues: (bytes) => { fills += 1; bytes.fill(0xab); return bytes; } });
  assert.match(uid, /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/);
  assert.equal(fills, 1);
  assert.throws(() => generateUID({}), /Secure event IDs/);
});
