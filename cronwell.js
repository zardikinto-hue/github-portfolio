const MAX_EXPRESSION_LENGTH = 256;
const MAX_RESULTS = 50;
const MAX_SEARCH_DAYS = 3660;
const DEFAULT_SEARCH_DAYS = 1830;
const MINUTE_MS = 60_000;

const FIELD_SPECS = [
  { key: 'minute', label: 'Minute', unit: 'minute', min: 0, max: 59, domainSize: 60 },
  { key: 'hour', label: 'Hour', unit: 'hour', min: 0, max: 23, domainSize: 24 },
  { key: 'dayOfMonth', label: 'Day of month', unit: 'day', min: 1, max: 31, domainSize: 31 },
  { key: 'month', label: 'Month', unit: 'month', min: 1, max: 12, domainSize: 12 },
  { key: 'dayOfWeek', label: 'Day of week', unit: 'day-of-week', min: 0, max: 7, domainSize: 7 },
];

function problem(message, code = 'invalid-expression', field = null) {
  const error = new RangeError(message);
  error.code = code;
  error.field = field;
  error.fields = field ? [field] : [];
  return error;
}

function fieldProblem(spec, token, detail) {
  return problem(`${spec.label} field “${token}”: ${detail}`, 'invalid-field', spec.key);
}

function readInteger(token, spec, source) {
  if (!/^\d+$/.test(token)) throw fieldProblem(spec, source, `expected a number from ${spec.min} to ${spec.max}.`);
  const value = Number(token);
  if (!Number.isSafeInteger(value) || value < spec.min || value > spec.max) {
    throw fieldProblem(spec, source, `value ${token} is outside ${spec.min}–${spec.max}.`);
  }
  return value;
}

function parseField(source, spec) {
  const list = source.split(',');
  if (!source || list.some((part) => part.length === 0)) {
    throw fieldProblem(spec, source || '(empty)', 'lists cannot contain empty items.');
  }
  const values = new Set();
  const terms = [];

  for (const rawTerm of list) {
    const slashParts = rawTerm.split('/');
    if (slashParts.length > 2 || slashParts.some((part) => part === '')) {
      throw fieldProblem(spec, rawTerm, 'use at most one slash followed by a positive step.');
    }
    const hasStep = slashParts.length === 2;
    let step = 1;
    if (hasStep) {
      const stepText = slashParts[1];
      if (!/^\d+$/.test(stepText)) throw fieldProblem(spec, rawTerm, 'the step must be a positive whole number.');
      step = Number(stepText);
      if (!Number.isSafeInteger(step) || step < 1) throw fieldProblem(spec, rawTerm, 'the step must be a positive whole number.');
    }

    const base = slashParts[0];
    let kind;
    let start;
    let end;
    if (base === '*') {
      kind = 'wildcard';
      start = spec.min;
      end = spec.max;
    } else {
      const range = /^(\d+)-(\d+)$/.exec(base);
      if (range) {
        kind = 'range';
        start = readInteger(range[1], spec, rawTerm);
        end = readInteger(range[2], spec, rawTerm);
        if (start > end) throw fieldProblem(spec, rawTerm, 'range start must not exceed range end.');
      } else if (/^\d+$/.test(base)) {
        kind = 'single';
        start = readInteger(base, spec, rawTerm);
        end = hasStep ? spec.max : start;
      } else {
        throw fieldProblem(spec, rawTerm, 'use a number, a range, a wildcard, or one of those followed by /step.');
      }
    }

    const termValues = [];
    for (let value = start; value <= end;) {
      const normalized = spec.key === 'dayOfWeek' && value === 7 ? 0 : value;
      values.add(normalized);
      termValues.push(normalized);
      if (end - value < step) break;
      value += step;
    }
    terms.push({ source: rawTerm, kind, start, end, step, hasStep, values: termValues });
  }

  const orderedValues = [...values].sort((a, b) => a - b);
  return {
    key: spec.key,
    label: spec.label,
    unit: spec.unit,
    min: spec.min,
    max: spec.max,
    source,
    values: orderedValues,
    valueSet: new Set(orderedValues),
    terms,
    hasWildcard: terms.some((term) => term.kind === 'wildcard'),
  };
}

function parseCron(expression) {
  if (typeof expression !== 'string') throw problem('Enter a cron expression as text.', 'invalid-expression');
  const source = expression.trim();
  if (!source) throw problem('Enter a five-field cron expression.', 'missing-expression');
  if (source.length > MAX_EXPRESSION_LENGTH) {
    throw problem(`Cron expressions must be ${MAX_EXPRESSION_LENGTH} characters or fewer.`, 'expression-too-long');
  }
  const parts = source.split(/\s+/);
  if (parts.length !== FIELD_SPECS.length) {
    throw problem(`A standard cron expression has exactly five fields; this expression has ${parts.length}.`, 'field-count');
  }
  const fields = {};
  FIELD_SPECS.forEach((spec, index) => { fields[spec.key] = parseField(parts[index], spec); });
  const dom = fields.dayOfMonth;
  const dow = fields.dayOfWeek;
  const dayMode = dom.hasWildcard || dow.hasWildcard ? 'both-fields' : 'either-day';
  return { kind: 'cronwell-schedule', expression: source, fields, fieldList: FIELD_SPECS.map((spec) => fields[spec.key]), dayMode };
}

