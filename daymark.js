const MAX_HOLIDAYS = 500;
const MAX_BUSINESS_DAYS = 100000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DIGITS_PATTERN = /^\d+$/;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function problem(message, code = 'invalid-input', field = null, fields = null) {
  const error = new RangeError(message);
  error.code = code;
  error.field = field;
  error.fields = fields ?? (field ? [field] : []);
  return error;
}

function shorten(text, limit = 28) {
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function pad4(value) { return String(value).padStart(4, '0'); }
function pad2(value) { return String(value).padStart(2, '0'); }

function isLeapYear(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(year, month) {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

// Pure proleptic Gregorian day count. Day 0 is 1970-01-01; no Date or local clock is used.
function daysFromCivil(year, month, day) {
  const y = year - (month <= 2 ? 1 : 0);
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(dayNumber) {
  const z = dayNumber + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp + (mp < 10 ? 3 : -9);
  return { year: y + (month <= 2 ? 1 : 0), month, day };
}

const MIN_DAY_NUMBER = daysFromCivil(0, 1, 1);
const MAX_DAY_NUMBER = daysFromCivil(9999, 12, 31);

function formatDate(dayNumber) {
  const { year, month, day } = civilFromDays(dayNumber);
  return `${pad4(year)}-${pad2(month)}-${pad2(day)}`;
}

function weekdayOf(dayNumber) {
  return ((dayNumber + 4) % 7 + 7) % 7;
}

function isWeekendDay(dayNumber) {
  const weekday = weekdayOf(dayNumber);
  return weekday === 0 || weekday === 6;
}

function parseDate(value, { field = 'date', label = 'date' } = {}) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw problem(`Enter a ${label} in YYYY-MM-DD format, for example 2025-01-02.`, 'missing-date', field);
  const match = DATE_PATTERN.exec(text);
  if (!match) throw problem(`“${shorten(text)}” is not a valid ${label}. Use YYYY-MM-DD with a four-digit year, two-digit month and two-digit day.`, 'invalid-date-format', field);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) throw problem(`${text} does not exist: the month must be 01–12.`, 'invalid-date', field);
  if (day < 1 || day > daysInMonth(year, month)) {
    const detail = month === 2 && day === 29 ? `${year} is not a leap year.` : `${MONTHS[month - 1]} has ${daysInMonth(year, month)} days.`;
    throw problem(`${text} does not exist in the Gregorian calendar: ${detail}`, 'invalid-date', field);
  }
  const dayNumber = daysFromCivil(year, month, day);
  return { year, month, day, iso: text, dayNumber, weekday: weekdayOf(dayNumber) };
}

function parseHolidayToken(token, index) {
  const text = String(token ?? '').trim();
  try {
    return parseDate(text, { field: 'holidays', label: 'holiday date' }).iso;
  } catch (error) {
    const reason = DATE_PATTERN.test(text) ? error.message : `“${shorten(text)}” is not in YYYY-MM-DD format.`;
    throw problem(`Holiday ${index + 1}: ${reason}`, 'invalid-holiday', 'holidays');
  }
}

function parseHolidays(text) {
  const tokens = String(text ?? '').split(/[,\r\n]+/).map((token) => token.trim()).filter(Boolean);
  if (tokens.length > MAX_HOLIDAYS) throw problem(`List at most ${MAX_HOLIDAYS} holiday entries; this list has ${tokens.length}.`, 'too-many-holidays', 'holidays');
  const unique = new Set(tokens.map((token, index) => parseHolidayToken(token, index)));
  return [...unique].sort();
}

function normalizeHolidays(value) {
  if (value == null || value === '') return [];
  if (typeof value === 'string') return parseHolidays(value);
  if (!Array.isArray(value)) throw problem('Holidays must be text or a list of YYYY-MM-DD dates.', 'invalid-holiday', 'holidays');
  if (value.length > MAX_HOLIDAYS) throw problem(`List at most ${MAX_HOLIDAYS} holiday entries; this list has ${value.length}.`, 'too-many-holidays', 'holidays');
  const unique = new Set(value.map((item, index) => parseHolidayToken(item, index)));
  return [...unique].sort();
}

function holidayDays(list) {
  return list.map((iso) => daysFromCivil(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), Number(iso.slice(8, 10))));
}

function dailyProblem() {
  return problem('Business days must be a whole number from 0 to 100,000. Use digits only; choose Subtract to move in the other direction.', 'invalid-days', 'days');
}

function parseBusinessDays(value) {
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0 || value > MAX_BUSINESS_DAYS) throw dailyProblem();
    return value;
  }
  const text = typeof value === 'string' ? value.trim() : '';
  if (!DIGITS_PATTERN.test(text)) throw dailyProblem();
  const digits = text.replace(/^0+/, '') || '0';
  if (digits.length > 6 || Number(digits) > MAX_BUSINESS_DAYS) throw dailyProblem();
  return Number(digits);
}

