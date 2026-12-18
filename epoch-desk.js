const MAX_DATE_MS = 8640000000000000;
const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:?\d{2})$/;
const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$/;
const DECIMAL_PATTERN = /^[+-]?(?:(?:\d+(?:\.\d*)?)|(?:\.\d+))$/;

function problem(message, code = 'invalid-input') {
  const error = new RangeError(message);
  error.code = code;
  return error;
}

function daysInMonth(year, month) {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function validateCalendar(year, month, day, hour, minute, second, milliseconds) {
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) throw problem('That calendar date does not exist. Check the month and day.', 'invalid-calendar');
  if (hour > 23 || minute > 59 || second > 59) throw problem('Use a time from 00:00:00 through 23:59:59. Leap seconds are not accepted.', 'invalid-time');
  if (!Number.isInteger(milliseconds) || milliseconds < 0 || milliseconds > 999) throw problem('Fractional seconds must contain at most three digits.', 'invalid-fraction');
}

function buildUtcMilliseconds(year, month, day, hour, minute, second, milliseconds) {
  validateCalendar(year, month, day, hour, minute, second, milliseconds);
  const local = new Date(0);
  local.setUTCFullYear(year, month - 1, day);
  local.setUTCHours(hour, minute, second, milliseconds);
  if (local.getUTCFullYear() !== year || local.getUTCMonth() !== month - 1 || local.getUTCDate() !== day || local.getUTCHours() !== hour || local.getUTCMinutes() !== minute || local.getUTCSeconds() !== second || local.getUTCMilliseconds() !== milliseconds) throw problem('That calendar value could not be represented as a date.', 'date-overflow');
  return local.getTime();
}

function ensureDateMilliseconds(milliseconds) {
  if (!Number.isSafeInteger(milliseconds) || Math.abs(milliseconds) > MAX_DATE_MS) throw problem('That value is outside the supported date range.', 'date-overflow');
  return milliseconds;
}

function fractionMilliseconds(fraction) {
  if (!fraction) return 0;
  if (fraction.length > 3) throw problem('Fractional seconds can contain at most three digits, so no precision is silently lost.', 'invalid-fraction');
  return Number(fraction.padEnd(3, '0'));
}

function parseUnix(value, unit = 'seconds') {
  const text = String(value ?? '').trim();
  if (!DECIMAL_PATTERN.test(text)) throw problem('Enter a plain decimal Unix value. Do not include a unit, exponent or thousands separator.', 'invalid-unix');
  if (unit !== 'seconds' && unit !== 'milliseconds') throw problem('Choose seconds or milliseconds explicitly.', 'invalid-unit');
  const negative = text.startsWith('-');
  const unsigned = text.replace(/^[+-]/, '');
  const [wholePart, fraction = ''] = unsigned.split('.');
  if (unit === 'milliseconds' && fraction) throw problem('Unix milliseconds must be a whole number. Choose seconds for fractional precision.', 'invalid-unit');
  if (unit === 'seconds' && fraction.length > 3) throw problem('Unix seconds can contain at most three decimal places.', 'invalid-fraction');
  const significantWhole = (wholePart || '0').replace(/^0+/, '') || '0';
  if (unit === 'seconds' && (significantWhole.length > 13 || significantWhole.length === 13 && significantWhole >= '1000000000000')) throw problem('That value looks like milliseconds. Choose milliseconds explicitly.', 'unit-mismatch');
  let milliseconds;
  try {
    const whole = BigInt(wholePart || '0');
    const fractionMs = unit === 'seconds' ? BigInt((fraction || '').padEnd(3, '0') || '0') : 0n;
    const total = unit === 'seconds' ? whole * 1000n + fractionMs : whole;
    milliseconds = Number(negative ? -total : total);
  } catch {
    throw problem('That Unix value is too large to read safely.', 'date-overflow');
  }
  return ensureDateMilliseconds(milliseconds);
}

function parseOffset(zone) {
  if (zone === 'Z') return 0;
  const sign = zone[0] === '+' ? 1 : -1;
  const digits = zone.slice(1).replace(':', '');
  const hours = Number(digits.slice(0, 2));
  const minutes = Number(digits.slice(2, 4));
  if (hours > 23 || minutes > 59) throw problem('That UTC offset is outside the valid range.', 'invalid-zone');
  return sign * (hours * 60 + minutes);
}