function asSchedule(schedule) {
  if (typeof schedule === 'string') return parseCron(schedule);
  if (schedule?.kind === 'cronwell-schedule' && schedule.fields) return schedule;
  throw problem('Pass a cron expression or a schedule returned by parseCron().', 'invalid-schedule');
}

function validDate(value) {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw problem('Pass a valid Date value in the local time zone.', 'invalid-date');
  }
  return value;
}

function dayMatches(schedule, date) {
  const fields = schedule.fields;
  const monthMatches = fields.month.valueSet.has(date.getMonth() + 1);
  if (!monthMatches) return false;
  const domMatches = fields.dayOfMonth.valueSet.has(date.getDate());
  const dowMatches = fields.dayOfWeek.valueSet.has(date.getDay());
  if (schedule.dayMode === 'either-day') return domMatches || dowMatches;
  return domMatches && dowMatches;
}

function matchesCron(schedule, date) {
  const parsed = asSchedule(schedule);
  const candidate = validDate(date);
  const fields = parsed.fields;
  return fields.minute.valueSet.has(candidate.getMinutes())
    && fields.hour.valueSet.has(candidate.getHours())
    && dayMatches(parsed, candidate);
}

function boundedInteger(value, fallback, min, max, label) {
  const actual = value === undefined ? fallback : value;
  if (!Number.isInteger(actual) || actual < min || actual > max) {
    throw problem(`${label} must be a whole number from ${min} to ${max}.`, `invalid-${label.toLowerCase().replaceAll(' ', '-')}`);
  }
  return actual;
}

function nextRuns(schedule, { after = new Date(), count = 5, maxDays = DEFAULT_SEARCH_DAYS } = {}) {
  const parsed = asSchedule(schedule);
  const start = validDate(after);
  const requested = boundedInteger(count, 5, 1, MAX_RESULTS, 'result count');
  const horizon = boundedInteger(maxDays, DEFAULT_SEARCH_DAYS, 1, MAX_SEARCH_DAYS, 'search horizon');
  const afterTime = start.getTime();
  const firstDate = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const runs = [];
  let searchedDays = 0;

  for (let offset = 0; offset < horizon && runs.length < requested; offset += 1) {
    const date = new Date(firstDate.getFullYear(), firstDate.getMonth(), firstDate.getDate() + offset);
    const nextDate = new Date(firstDate.getFullYear(), firstDate.getMonth(), firstDate.getDate() + offset + 1);
    searchedDays = offset + 1;
    if (!dayMatches(parsed, date)) continue;
    for (let stamp = date.getTime(); stamp < nextDate.getTime() && runs.length < requested; stamp += MINUTE_MS) {
      if (stamp <= afterTime) continue;
      const candidate = new Date(stamp);
      if (parsed.fields.minute.valueSet.has(candidate.getMinutes()) && parsed.fields.hour.valueSet.has(candidate.getHours())) {
        runs.push(candidate);
      }
    }
  }

  return {
    expression: parsed.expression,
    after: new Date(afterTime),
    runs,
    count: requested,
    maxDays: horizon,
    searchedDays,
    complete: runs.length === requested,
    horizonReached: runs.length < requested,
  };
}

function createRunFormatter(locale, timeZone) {
  const options = {
    weekday: 'short', year: 'numeric', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  };
  if (timeZone) options.timeZone = timeZone;
  return new Intl.DateTimeFormat(locale, options);
}

const exported = {
  DEFAULT_SEARCH_DAYS,
  FIELD_SPECS: FIELD_SPECS.map(({ key, label, min, max }) => ({ key, label, min, max })),
  MAX_EXPRESSION_LENGTH,
  MAX_RESULTS,
  MAX_SEARCH_DAYS,
  createRunFormatter,
  matchesCron,
  nextRuns,
  parseCron,
};

if (typeof module !== 'undefined' && module.exports) module.exports = exported;
if (typeof globalThis !== 'undefined') globalThis.Cronwell = exported;