function humanDate(value, style = 'short') {
  const date = typeof value === 'string' ? parseDate(value, { field: 'date', label: 'date' }) : value;
  const weekdays = style === 'long' ? WEEKDAYS : WEEKDAYS_SHORT;
  const months = style === 'long' ? MONTHS : MONTHS_SHORT;
  return `${weekdays[date.weekday]}, ${date.day} ${months[date.month - 1]} ${pad4(date.year)}`;
}

function difference({ start, end, holidays = '' } = {}) {
  const startDate = parseDate(start, { field: 'start', label: 'start date' });
  const endDate = parseDate(end, { field: 'end', label: 'end date' });
  if (endDate.dayNumber < startDate.dayNumber) {
    throw problem(`End date ${endDate.iso} is before start date ${startDate.iso}. Swap the dates or choose an end date on or after the start.`, 'reversed-range', 'end', ['start', 'end']);
  }
  const listedHolidays = normalizeHolidays(holidays);
  const calendarDays = endDate.dayNumber - startDate.dayNumber;
  const fullWeeks = Math.floor(calendarDays / 7);
  const remainder = calendarDays % 7;
  let weekendDays = fullWeeks * 2;
  for (let offset = 0; offset < remainder; offset += 1) {
    if (isWeekendDay(startDate.dayNumber + offset)) weekendDays += 1;
  }
  const holidaysInRange = [];
  let weekdayHolidayCount = 0;
  let weekendHolidayCount = 0;
  const listedDays = holidayDays(listedHolidays);
  listedHolidays.forEach((iso, index) => {
    const dayNumber = listedDays[index];
    if (dayNumber < startDate.dayNumber || dayNumber >= endDate.dayNumber) return;
    holidaysInRange.push(iso);
    if (isWeekendDay(dayNumber)) weekendHolidayCount += 1; else weekdayHolidayCount += 1;
  });
  return {
    kind: 'difference',
    convention: '[start, end) - start included, end excluded',
    start: startDate.iso,
    end: endDate.iso,
    startWeekday: WEEKDAYS[startDate.weekday],
    endWeekday: WEEKDAYS[endDate.weekday],
    calendarDays,
    businessDays: calendarDays - weekendDays - weekdayHolidayCount,
    weekendDays,
    holidayCount: holidaysInRange.length,
    weekdayHolidayCount,
    weekendHolidayCount,
    holidaysInRange,
    listedHolidays,
  };
}