function parseISO8601(value) {
  const text = String(value ?? '').trim();
  const match = ISO_PATTERN.exec(text);
  if (!match) {
    if (/^\d{4}-\d{2}-\d{2}T/.test(text) && !/(?:Z|[+-]\d{2}:?\d{2})$/.test(text)) throw problem('This ISO value needs an explicit zone: finish with Z or an offset such as +05:30.', 'missing-zone');
    throw problem('Use ISO 8601 like 2024-03-10T07:30:00Z or 2024-03-10T07:30:00-05:00.', 'invalid-iso');
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? 0);
  const milliseconds = fractionMilliseconds(match[7]);
  const localMilliseconds = buildUtcMilliseconds(year, month, day, hour, minute, second, milliseconds);
  return ensureDateMilliseconds(localMilliseconds - parseOffset(match[8]) * 60000);
}

function parseDateTimeLocalUTC(value) {
  const text = String(value ?? '').trim();
  const match = LOCAL_PATTERN.exec(text);
  if (!match) throw problem('Choose a complete calendar value. These fields are interpreted as UTC.', 'invalid-local');
  const milliseconds = fractionMilliseconds(match[7]);
  return ensureDateMilliseconds(buildUtcMilliseconds(Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6] ?? 0), milliseconds));
}

function validateTimeZone(timeZone) {
  const value = String(timeZone ?? '').trim();
  if (!value) throw problem('Choose an IANA time zone instead of leaving the zone unclear.', 'invalid-zone');
  try {
    new Intl.DateTimeFormat('en', { timeZone: value }).format(new Date(0));
  } catch {
    throw problem(`“${value}” is not a recognized IANA time zone. Try America/New_York or UTC.`, 'invalid-zone');
  }
  return value;
}

function formatParts(parts) {
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function formatInZone(milliseconds, timeZone) {
  const zone = validateTimeZone(timeZone);
  const date = new Date(ensureDateMilliseconds(milliseconds));
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    year: 'numeric', era: 'short', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    fractionalSecondDigits: 3, hourCycle: 'h23', timeZoneName: 'shortOffset',
  });
  const parts = formatParts(formatter.formatToParts(date));
  const offset = parts.timeZoneName === 'GMT+0' || parts.timeZoneName === 'GMT+00:00' ? 'GMT' : parts.timeZoneName;
  const yearValue = parts.year.padStart(4, '0');
  const era = parts.era && (parts.era !== 'AD' || Number(parts.year) > 9999) ? ` ${parts.era}` : '';
  return {
    value: `${yearValue}-${parts.month}-${parts.day}${era} ${parts.hour}:${parts.minute}:${parts.second}.${parts.fractionalSecond} ${offset}`,
    offset,
    timeZone: zone,
  };
}