if (typeof document !== 'undefined') {
  const form = document.getElementById('cron-form');
  if (form) {
    const byId = (id) => document.getElementById(id);
    const input = byId('cron-expression');
    const status = byId('form-status');
    const emptyPanel = byId('empty-panel');
    const resultPanel = byId('result-panel');
    const fieldBreakdown = byId('field-breakdown');
    const runList = byId('run-list');
    const offset = new Date().getTimezoneOffset();
    const offsetHours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0');
    const offsetMinutes = String(Math.abs(offset) % 60).padStart(2, '0');
    const offsetLabel = `UTC${offset <= 0 ? '+' : '-'}${offsetHours}:${offsetMinutes}`;
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || `Local system time (${offsetLabel})`;
    const localFormatter = createRunFormatter();
    let lastState = 'idle';

    byId('timezone-label').textContent = timezone;
    byId('run-zone').textContent = timezone;

    function setStatus(message, state = 'idle') {
      status.textContent = message;
      status.dataset.state = state;
      lastState = state;
    }

    function clearResult() {
      resultPanel.hidden = true;
      emptyPanel.hidden = false;
      fieldBreakdown.replaceChildren();
      runList.replaceChildren();
    }

    function handleEdit() {
      const hadOutput = lastState === 'ready' || lastState === 'error' || lastState === 'stale';
      clearResult();
      input.removeAttribute('aria-invalid');
      setStatus(hadOutput ? 'Expression changed. The previous reading was cleared; calculate again.' : 'Enter a five-field expression, then choose Explain & calculate.', hadOutput ? 'stale' : 'idle');
    }

    function pluralUnit(unit, count) {
      if (unit === 'day-of-week') return count === 1 ? 'day-of-week value' : 'day-of-week values';
      return count === 1 ? unit : `${unit}s`;
    }

    function describeTerm(term, field) {
      const unit = pluralUnit(field.unit, term.step);
      if (term.kind === 'wildcard') {
        return term.hasStep
          ? `Every ${term.step} ${unit} from ${field.min} through ${field.max}`
          : field.key === 'dayOfWeek'
            ? `Every day-of-week value (${field.min}–${field.max}; 0 and 7 mean Sunday)`
            : `Every ${field.unit} (${field.min}–${field.max})`;
      }
      if (term.kind === 'range') {
        return term.hasStep
          ? `Every ${term.step} ${unit} from ${term.start} through ${term.end}`
          : `${field.label} values ${term.start} through ${term.end}, inclusive`;
      }
      return term.hasStep
        ? `At ${field.unit} ${term.start}, then every ${term.step} ${unit} through ${term.end}`
        : `At ${field.unit} ${term.start}`;
    }

    function explain(schedule) {
      byId('result-expression').textContent = schedule.expression;
      const dayText = schedule.dayMode === 'either-day'
        ? 'Day rule: neither day field contains a wildcard. Either field may match (OR).'
        : 'Day rule: at least one day field contains a wildcard, so both day fields must match (AND). A */step still limits that field to selected values.';
      byId('day-rule').textContent = dayText;
      fieldBreakdown.replaceChildren();
      schedule.fieldList.forEach((field) => {
        const row = document.createElement('div');
        const term = document.createElement('dt');
        term.textContent = `${field.label} · ${field.min}–${field.max}`;
        const detail = document.createElement('dd');
        const source = document.createElement('code');
        source.textContent = field.source;
        const meaning = document.createElement('span');
        meaning.textContent = field.terms.map((part) => describeTerm(part, field)).join('; ') + '.';
        detail.append(source, meaning);
        row.append(term, detail);
        fieldBreakdown.append(row);
      });
    }

    function render(result) {
      emptyPanel.hidden = true;
      resultPanel.hidden = false;
      runList.replaceChildren();
      result.runs.forEach((run) => {
        const item = document.createElement('li');
        const time = document.createElement('time');
        time.dateTime = run.toISOString();
        time.textContent = localFormatter.format(run);
        item.append(time);
        runList.append(item);
      });
      byId('run-count').textContent = result.runs.length === result.count
        ? `Next ${result.runs.length} runs`
        : `${result.runs.length} of ${result.count} runs found`;
      byId('search-note').textContent = result.complete
        ? `All requested runs were found after the current time. Search limit: ${result.maxDays.toLocaleString()} local calendar days.`
        : `Search reached its ${result.maxDays.toLocaleString()}-day local calendar horizon after checking ${result.searchedDays.toLocaleString()} days.`;
      byId('no-runs').hidden = result.runs.length !== 0;
    }

    function calculate(event) {
      event?.preventDefault();
      input.removeAttribute('aria-invalid');
      clearResult();
      try {
        const schedule = parseCron(input.value);
        const result = nextRuns(schedule, { count: 5, maxDays: DEFAULT_SEARCH_DAYS });
        explain(schedule);
        render(result);
        setStatus(result.complete
          ? `Schedule explained. Found the next ${result.runs.length} runs in ${timezone}.`
          : result.runs.length
            ? `Schedule explained. Found ${result.runs.length} runs before the search horizon.`
            : `Schedule explained, but no run was found within ${result.maxDays.toLocaleString()} local calendar days.`, 'ready');
      } catch (error) {
        input.setAttribute('aria-invalid', 'true');
        setStatus(error?.message || 'That cron expression could not be read.', 'error');
      }
    }

    input.addEventListener('input', handleEdit);
    form.addEventListener('submit', calculate);
    byId('clear-button').addEventListener('click', () => {
      input.value = '';
      input.removeAttribute('aria-invalid');
      clearResult();
      setStatus('Cleared. Enter a five-field expression, then choose Explain & calculate.', 'idle');
      input.focus();
    });
    document.querySelectorAll('.example-button').forEach((button) => {
      button.addEventListener('click', () => {
        input.value = button.dataset.expression;
        handleEdit();
        input.focus();
      });
    });
  }
}