function shiftBusinessDays({ start, operation = 'add', days, holidays = '' } = {}) {
  const startDate = parseDate(start, { field: 'start', label: 'start date' });
  if (operation !== 'add' && operation !== 'subtract') throw problem('Choose Add or Subtract for the business-day move.', 'invalid-operation', 'operation');
  const count = parseBusinessDays(days);
  const listedHolidays = normalizeHolidays(holidays);
  const startWeekday = WEEKDAYS[startDate.weekday];
  if (count === 0) {
    return {
      kind: 'shift', operation, start: startDate.iso, startWeekday, businessDays: 0,
      result: startDate.iso, resultWeekday: startWeekday, calendarDays: 0,
      weekendDaysSkipped: 0, holidaysSkipped: 0, holidaysSkippedDates: [], listedHolidays,
    };
  }
  const blockedHolidays = new Set(holidayDays(listedHolidays));
  const step = operation === 'add' ? 1 : -1;
  let dayNumber = startDate.dayNumber;
  let moved = 0;
  let weekendDaysSkipped = 0;
  let holidaysSkipped = 0;
  const skippedDates = [];
  while (moved < count) {
    dayNumber += step;
    if (dayNumber < MIN_DAY_NUMBER || dayNumber > MAX_DAY_NUMBER) {
      throw problem(`Moving ${count} business ${count === 1 ? 'day' : 'days'} ${operation === 'add' ? 'forward' : 'back'} from ${startDate.iso} would leave the supported years 0000–9999. Choose a start date closer to the range.`, 'out-of-range', 'days', ['start', 'days']);
    }
    if (isWeekendDay(dayNumber)) { weekendDaysSkipped += 1; continue; }
    if (blockedHolidays.has(dayNumber)) { holidaysSkipped += 1; skippedDates.push(formatDate(dayNumber)); continue; }
    moved += 1;
  }
  return {
    kind: 'shift', operation, start: startDate.iso, startWeekday, businessDays: count,
    result: formatDate(dayNumber), resultWeekday: WEEKDAYS[weekdayOf(dayNumber)],
    calendarDays: Math.abs(dayNumber - startDate.dayNumber),
    weekendDaysSkipped, holidaysSkipped, holidaysSkippedDates: skippedDates.sort(), listedHolidays,
  };
}

function exportProblem() {
  return problem('There is no current Daymark result to export. Calculate a valid result first.', 'invalid-result');
}

function listOrNone(values) {
  return values && values.length ? values.join(', ') : 'none';
}

function resultToText(result) {
  if (!result || typeof result !== 'object') throw exportProblem();
  if (result.kind === 'difference') {
    return [
      'Daymark - date difference',
      'Convention: [start, end) - start included, end excluded',
      `Start: ${result.start} (${result.startWeekday})`,
      `End: ${result.end} (${result.endWeekday})`,
      `Calendar days: ${result.calendarDays}`,
      `Business days: ${result.businessDays}`,
      `Weekend days: ${result.weekendDays}`,
      `Holidays in range: ${result.holidayCount} (${result.weekdayHolidayCount} weekday, ${result.weekendHolidayCount} weekend)`,
      `Holidays listed: ${listOrNone(result.listedHolidays)}`,
      `Holidays in range dates: ${listOrNone(result.holidaysInRange)}`,
    ].join('\n');
  }
  if (result.kind === 'shift') {
    return [
      'Daymark - business-day move',
      `Operation: ${result.operation}`,
      `Start: ${result.start} (${result.startWeekday})`,
      `Business days: ${result.businessDays}`,
      `Result: ${result.result} (${result.resultWeekday})`,
      `Calendar days: ${result.calendarDays}`,
      `Weekend days skipped: ${result.weekendDaysSkipped}`,
      `Holidays skipped: ${result.holidaysSkipped}`,
      `Holidays skipped dates: ${listOrNone(result.holidaysSkippedDates)}`,
      `Holidays listed: ${listOrNone(result.listedHolidays)}`,
    ].join('\n');
  }
  throw exportProblem();
}

function resultToJson(result) {
  if (!result || typeof result !== 'object' || (result.kind !== 'difference' && result.kind !== 'shift')) throw exportProblem();
  return JSON.stringify(result, null, 2);
}