function formatUnixSeconds(milliseconds) {
  const value = BigInt(milliseconds);
  if (value === 0n) return '0';
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / 1000n;
  const remainder = String(absolute % 1000n).padStart(3, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${remainder ? `.${remainder}` : ''}`;
}

function parseInput({ mode = 'unix', value, unit = 'seconds' } = {}) {
  if (mode === 'unix') return parseUnix(value, unit);
  if (mode === 'iso') return parseISO8601(value);
  if (mode === 'local') return parseDateTimeLocalUTC(value);
  throw problem('Choose one input format before converting.', 'invalid-mode');
}

function convertTime({ mode = 'unix', value, unit = 'seconds', timeZone = 'UTC' } = {}) {
  const milliseconds = parseInput({ mode, value, unit });
  const zone = validateTimeZone(timeZone);
  const date = new Date(milliseconds);
  const zoned = formatInZone(milliseconds, zone);
  return {
    mode,
    input: String(value ?? '').trim(),
    unit: mode === 'unix' ? unit : null,
    milliseconds,
    unixMilliseconds: String(milliseconds),
    unixSeconds: formatUnixSeconds(milliseconds),
    utcIso: date.toISOString(),
    timeZone: zone,
    zoned: zoned.value,
    offset: zoned.offset,
  };
}

function conversionText(result) {
  return [
    'Epoch Desk conversion',
    `UTC ISO 8601: ${result.utcIso}`,
    `Unix seconds: ${result.unixSeconds}`,
    `Unix milliseconds: ${result.unixMilliseconds}`,
    `${result.timeZone}: ${result.zoned}`,
  ].join('\n');
}

const exported = { convertTime, conversionText, formatInZone, parseDateTimeLocalUTC, parseISO8601, parseInput, parseUnix, validateTimeZone };

if (typeof module !== 'undefined' && module.exports) module.exports = exported;

if (typeof document !== 'undefined') {
  const byId = (id) => document.getElementById(id);
  const form = byId('epoch-form');
  if (form) {
    let latest = null;
    const modes = [...document.querySelectorAll('input[name="input-mode"]')];
    const fields = { unix: byId('unix-field'), iso: byId('iso-field'), local: byId('local-field') };
    const inputs = { unix: byId('unix-input'), iso: byId('iso-input'), local: byId('local-input') };
    const status = byId('form-status');
    const resultPanel = byId('result-panel');

    function setStatus(message, error = false) {
      status.textContent = message;
      status.classList.toggle('is-error', error);
    }

    function activeMode() { return modes.find((node) => node.checked)?.value ?? 'unix'; }

    function updateMode() {
      const mode = activeMode();
      Object.entries(fields).forEach(([name, field]) => {
        const active = name === mode;
        field.hidden = !active;
        inputs[name].disabled = !active;
      });
      if (mode === 'local') byId('local-input').setAttribute('aria-describedby', 'local-help');
      setStatus(mode === 'unix' ? 'Choose the unit before converting.' : mode === 'iso' ? 'A zone is required in the ISO value.' : 'Calendar fields will be interpreted as UTC.');
    }

    function selectedZone() { return byId('zone-custom').value.trim() || byId('zone-select').value; }

    function markDirty() {
      if (!latest) return;
      latest = null;
      resultPanel.hidden = true;
      setStatus('Input changed. Convert again to update the readout.');
    }

    function render(result) {
      byId('utc-iso').textContent = result.utcIso;
      byId('unix-seconds').textContent = result.unixSeconds;
      byId('unix-milliseconds').textContent = result.unixMilliseconds;
      byId('zone-heading').textContent = result.timeZone;
      byId('zone-offset').textContent = result.offset;
      byId('zoned-value').textContent = result.zoned;
      resultPanel.hidden = false;
      latest = result;
    }

    function read() {
      const mode = activeMode();
      return convertTime({ mode, value: inputs[mode].value, unit: byId('unix-unit').value, timeZone: selectedZone() });
    }

    function convert(event) {
      event?.preventDefault();
      try {
        const result = read();
        render(result);
        setStatus(`Converted to UTC and ${result.timeZone}.`);
      } catch (error) {
        resultPanel.hidden = true;
        latest = null;
        setStatus(error.message || 'That value could not be converted.', true);
      }
    }

    function fillExample() {
      modes.find((node) => node.value === 'iso').checked = true;
      byId('iso-input').value = '2024-03-10T07:30:00Z';
      byId('zone-custom').value = '';
      byId('zone-select').value = 'America/New_York';
      updateMode();
      convert();
      setStatus('Example loaded: the selected zone crosses into daylight saving time.');
    }

    function useCurrent() {
      modes.find((node) => node.value === 'unix').checked = true;
      byId('unix-unit').value = 'milliseconds';
      byId('unix-input').value = String(Date.now());
      updateMode();
      convert();
      setStatus('Current time captured at this click. It will not update automatically.');
    }

    function clearAll() {
      form.reset();
      byId('zone-custom').value = '';
      resultPanel.hidden = true;
      latest = null;
      updateMode();
      setStatus('Cleared. Ready for a timestamp or a zoned date.');
    }

    function download(content, filename, type) {
      const link = document.createElement('a');
      const url = URL.createObjectURL(new Blob([content], { type }));
      link.href = url;
      link.download = filename;
      link.hidden = true;
      document.body.appendChild(link);
      link.click();
      window.setTimeout(() => {
        link.remove();
        URL.revokeObjectURL(url);
      }, 1000);
    }

    modes.forEach((node) => node.addEventListener('change', updateMode));
    form.querySelectorAll('input, select').forEach((node) => {
      node.addEventListener('input', markDirty);
      node.addEventListener('change', markDirty);
    });
    form.addEventListener('submit', convert);
    byId('load-example').addEventListener('click', fillExample);
    byId('use-current').addEventListener('click', useCurrent);
    byId('clear').addEventListener('click', clearAll);
    byId('copy-result').addEventListener('click', async () => {
      if (!latest) return;
      try {
        if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
        await navigator.clipboard.writeText(conversionText(latest));
        setStatus('Conversion copied to the clipboard.');
      } catch { setStatus('Copy is unavailable here. Use a local download instead.', true); }
    });
    byId('download-json').addEventListener('click', () => {
      if (!latest) return;
      download(`${JSON.stringify(latest, null, 2)}\n`, 'epoch-desk-conversion.json', 'application/json');
      setStatus('JSON download prepared.');
    });
    byId('download-text').addEventListener('click', () => {
      if (!latest) return;
      download(`${conversionText(latest)}\n`, 'epoch-desk-conversion.txt', 'text/plain');
      setStatus('Text download prepared.');
    });
    updateMode();
  }
}
