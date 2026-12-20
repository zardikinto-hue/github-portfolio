(function attachCalforge(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.Calforge = api;
    if (root.document) {
      const start = () => api.initialize(root.document);
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start, { once: true });
      else start();
    }
  }
})(typeof window === 'object' ? window : null, function createCalforge() {
  'use strict';
  const LIMITS = Object.freeze({ title: 200, location: 200, description: 4000, minYear: 1900, maxYear: 9998 });
  const EXAMPLE = Object.freeze({ title: 'Studio planning', mode: 'utc', startDate: '2027-04-15', endDate: '2027-04-15', startTime: '09:00', endTime: '10:00', location: 'Workshop room', description: 'Review the next project.\nBring your notes.' });
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (value, length = 2) => String(value).padStart(length, '0');
  const isLeapYear = (year) => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthDays = (year, month) => [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  const normalizeNewlines = (text) => text.replace(/\r\n?/g, '\n');

  function hasUnpairedSurrogate(text) {
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff) {
        const next = text.charCodeAt(++i);
        if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      } else if (code >= 0xdc00 && code <= 0xdfff) return true;
    }
    return false;
  }

  function parseDate(text) {
    if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    const [year, month, day] = text.split('-').map(Number);
    if (year < LIMITS.minYear || year > LIMITS.maxYear || month < 1 || month > 12 || day < 1 || day > monthDays(year, month)) return null;
    const prior = year - 1;
    let ordinal = 365 * prior + Math.floor(prior / 4) - Math.floor(prior / 100) + Math.floor(prior / 400) + day;
    for (let m = 1; m < month; m += 1) ordinal += monthDays(year, m);
    return { year, month, day, ordinal, compact: `${pad(year, 4)}${pad(month)}${pad(day)}` };
  }

  function parseTime(text) {
    if (typeof text !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(text)) return null;
    const [hour, minute] = text.split(':').map(Number);
    return { hour, minute, minutes: hour * 60 + minute, compact: `${pad(hour)}${pad(minute)}00` };
  }

  function nextDate(date) {
    let { year, month, day } = date;
    day += 1;
    if (day > monthDays(year, month)) { day = 1; month += 1; }
    if (month > 12) { month = 1; year += 1; }
    return `${pad(year, 4)}${pad(month)}${pad(day)}`;
  }

  function validateEvent(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: { title: 'Enter an event using the form fields.' } };
    const errors = {};
    const event = {};
    for (const field of ['title', 'location', 'description']) {
      const value = input[field] === undefined && field !== 'title' ? '' : input[field];
      const label = field[0].toUpperCase() + field.slice(1);
      if (typeof value !== 'string') { errors[field] = `${label} must be text.`; continue; }
      if (value.length > LIMITS[field]) errors[field] = `${label}: use at most ${LIMITS[field].toLocaleString('en-US')} UTF-16 units.`;
      else if (hasUnpairedSurrogate(value)) errors[field] = `${label} contains an unpaired Unicode surrogate. Replace that character.`;
      else if ((field === 'description' ? /[\x00-\x09\x0b\x0c\x0e-\x1f\x7f-\x9f]/ : /[\x00-\x1f\x7f-\x9f]/).test(value)) errors[field] = `${label} contains a control character${field === 'description' ? '; only line breaks are allowed' : '; use a single line'}.`;
      else if (field === 'title' && !value.trim()) errors.title = 'Enter an event title.';
      event[field] = normalizeNewlines(value);
    }
    event.mode = input.mode;
    if (!['utc', 'floating', 'all-day'].includes(event.mode)) errors.mode = 'Choose UTC, floating local or all-day.';
    event.startDate = input.startDate;
    event.endDate = input.endDate;
    const start = parseDate(input.startDate);
    const end = parseDate(input.endDate);
    if (!start) errors.startDate = 'Enter a real start date from 1900 through 9998 (YYYY-MM-DD).';
    if (!end) errors.endDate = `Enter a real ${event.mode === 'all-day' ? 'last day' : 'end date'} from 1900 through 9998 (YYYY-MM-DD).`;
    let durationMinutes;
    let durationDays;
    if (event.mode === 'all-day') {
      if (start && end) {
        if (end.ordinal < start.ordinal) errors.endDate = 'Last day must be on or after the start date.';
        else durationDays = end.ordinal - start.ordinal + 1;
      }
    } else if (event.mode === 'utc' || event.mode === 'floating') {
      event.startTime = input.startTime;
      event.endTime = input.endTime;
      const startTime = parseTime(input.startTime);
      const endTime = parseTime(input.endTime);
      if (!startTime) errors.startTime = 'Enter a start time as HH:MM, from 00:00 through 23:59.';
      if (!endTime) errors.endTime = 'Enter an end time as HH:MM, from 00:00 through 23:59.';
      if (start && end && startTime && endTime) {
        durationMinutes = (end.ordinal - start.ordinal) * 1440 + endTime.minutes - startTime.minutes;
        if (durationMinutes <= 0) errors.endDate = 'End must be later than start. For overnight events, change the end date.';
      }
    }
    if (Object.keys(errors).length) return { ok: false, errors };
    return { ok: true, event, start, end, ...(event.mode === 'all-day' ? { durationDays } : { durationMinutes }) };
  }

  function escapeText(text) {
    return normalizeNewlines(text).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  }

  const codeBytes = (char) => { const code = char.codePointAt(0); return code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4; };
  const utf8Length = (text) => { let bytes = 0; for (const char of text) bytes += codeBytes(char); return bytes; };

  function foldLine(line) {
    if (typeof line !== 'string' || /[\r\n]/.test(line) || hasUnpairedSurrogate(line)) throw new TypeError('Fold one valid Unicode content line at a time.');
    const lines = [];
    let current = '';
    let bytes = 0;
    for (const char of line) {
      const size = codeBytes(char);
      if (bytes + size > 75) { lines.push(current); current = ' '; bytes = 1; }
      current += char;
      bytes += size;
    }
    lines.push(current);
    return lines.join('\r\n');
  }

  function generateUID(cryptoSource) {
    if (typeof cryptoSource?.randomUUID === 'function') return cryptoSource.randomUUID();
    if (typeof cryptoSource?.getRandomValues !== 'function') throw new Error('Secure event IDs are unavailable in this browser.');
    const bytes = new Uint8Array(16);
    cryptoSource.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }

  function buildCalendar(input, options = {}) {
    const result = validateEvent(input);
    if (!result.ok) return result;
    const { now, uid } = options || {};
    if (!(now instanceof Date) || !Number.isFinite(now.getTime()) || now.getUTCFullYear() < 1900 || now.getUTCFullYear() > 9999) return { ok: false, errors: { now: 'Provide a valid generation clock date from 1900 through 9999.' } };
    if (typeof uid !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(uid)) return { ok: false, errors: { uid: 'Provide a safe event ID of 1–100 ASCII letters, digits, dots, underscores or hyphens.' } };
    const stamp = `${pad(now.getUTCFullYear(), 4)}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
    const { event, start, end } = result;
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Calforge//Local calendar event//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${stamp}`];
    if (event.mode === 'all-day') lines.push(`DTSTART;VALUE=DATE:${start.compact}`, `DTEND;VALUE=DATE:${nextDate(end)}`);
    else {
      const suffix = event.mode === 'utc' ? 'Z' : '';
      lines.push(`DTSTART:${start.compact}T${parseTime(event.startTime).compact}${suffix}`, `DTEND:${end.compact}T${parseTime(event.endTime).compact}${suffix}`);
    }
    lines.push(`SUMMARY:${escapeText(event.title)}`);
    if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
    if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
    lines.push('END:VEVENT', 'END:VCALENDAR');
    const output = lines.map(foldLine).join('\r\n') + '\r\n';
    return { ...result, output, filename: 'calforge.ics', mime: 'text/calendar;charset=utf-8', bytes: utf8Length(output) };
  }

  function initialize(doc) {
    const form = doc.getElementById('calforge-form');
    if (!form || form.dataset.initialized) return;
    form.dataset.initialized = 'true';
    const win = doc.defaultView;
    const byId = (id) => doc.getElementById(id);
    const fields = { title: byId('event-title'), mode: byId('event-mode'), startDate: byId('start-date'), endDate: byId('end-date'), startTime: byId('start-time'), endTime: byId('end-time'), location: byId('event-location'), description: byId('event-description') };
    const output = byId('ics-output');
    const copy = byId('copy-event');
    const download = byId('download-event');
    const status = byId('calforge-status');
    const exportStatus = byId('export-status');
    let current = null;
    let revision = 0;
    let operation = 0;
    const readFields = () => Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value]));
    const setStatus = (text, state = 'idle') => { status.textContent = text; status.dataset.state = state; };
    const dateLabel = (date) => date ? `${date.day} ${MONTHS[date.month - 1]} ${date.year}` : 'Date not set';
    const modeNames = { utc: 'UTC', floating: 'Floating local time', 'all-day': 'All-day' };

    function clearErrors() {
      for (const [key, field] of Object.entries(fields)) { field.removeAttribute('aria-invalid'); byId(`${key}-error`).textContent = ''; }
    }

    function summary() {
      const data = readFields();
      const checked = validateEvent(data);
      const allDay = data.mode === 'all-day';
      byId('time-fields').hidden = allDay;
      fields.startTime.disabled = fields.endTime.disabled = allDay;
      byId('time-help').hidden = allDay;
      byId('end-date-label').textContent = allDay ? 'Last day' : 'End date';
      byId('date-help').textContent = allDay ? 'Dates: 1900–9998. Last day is inclusive; a one-day event uses the same date in both fields.' : 'Dates: 1900–9998. For an overnight event, set the end date to the following day.';
      byId('mode-help').textContent = allDay ? 'Dates only, with no time or time zone. Last day is inclusive; the file ends on the following day.' : data.mode === 'floating' ? 'Uses wall-clock time in the importing calendar. No time zone conversion; daylight-saving ambiguity is not solved.' : 'UTC fixes an instant worldwide. Enter UTC times, not your local clock time.';
      byId('summary-mode').textContent = modeNames[data.mode] || 'Choose a mode';
      byId('summary-title').textContent = data.title.trim() || 'Your event';
      byId('summary-start-label').textContent = allDay ? 'First day' : 'Starts';
      byId('summary-end-label').textContent = allDay ? 'Last day' : 'Ends';
      byId('summary-start-date').textContent = dateLabel(parseDate(data.startDate));
      byId('summary-end-date').textContent = dateLabel(parseDate(data.endDate));
      for (const side of ['start', 'end']) byId(`summary-${side}-time`).textContent = allDay ? 'All day' : parseTime(data[`${side}Time`]) ? `${data[`${side}Time`]}${data.mode === 'utc' ? ' UTC' : ' local'}` : 'Time not set';
      let duration = 'Complete the details to see duration.';
      if (checked.ok) {
        if (allDay) duration = `${checked.durationDays} day${checked.durationDays === 1 ? '' : 's'}, inclusive`;
        else {
          const hours = Math.floor(checked.durationMinutes / 60);
          const minutes = checked.durationMinutes % 60;
          duration = [hours ? `${hours} hour${hours === 1 ? '' : 's'}` : '', minutes ? `${minutes} minute${minutes === 1 ? '' : 's'}` : ''].filter(Boolean).join(' ');
          if (data.mode === 'floating') duration += ' by wall clock';
        }
      }
      byId('summary-duration').textContent = duration;
      byId('summary-location').textContent = data.location;
      byId('summary-state').textContent = current ? 'Generated' : 'Draft';
      byId('summary-note').textContent = current ? 'File ready. Download or copy this version.' : 'Draft only. Generate to create a file.';
    }

    function invalidate(message = 'Details changed. Generate a new calendar file for this version.') {
      revision += 1;
      operation += 1;
      current = null;
      output.value = '';
      output.disabled = copy.disabled = download.disabled = true;
      byId('output-size').textContent = 'Not generated';
      exportStatus.textContent = '';
      clearErrors();
      summary();
      setStatus(message);
    }

    function showErrors(errors) {
      let first;
      for (const [key, message] of Object.entries(errors)) if (fields[key]) {
        fields[key].setAttribute('aria-invalid', 'true');
        byId(`${key}-error`).textContent = message;
        if (!first) first = fields[key];
      }
      setStatus(`No file generated. ${Object.values(errors)[0]}`, 'invalid');
      first?.focus();
    }

    function run() {
      invalidate();
      const data = readFields();
      const checked = validateEvent(data);
      if (!checked.ok) { showErrors(checked.errors); return; }
      let result;
      try { result = buildCalendar(data, { now: new Date(), uid: generateUID(win.crypto) }); }
      catch { setStatus('No file generated. Secure event IDs are unavailable. Use a modern browser on HTTPS or localhost.', 'invalid'); return; }
      if (!result.ok) { showErrors(result.errors); return; }
      current = result;
      output.value = result.output;
      output.disabled = copy.disabled = download.disabled = false;
      byId('output-size').textContent = `${result.bytes.toLocaleString('en-US')} bytes · UTF-8`;
      summary();
      setStatus('Calendar file generated. Download .ics or copy ICS, then check the event in your calendar.', 'valid');
    }

    function load(example) {
      for (const [key, field] of Object.entries(fields)) field.value = example ? EXAMPLE[key] : key === 'mode' ? 'utc' : '';
      byId('ics-details').open = false;
      invalidate(example ? 'Fixed example restored. Review the details, then generate a calendar file.' : 'Fields cleared. Enter your event, then generate a calendar file.');
      fields.title.focus();
    }

    form.addEventListener('submit', (event) => { event.preventDefault(); run(); });
    for (const field of Object.values(fields)) {
      field.addEventListener('input', () => invalidate());
      field.addEventListener('change', () => invalidate());
      field.addEventListener('keydown', (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.isComposing && !event.repeat) { event.preventDefault(); run(); }
      });
    }
    byId('example-event').addEventListener('click', () => load(true));
    byId('clear-event').addEventListener('click', () => load(false));
    function selectPreview() { byId('ics-details').open = true; output.focus(); output.select(); }
    copy.addEventListener('click', async () => {
      if (!current) return;
      const activeRevision = revision;
      const activeOperation = ++operation;
      const text = current.output;
      const latest = () => activeRevision === revision && activeOperation === operation;
      exportStatus.textContent = 'Copying ICS…';
      try {
        if (typeof win.navigator.clipboard?.writeText !== 'function') throw new Error('Clipboard unavailable');
        await win.navigator.clipboard.writeText(text);
        if (latest()) exportStatus.textContent = 'ICS copied.';
      } catch {
        if (!latest()) return;
        selectPreview();
        exportStatus.textContent = 'Clipboard unavailable. ICS is selected; press Ctrl+C or ⌘C to copy.';
      }
    });
    download.addEventListener('click', () => {
      if (!current) return;
      operation += 1;
      let url;
      let link;
      try {
        url = win.URL.createObjectURL(new win.Blob([current.output], { type: current.mime }));
        link = doc.createElement('a');
        link.href = url;
        link.download = current.filename;
        doc.body.append(link);
        link.click();
        exportStatus.textContent = 'Calendar file download started.';
      } catch {
        selectPreview();
        exportStatus.textContent = 'Download unavailable. Copy ICS and save it as calforge.ics.';
      } finally {
        link?.remove();
        if (url) win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
      }
    });
    for (const [key, field] of Object.entries(fields)) field.value = EXAMPLE[key];
    invalidate('Review the fixed example or enter your event, then generate a calendar file.');
    byId('generate-event').disabled = false;
  }

  return Object.freeze({ LIMITS, EXAMPLE, isLeapYear, parseDate, parseTime, validateEvent, escapeText, foldLine, generateUID, buildCalendar, initialize });
});