const exported = {
  MAX_BUSINESS_DAYS, MAX_HOLIDAYS, difference, formatDate, humanDate, isLeapYear, isWeekendDay,
  parseBusinessDays, parseDate, parseHolidays, normalizeHolidays, resultToJson, resultToText,
  shiftBusinessDays, weekdayOf, daysInMonth,
};

if (typeof module !== 'undefined' && module.exports) module.exports = exported;

if (typeof document !== 'undefined') {
  const byId = (id) => document.getElementById(id);
  const form = byId('daymark-form');
  if (form) {
    const PROMPT_DIFFERENCE = 'Enter a start and end date in YYYY-MM-DD, then press Calculate. The end date is excluded.';
    const PROMPT_SHIFT = 'Enter a start date and a whole number of business days from 0 to 100,000, then press Calculate.';
    const modes = [...document.querySelectorAll('input[name="mode"]')];
    const operations = [...document.querySelectorAll('input[name="operation"]')];
    const startInput = byId('start-date');
    const endInput = byId('end-date');
    const swapButton = byId('swap-dates');
    const differenceFields = byId('difference-fields');
    const shiftFields = byId('shift-fields');
    const shiftStartInput = byId('shift-start');
    const daysInput = byId('business-days');
    const holidaysInput = byId('holidays');
    const status = byId('form-status');
    const emptyPanel = byId('result-empty');
    const resultPanel = byId('result-panel');
    const differenceResult = byId('difference-result');
    const shiftResultPanel = byId('shift-result-panel');
    const copyButton = byId('copy-text');
    const textButton = byId('download-text');
    const jsonButton = byId('download-json');
    const exportButtons = [copyButton, textButton, jsonButton];
    const watched = [startInput, endInput, shiftStartInput, daysInput, holidaysInput, ...modes, ...operations];
    let latest = null;
    let lastState = status.dataset.state || 'idle';

    function setStatus(message, state = 'idle') {
      if (status.textContent === message && status.dataset.state === state) return;
      status.textContent = message;
      status.dataset.state = state;
      status.classList.toggle('is-error', state === 'error');
      lastState = state;
    }

    function plural(count, singular, pluralForm = `${singular}s`) {
      return count === 1 ? singular : pluralForm;
    }

    function activeMode() {
      return modes.find((node) => node.checked)?.value ?? 'difference';
    }

    function activeOperation() {
      return operations.find((node) => node.checked)?.value ?? 'add';
    }

    function promptForMode() {
      return activeMode() === 'difference' ? PROMPT_DIFFERENCE : PROMPT_SHIFT;
    }

    function syncChoices() {
      document.querySelectorAll('.choice-card').forEach((label) => {
        const radio = label.querySelector('input[type="radio"]');
        label.classList.toggle('is-active', Boolean(radio?.checked));
      });
    }

    function clearInvalid() {
      form.querySelectorAll('[aria-invalid]').forEach((node) => node.removeAttribute('aria-invalid'));
    }

    function markInvalid(fields, mode) {
      const map = mode === 'difference'
        ? { start: 'start-date', end: 'end-date', holidays: 'holidays' }
        : { start: 'shift-start', days: 'business-days', holidays: 'holidays', operation: ['op-add', 'op-subtract'] };
      fields.forEach((field) => {
        const target = map[field];
        const ids = Array.isArray(target) ? target : target ? [target] : [];
        ids.forEach((id) => byId(id).setAttribute('aria-invalid', 'true'));
      });
    }

    function hideResult() {
      latest = null;
      resultPanel.hidden = true;
      differenceResult.hidden = true;
      shiftResultPanel.hidden = true;
      emptyPanel.hidden = false;
      exportButtons.forEach((button) => { button.disabled = true; });
    }

    function resetOutput(message, state) {
      hideResult();
      clearInvalid();
      setStatus(message, state);
    }

    function updateMode() {
      const mode = activeMode();
      const isDifference = mode === 'difference';
      differenceFields.hidden = !isDifference;
      differenceFields.disabled = !isDifference;
      shiftFields.hidden = isDifference;
      shiftFields.disabled = isDifference;
      [startInput, endInput, swapButton].forEach((node) => { node.disabled = !isDifference; });
      [shiftStartInput, daysInput, ...operations].forEach((node) => { node.disabled = isDifference; });
      syncChoices();
      resetOutput(promptForMode(), 'idle');
    }

    function handleEdit() {
      const hadOutput = lastState === 'ready' || lastState === 'error' || lastState === 'stale';
      hideResult();
      clearInvalid();
      if (hadOutput) setStatus('Inputs changed. The previous result was cleared; calculate again.', 'stale');
      else setStatus(promptForMode(), 'idle');
    }

    function renderDifference(result) {
      byId('difference-title').textContent = `${result.businessDays} business ${plural(result.businessDays, 'day')}.`;
      byId('difference-range').textContent = `${humanDate(result.start)} → ${humanDate(result.end)}`;
      byId('diff-calendar').textContent = String(result.calendarDays);
      byId('diff-business').textContent = String(result.businessDays);
      byId('diff-weekend').textContent = String(result.weekendDays);
      byId('diff-holidays').textContent = String(result.holidayCount);
      byId('diff-holidays-note').textContent = `${result.weekdayHolidayCount} weekday · ${result.weekendHolidayCount} weekend`;
      byId('difference-formula').textContent = `${result.calendarDays} calendar ${plural(result.calendarDays, 'day')} = ${result.businessDays} business + ${result.weekendDays} weekend + ${result.weekdayHolidayCount} weekday ${plural(result.weekdayHolidayCount, 'holiday', 'holidays')}`;
    }

    function renderShift(result) {
      byId('shift-result-date').textContent = result.result;
      byId('shift-result-weekday').textContent = result.resultWeekday;
      byId('shift-range').textContent = `${humanDate(result.start, 'long')} ${result.operation === 'add' ? '+' : '−'} ${result.businessDays} business ${plural(result.businessDays, 'day')}`;
      byId('shift-calendar').textContent = String(result.calendarDays);
      byId('shift-business').textContent = String(result.businessDays);
      byId('shift-weekend').textContent = String(result.weekendDaysSkipped);
      byId('shift-holidays').textContent = String(result.holidaysSkipped);
      byId('shift-direction-note').textContent = result.businessDays === 0 ? 'start unchanged' : result.operation === 'add' ? 'forward' : 'backward';
      byId('shift-formula').textContent = result.businessDays === 0
        ? `N = 0: ${result.start} is returned unchanged, even if it falls on a weekend or a holiday.`
        : `${result.start} → ${result.result} moves ${result.calendarDays} calendar ${plural(result.calendarDays, 'day')}: ${result.weekendDaysSkipped} weekend ${plural(result.weekendDaysSkipped, 'day')} and ${result.holidaysSkipped} weekday ${plural(result.holidaysSkipped, 'holiday', 'holidays')} skipped.`;
    }

    function render(result) {
      latest = result;
      emptyPanel.hidden = true;
      resultPanel.hidden = false;
      if (result.kind === 'difference') {
        renderDifference(result);
        differenceResult.hidden = false;
        shiftResultPanel.hidden = true;
        resultPanel.setAttribute('aria-labelledby', 'difference-title');
      } else {
        renderShift(result);
        differenceResult.hidden = true;
        shiftResultPanel.hidden = false;
        resultPanel.setAttribute('aria-labelledby', 'shift-title');
      }
      exportButtons.forEach((button) => { button.disabled = false; });
    }

    function calculate(event) {
      event?.preventDefault();
      hideResult();
      clearInvalid();
      const mode = activeMode();
      try {
        if (mode === 'difference') {
          const result = difference({ start: startInput.value, end: endInput.value, holidays: holidaysInput.value });
          render(result);
          setStatus(`Calculated: ${result.businessDays} business ${plural(result.businessDays, 'day')} and ${result.calendarDays} calendar ${plural(result.calendarDays, 'day')} in [start, end).`, 'ready');
        } else {
          const result = shiftBusinessDays({ start: shiftStartInput.value, operation: activeOperation(), days: daysInput.value, holidays: holidaysInput.value });
          render(result);
          setStatus(result.businessDays === 0
            ? `Calculated: zero business days returns ${result.result} unchanged.`
            : `Calculated: ${result.businessDays} business ${plural(result.businessDays, 'day')} ${result.operation === 'add' ? 'after' : 'before'} ${result.start} is ${result.result}.`, 'ready');
        }
      } catch (error) {
        hideResult();
        markInvalid(error?.fields ?? [], mode);
        setStatus(error?.message || 'Those inputs could not be calculated.', 'error');
      }
    }

    function swapDates() {
      const previousStart = startInput.value;
      startInput.value = endInput.value;
      endInput.value = previousStart;
      calculate();
    }

    function fillExample() {
      if (activeMode() === 'difference') {
        startInput.value = '2025-01-02';
        endInput.value = '2025-01-15';
      } else {
        operations.forEach((node) => { node.checked = node.value === 'add'; });
        shiftStartInput.value = '2025-01-02';
        daysInput.value = '5';
      }
      holidaysInput.value = '2025-01-06, 2025-01-11';
      syncChoices();
      calculate();
      if (lastState === 'ready') {
        setStatus(activeMode() === 'difference'
          ? 'Fictional example loaded: 8 business days in [2025-01-02, 2025-01-15), with one weekday holiday and one weekend holiday.'
          : 'Fictional example loaded: 5 business days after 2025-01-02 is 2025-01-10, skipping one weekday holiday and two weekend days.', 'ready');
      }
    }

    function clearAll() {
      form.reset();
      modes.forEach((node) => { node.checked = node.value === 'difference'; });
      operations.forEach((node) => { node.checked = node.value === 'add'; });
      [startInput, endInput, shiftStartInput, daysInput, holidaysInput].forEach((node) => { node.value = ''; });
      syncChoices();
      updateMode();
      setStatus(`Cleared. ${promptForMode()}`, 'idle');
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

    function exportBase(result) {
      return result.kind === 'difference' ? 'daymark-difference' : 'daymark-shift';
    }

    modes.forEach((node) => node.addEventListener('change', updateMode));
    operations.forEach((node) => node.addEventListener('change', syncChoices));
    watched.forEach((node) => {
      node.addEventListener('input', handleEdit);
      node.addEventListener('change', handleEdit);
    });
    form.addEventListener('submit', calculate);
    swapButton.addEventListener('click', swapDates);
    byId('load-example').addEventListener('click', fillExample);
    byId('clear').addEventListener('click', clearAll);
    copyButton.addEventListener('click', async () => {
      const current = latest;
      if (!current) return;
      try {
        if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
        await navigator.clipboard.writeText(resultToText(current));
        if (latest !== current) return;
        setStatus('Result copied to the clipboard as plain text.', 'ready');
      } catch {
        if (latest !== current) return;
        setStatus('Copy is unavailable here. Use Download text or Download JSON instead.', 'error');
      }
    });
    textButton.addEventListener('click', () => {
      if (!latest) return;
      download(`${resultToText(latest)}\n`, `${exportBase(latest)}.txt`, 'text/plain;charset=utf-8');
      setStatus('Text download prepared.', 'ready');
    });
    jsonButton.addEventListener('click', () => {
      if (!latest) return;
      download(`${resultToJson(latest)}\n`, `${exportBase(latest)}.json`, 'application/json');
      setStatus('JSON download prepared.', 'ready');
    });

    syncChoices();
    updateMode();
  }
}
