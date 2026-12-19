(function attachStatwell(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.Statwell = api;
    const start = () => api.initialize(root.document);
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
  }
})(typeof window === 'object' ? window : null, function createStatwell() {
  'use strict';
  const MAX_ENTRIES = 20000;
  const MAX_MAGNITUDE = 1e12;
  const MAX_INPUT_LENGTH = 1000000;
  const EXAMPLE = '12, 14, 15, 18, 18, 21, 23, 25, 29, 35, 42';
  const QUARTILE_METHOD = 'Tukey hinges: median of each half; include the overall median in both halves for odd n.';
  const METRICS = Object.freeze([
    ['count', 'Count'], ['min', 'Minimum'], ['max', 'Maximum'], ['range', 'Range'],
    ['mean', 'Mean'], ['median', 'Median'], ['q1', 'Q1 (lower Tukey hinge)'],
    ['q3', 'Q3 (upper Tukey hinge)'], ['iqr', 'Interquartile range'],
    ['populationSD', 'Population standard deviation'], ['sampleSD', 'Sample standard deviation'],
  ].map(Object.freeze));

  function failure(code, error) { return { ok: false, code, error }; }

  function parseNumbers(text) {
    if (typeof text !== 'string') return failure('type', 'Enter the numbers as text.');
    if (text.length > MAX_INPUT_LENGTH) return failure('length', 'Use at most 1,000,000 characters.');
    const source = text.trim();
    if (!source) return failure('empty', 'Paste at least one number to calculate statistics.');
    const values = [];
    let position = 0;
    while (position < source.length) {
      const start = position;
      while (position < source.length && !/[\s,;]/u.test(source[position])) position += 1;
      const token = source.slice(start, position);
      if (!token) return failure('delimiter', 'Empty entry: put one number between commas or semicolons.');
      if (values.length === MAX_ENTRIES) return failure('count', 'Use at most 20,000 numbers.');
      if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/u.test(token)) {
        return failure('number', `Entry ${values.length + 1} is not a dot-decimal number. No exponents or other text.`);
      }
      const unsigned = token.replace(/^[+-]/u, '');
      const [whole, fraction = ''] = unsigned.split('.');
      const digits = whole.replace(/^0+/u, '') || '0';
      if (digits.length > 13 || (digits.length === 13 && (digits > '1000000000000' || (digits === '1000000000000' && /[1-9]/u.test(fraction))))) {
        return failure('magnitude', `Entry ${values.length + 1} exceeds the absolute limit of 1,000,000,000,000.`);
      }
      const value = Number(token);
      if (!Number.isFinite(value) || Math.abs(value) > MAX_MAGNITUDE) return failure('magnitude', `Entry ${values.length + 1} exceeds the absolute limit of 1,000,000,000,000.`);
      if (value === 0 && /[1-9]/u.test(unsigned)) return failure('underflow', `Entry ${values.length + 1} is too small to represent as a nonzero number.`);
      values.push(value === 0 ? 0 : value);
      while (position < source.length && /\s/u.test(source[position])) position += 1;
      if (source[position] === ',' || source[position] === ';') {
        position += 1;
        while (position < source.length && /\s/u.test(source[position])) position += 1;
        if (position === source.length || source[position] === ',' || source[position] === ';') return failure('delimiter', 'Empty entry: put one number between commas or semicolons.');
      }
    }
    return { ok: true, values };
  }

  function compensatedSum(values, transform = (value) => value) {
    let sum = 0;
    let correction = 0;
    for (const value of values) {
      const term = transform(value);
      const next = sum + term;
      correction += Math.abs(sum) >= Math.abs(term) ? (sum - next) + term : (term - next) + sum;
      sum = next;
    }
    return sum + correction;
  }

  function summarize(values) {
    if (!Array.isArray(values)) throw new TypeError('Expected an array of numbers.');
    const count = values.length;
    if (count < 1 || count > MAX_ENTRIES) throw new RangeError('Use 1–20,000 numbers.');
    let min = Infinity;
    let max = -Infinity;
    let ordered = true;
    for (let index = 0; index < count; index += 1) {
      const value = values[index];
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError('Every value must be a finite number.');
      if (Math.abs(value) > MAX_MAGNITUDE) throw new RangeError('Absolute values must be at most 1,000,000,000,000.');
      min = Math.min(min, value);
      max = Math.max(max, value);
      if (index > 0 && value < values[index - 1]) ordered = false;
    }
    const sorted = ordered ? values : values.slice().sort((a, b) => a - b);
    const middle = (start, end) => {
      const size = end - start;
      const index = start + Math.floor(size / 2);
      return size % 2 ? sorted[index] : (sorted[index - 1] + sorted[index]) / 2;
    };
    const mean = compensatedSum(values) / count;
    const median = middle(0, count);
    const q1 = middle(0, Math.ceil(count / 2));
    const q3 = middle(Math.floor(count / 2), count);
    let scale = 0;
    for (const value of values) scale = Math.max(scale, Math.abs(value - mean));
    let populationSD = 0;
    let sampleSD = count > 1 ? 0 : null;
    if (scale > 0) {
      const normalized = (value) => (value - mean) / scale;
      const residual = compensatedSum(values, normalized);
      const squares = compensatedSum(values, (value) => normalized(value) ** 2);
      const corrected = Math.max(0, squares - residual * (residual / count));
      populationSD = scale * Math.sqrt(corrected / count);
      if (count > 1) sampleSD = scale * Math.sqrt(corrected / (count - 1));
    }
    return {
      count, min: min === 0 ? 0 : min, max: max === 0 ? 0 : max, range: max - min,
      mean: mean === 0 ? 0 : mean, median: median === 0 ? 0 : median,
      q1: q1 === 0 ? 0 : q1, q3: q3 === 0 ? 0 : q3, iqr: q3 - q1,
      populationSD, sampleSD, quartileMethod: QUARTILE_METHOD,
    };
  }

  function formatNumber(value) {
    if (value === null) return 'Undefined (n < 2)';
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError('Expected a finite number or null.');
    return String(Number(value.toPrecision(12)));
  }

  function rawNumber(value) { return value === null ? 'Undefined (n < 2)' : String(value === 0 ? 0 : value); }

  function formatSummary(result) {
    return ['Statwell: descriptive statistics', ...METRICS.map(([key, label]) => `${label}: ${rawNumber(result[key])}`),
      `Quartile method: ${QUARTILE_METHOD}`, 'Whiskers: full minimum–maximum range (not the 1.5 × IQR rule).',
      'Mean: compensated summation. SD: scaled, corrected two-pass calculation.',
      'Full available binary64 precision; decimal inputs may be rounded.'].join('\n');
  }

  function formatCSV(result) {
    return ['metric,value', ...METRICS.map(([key, label]) => `${label},${rawNumber(result[key])}`),
      `Quartile method,"${QUARTILE_METHOD}"`, 'Whiskers,Full minimum to maximum',
      'Arithmetic,"Binary64; compensated mean; scaled corrected two-pass SD; full available precision"'].join('\r\n') + '\r\n';
  }

  function initialize(document) {
    const form = document.querySelector('#statwell-form');
    if (!form || form.dataset.initialized) return;
    form.dataset.initialized = 'true';
    const view = document.defaultView;
    const find = (id) => document.getElementById(id);
    const input = find('numbers');
    const status = find('statwell-status');
    const copy = find('copy-summary');
    const download = find('download-csv');
    let result = null;

    function plot(data) {
      const description = `Minimum ${formatNumber(data.min)}; Q1 ${formatNumber(data.q1)}; median ${formatNumber(data.median)}; Q3 ${formatNumber(data.q3)}; maximum ${formatNumber(data.max)}. ${data.range === 0 ? 'All values are equal; markers coincide at the center.' : 'Box spans Q1 to Q3; the median is marked inside. Whiskers span the full range.'}`;
      const x = (value) => data.range === 0 ? 300 : 28 + 544 * ((value - data.min) / data.range);
      const line = (id, from, to) => { find(id).setAttribute('x1', String(from)); find(id).setAttribute('x2', String(to)); };
      line('plot-range', x(data.min), x(data.max));
      line('plot-min', x(data.min), x(data.min));
      line('plot-max', x(data.max), x(data.max));
      line('plot-median', x(data.median), x(data.median));
      find('plot-box').setAttribute('x', String(x(data.q1)));
      find('plot-box').setAttribute('width', String(Math.max(0, x(data.q3) - x(data.q1))));
      find('plot-description').textContent = description;
      find('distribution-text').textContent = description;
      find('distribution').hidden = false;
    }

    function update() {
      result = null;
      find('export-status').textContent = '';
      copy.disabled = true;
      download.disabled = true;
      const parsed = parseNumbers(input.value);
      if (!parsed.ok) {
        input.setAttribute('aria-invalid', 'true');
        status.dataset.state = parsed.code === 'empty' ? 'empty' : 'invalid';
        status.textContent = parsed.error;
        for (const [key] of METRICS) find(`out-${key}`).textContent = 'n/a';
        find('entry-count').textContent = 'No results';
        find('summary-text').textContent = 'No summary available.';
        find('distribution').hidden = true;
        find('distribution-text').textContent = '';
        find('plot-description').textContent = 'No distribution available.';
        return;
      }
      result = summarize(parsed.values);
      input.removeAttribute('aria-invalid');
      status.dataset.state = 'valid';
      status.textContent = `${result.count.toLocaleString('en-US')} ${result.count === 1 ? 'number' : 'numbers'} ready. ${result.count === 1 ? 'Sample SD needs at least two values.' : 'Summary updated.'}`;
      find('entry-count').textContent = `${result.count.toLocaleString('en-US')} ${result.count === 1 ? 'entry' : 'entries'}`;
      for (const [key] of METRICS) find(`out-${key}`).textContent = formatNumber(result[key]);
      find('summary-text').textContent = formatSummary(result);
      plot(result);
      copy.disabled = false;
      download.disabled = false;
    }

    form.addEventListener('submit', (event) => event.preventDefault());
    input.addEventListener('input', update);
    form.addEventListener('reset', (event) => { event.preventDefault(); input.value = EXAMPLE; update(); });
    find('clear-numbers').addEventListener('click', () => { input.value = ''; update(); input.focus(); });
    copy.addEventListener('click', async () => {
      if (!result) return;
      const current = result;
      try {
        if (!view.navigator.clipboard || typeof view.navigator.clipboard.writeText !== 'function') throw new Error('Clipboard unavailable');
        await view.navigator.clipboard.writeText(formatSummary(current));
        if (current === result) find('export-status').textContent = 'Summary copied.';
      } catch {
        if (current === result) find('export-status').textContent = 'Clipboard unavailable. Open the plain-text summary to select and copy it.';
      }
    });
    download.addEventListener('click', () => {
      if (!result) return;
      let url;
      let link;
      try {
        const blob = new view.Blob([formatCSV(result)], { type: 'text/csv;charset=utf-8' });
        url = view.URL.createObjectURL(blob);
        link = document.createElement('a');
        link.href = url;
        link.download = 'statwell-summary.csv';
        document.body.append(link);
        link.click();
        find('export-status').textContent = 'CSV download started.';
      } catch {
        find('export-status').textContent = 'Download unavailable. Open the plain-text summary to select and copy it.';
      } finally {
        if (link) link.remove();
        if (url) view.setTimeout(() => view.URL.revokeObjectURL(url), 1000);
      }
    });
    update();
  }

  return Object.freeze({ MAX_ENTRIES, MAX_MAGNITUDE, MAX_INPUT_LENGTH, EXAMPLE, QUARTILE_METHOD, parseNumbers, summarize, formatNumber, formatSummary, formatCSV, initialize });
});
