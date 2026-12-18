(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') api.init(document);
  if (root && typeof root === 'object') root.Diffdesk = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LIMITS = Object.freeze({ maxInputCharacters: 500000, maxRows: 1000, maxDepth: 64 });
  const STATUSES = Object.freeze(['changed', 'added', 'removed', 'unchanged']);
  const STATUS_ORDER = Object.freeze({ changed: 0, added: 1, removed: 2, unchanged: 3 });
  const EMPTY_VALUE = '—';
  const EXAMPLE = Object.freeze({
    keyField: 'id',
    before: [
      { id: 'p-101', name: 'Quiet Rooms', status: 'ready', tags: ['blue', 'still'] },
      { id: 'p-102', name: 'Small Satellites', status: 'draft' },
      { id: 'p-103', name: 'Open Road', status: 'ready' },
      { id: 'p-104', name: 'Old Trail', status: 'paused' },
    ],
    after: [
      { status: 'paused', tags: ['blue', 'still'], name: 'Quiet Rooms', id: 'p-101' },
      { name: 'Small Satellites', id: 'p-102', status: 'active' },
      { id: 'p-103', name: 'Open Road', status: 'ready' },
      { id: 'p-105', name: 'Harbor Light', status: 'ready' },
    ],
  });

  function failure(code, error) { return { ok: false, code, error }; }

  function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function compareText(left, right) {
    if (left === right) return 0;
    return left < right ? -1 : 1;
  }

  function canonicalize(value) {
    if (Array.isArray(value)) return value.map(canonicalize);
    if (!isRecord(value)) return value;
    return Object.keys(value).sort(compareText).reduce((result, key) => {
      result[key] = canonicalize(value[key]);
      return result;
    }, Object.create(null));
  }

  function stableStringify(value) {
    return JSON.stringify(canonicalize(value));
  }

  function parseSnapshot(text, label = 'Snapshot', options = {}) {
    const limits = { ...LIMITS, ...options };
    if (typeof text !== 'string') return failure('invalid-input', `${label} must be JSON text.`);
    if (!text.trim()) return failure('empty-input', `${label} is empty. Paste a JSON array.`);
    if (text.length > limits.maxInputCharacters) return failure('input-too-large', `${label} is over the ${limits.maxInputCharacters.toLocaleString()} character limit.`);
    let value;
    try { value = JSON.parse(text); } catch { return failure('malformed-json', `${label} is not valid JSON.`); }
    if (!Array.isArray(value)) return failure('not-an-array', `${label} must be a JSON array.`);
    if (value.length > limits.maxRows) return failure('too-many-rows', `${label} has more than ${limits.maxRows.toLocaleString()} records.`);
    const badIndex = value.findIndex((record) => !isRecord(record));
    if (badIndex !== -1) return failure('non-record', `${label} record ${badIndex + 1} must be an object.`);
    const pending = [{ value, depth: 0 }];
    while (pending.length) {
      const current = pending.pop();
      if (typeof current.value === 'number' && !Number.isFinite(current.value)) return failure('invalid-number', `${label} contains a number outside the supported finite range.`);
      if (current.value && typeof current.value === 'object') {
        const depth = current.depth + 1;
        if (depth > limits.maxDepth) return failure('too-deep', `${label} contains more than ${limits.maxDepth} nested levels.`);
        const keys = Object.keys(current.value);
        for (let index = 0; index < keys.length; index += 1) pending.push({ value: current.value[keys[index]], depth });
      }
    }
    return { ok: true, value };
  }

  function keyType(value) {
    if (typeof value === 'string') return 'string';
    if (typeof value === 'number' && Number.isFinite(value)) return 'number';
    return null;
  }

  function keyToken(type, value) {
    return `${type}:${type === 'number' && Object.is(value, -0) ? 0 : value}`;
  }

  function compareKeys(left, right) {
    if (left.type !== right.type) return compareText(left.type, right.type);
    if (left.type === 'number') return left.value - right.value;
    return compareText(left.value, right.value);
  }

  function indexRecords(records, label, field) {
    const recordsByKey = new Map();
    let type = null;
    for (let index = 0; index < records.length; index += 1) {
      const record = records[index];
      if (!Object.prototype.hasOwnProperty.call(record, field)) return failure('missing-key', `${label} record ${index + 1} is missing the "${field}" key.`);
      const value = record[field];
      const valueType = keyType(value);
      if (!valueType) return failure('invalid-key', `${label} record ${index + 1} has a key that is not a finite number or string.`);
      if (valueType === 'number' && Number.isInteger(value) && !Number.isSafeInteger(value)) return failure('unsafe-numeric-key', `${label} record ${index + 1} has an unsafe integer ID. Use a string ID to preserve its exact value.`);
      if (type && type !== valueType) return failure('mixed-key-types', `Key field "${field}" mixes string and number IDs in ${label}.`);
      type = valueType;
      const token = keyToken(valueType, value);
      if (recordsByKey.has(token)) return failure('duplicate-key', `${label} contains a duplicate "${field}" value: ${JSON.stringify(value)}.`);
      recordsByKey.set(token, { key: value, type: valueType, record });
    }
    return { ok: true, type, recordsByKey };
  }

  function asRecords(input, label, options) {
    if (!Array.isArray(input)) return parseSnapshot(input, label, options);
    let text;
    try { text = JSON.stringify(input); } catch { return failure('invalid-input', `${label} is not valid JSON data.`); }
    return typeof text === 'string' ? parseSnapshot(text, label, options) : failure('invalid-input', `${label} is not valid JSON data.`);
  }

  function compareSnapshots(beforeInput, afterInput, field = 'id', options = {}) {
    const keyField = typeof field === 'string' ? field.trim() : '';
    if (!keyField) return failure('invalid-key-field', 'Enter a key field before comparing.');
    const beforeParsed = asRecords(beforeInput, 'Before snapshot', options);
    if (!beforeParsed.ok) return beforeParsed;
    const afterParsed = asRecords(afterInput, 'After snapshot', options);
    if (!afterParsed.ok) return afterParsed;
    const before = indexRecords(beforeParsed.value, 'Before snapshot', keyField);
    if (!before.ok) return before;
    const after = indexRecords(afterParsed.value, 'After snapshot', keyField);
    if (!after.ok) return after;
    if (before.type && after.type && before.type !== after.type) return failure('mixed-key-types', `Key field "${keyField}" uses mixed ID types between snapshots.`);

    const entries = new Map();
    before.recordsByKey.forEach((entry, token) => { entries.set(token, { ...entry, before: entry.record }); });
    after.recordsByKey.forEach((entry, token) => {
      const current = entries.get(token);
      entries.set(token, current ? { ...current, after: entry.record } : { ...entry, after: entry.record });
    });

    const rows = [...entries.values()].map((entry) => {
      const hasBefore = Object.prototype.hasOwnProperty.call(entry, 'before');
      const hasAfter = Object.prototype.hasOwnProperty.call(entry, 'after');
      let status = 'unchanged';
      if (!hasBefore) status = 'added';
      else if (!hasAfter) status = 'removed';
      else if (stableStringify(entry.before) !== stableStringify(entry.after)) status = 'changed';
      return {
        key: entry.key,
        keyType: entry.type,
        status,
        hasBefore,
        hasAfter,
        oldValue: hasBefore ? entry.before : null,
        newValue: hasAfter ? entry.after : null,
      };
    });

    rows.sort((left, right) => STATUS_ORDER[left.status] - STATUS_ORDER[right.status] || compareKeys({ type: left.keyType, value: left.key }, { type: right.keyType, value: right.key }));
    const summary = STATUSES.reduce((result, status) => {
      result[status] = rows.filter((row) => row.status === status).length;
      return result;
    }, { total: rows.length });
    return { ok: true, keyField, rows, summary };
  }

  function formatValue(value) {
    const text = stableStringify(value);
    return text === undefined ? EMPTY_VALUE : text;
  }

  function exportRows(result) {
    return result.rows.map((row) => ({
      key: row.key,
      status: row.status,
      before: row.hasBefore ? row.oldValue : null,
      after: row.hasAfter ? row.newValue : null,
    }));
  }

  function buildJsonExport(result) {
    if (!result || !result.ok) return '';
    return JSON.stringify({ keyField: result.keyField, summary: result.summary, rows: exportRows(result) }, null, 2) + '\n';
  }

  function markdownInline(value) {
    return JSON.stringify(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/[\\`*_{}\[\]()#+\-.!|]/g, '\\$&')
      .replace(/\r?\n/g, ' ');
  }

  function markdownCodeBlock(value) {
    const text = formatValue(value);
    let longest = 2;
    let run = 0;
    for (const character of text) {
      if (character === '`') { run += 1; longest = Math.max(longest, run); }
      else run = 0;
    }
    const fence = '`'.repeat(longest + 1);
    return [`${fence}json`, text, fence];
  }

  function buildMarkdownExport(result) {
    if (!result || !result.ok) return '';
    const lines = [
      '# Diffdesk comparison',
      '',
      `Key field: ${markdownInline(result.keyField)}`,
      '',
      `Summary: ${result.summary.changed} changed, ${result.summary.added} added, ${result.summary.removed} removed, ${result.summary.unchanged} unchanged.`,
      '',
    ];
    result.rows.forEach((row) => {
      lines.push(`## ${markdownInline(row.key)}`, '', `Status: ${row.status}`, '', 'Previous:', ...markdownCodeBlock(row.hasBefore ? row.oldValue : EMPTY_VALUE), '', 'Current:', ...markdownCodeBlock(row.hasAfter ? row.newValue : EMPTY_VALUE), '');
    });
    return lines.join('\n');
  }

  function init(doc) {
    if (!doc || !doc.querySelector) return;
    const form = doc.querySelector('#compare-form');
    if (!form || form.dataset.diffdeskReady === 'true') return;
    form.dataset.diffdeskReady = 'true';
    const beforeInput = doc.querySelector('#before-json');
    const afterInput = doc.querySelector('#after-json');
    const keyInput = doc.querySelector('#key-field');
    const status = doc.querySelector('#compare-status');
    const summaryText = doc.querySelector('#summary-text');
    const resultList = doc.querySelector('#result-list');
    const exportActions = doc.querySelector('#export-actions');
    const downloadJson = doc.querySelector('#download-json');
    const downloadMarkdown = doc.querySelector('#download-markdown');
    const filters = [...doc.querySelectorAll('.filter[data-filter]')];
    const state = { result: null, filter: 'all' };

    function clearNode(node) { while (node.firstChild) node.removeChild(node.firstChild); }

    function setStatus(message, stateName = 'ready') {
      status.textContent = message;
      status.dataset.state = stateName;
    }

    function setExportReady(ready) {
      exportActions.dataset.exportReady = ready ? 'true' : 'false';
      downloadJson.disabled = !ready;
      downloadMarkdown.disabled = !ready;
    }

    function updateFilterCounts(result) {
      filters.forEach((button) => {
        const name = button.dataset.filter;
        const count = name === 'all' ? result?.summary.total ?? 0 : result?.summary[name] ?? 0;
        const countNode = button.querySelector('[data-filter-count]');
        if (countNode) countNode.textContent = String(count);
      });
    }

    function renderSummary(result) {
      if (!result) {
        summaryText.textContent = 'No comparison available.';
        updateFilterCounts(null);
        return;
      }
      const { summary } = result;
      summaryText.textContent = `${summary.total} records · ${summary.changed} changed · ${summary.added} added · ${summary.removed} removed · ${summary.unchanged} unchanged`;
      updateFilterCounts(result);
    }

    function renderRows(result) {
      clearNode(resultList);
      const visible = result ? result.rows.filter((row) => state.filter === 'all' || row.status === state.filter) : [];
      if (!visible.length) {
        const empty = doc.createElement('p');
        empty.className = 'empty-results';
        empty.textContent = result ? 'No records match this filter.' : 'Enter two valid JSON arrays to see the ledger.';
        resultList.appendChild(empty);
        return;
      }
      visible.forEach((row) => {
        const article = doc.createElement('article');
        article.className = `diff-row diff-row-${row.status}`;
        article.dataset.status = row.status;

        const meta = doc.createElement('header');
        meta.className = 'diff-row-meta';
        const badge = doc.createElement('span');
        badge.className = 'diff-status';
        badge.textContent = row.status;
        const key = doc.createElement('code');
        key.className = 'diff-key';
        key.textContent = JSON.stringify(row.key);
        meta.append(badge, key);
        article.appendChild(meta);

        [['Previous value', row.hasBefore ? formatValue(row.oldValue) : EMPTY_VALUE, row.hasBefore], ['Current value', row.hasAfter ? formatValue(row.newValue) : EMPTY_VALUE, row.hasAfter]].forEach(([label, value, present]) => {
          const cell = doc.createElement('div');
          cell.className = 'diff-cell';
          const cellLabel = doc.createElement('span');
          cellLabel.className = 'diff-cell-label';
          cellLabel.textContent = label;
          const code = doc.createElement('pre');
          code.className = `diff-value${present ? '' : ' diff-value-empty'}`;
          code.textContent = value;
          cell.append(cellLabel, code);
          article.appendChild(cell);
        });
        resultList.appendChild(article);
      });
    }

    function run(message) {
      const result = compareSnapshots(beforeInput.value, afterInput.value, keyInput.value);
      if (!result.ok) {
        state.result = null;
        setExportReady(false);
        renderSummary(null);
        renderRows(null);
        const idle = result.code === 'empty-input';
        setStatus(message || result.error, idle ? 'idle' : 'error');
        return result;
      }
      state.result = result;
      setExportReady(true);
      renderSummary(result);
      renderRows(result);
      setStatus(message || 'Comparison ready. Differences are shown first.', 'ready');
      return result;
    }

    function applyExample() {
      keyInput.value = EXAMPLE.keyField;
      beforeInput.value = JSON.stringify(EXAMPLE.before, null, 2);
      afterInput.value = JSON.stringify(EXAMPLE.after, null, 2);
      state.filter = 'all';
      filters.forEach((button) => { button.classList.toggle('is-active', button.dataset.filter === 'all'); button.setAttribute('aria-pressed', String(button.dataset.filter === 'all')); });
      run('Fictional example loaded. Edit either snapshot to compare your own records.');
    }

    function clearForm() {
      keyInput.value = 'id';
      beforeInput.value = '';
      afterInput.value = '';
      state.filter = 'all';
      filters.forEach((button) => { button.classList.toggle('is-active', button.dataset.filter === 'all'); button.setAttribute('aria-pressed', String(button.dataset.filter === 'all')); });
      run('Paste two JSON arrays to start a comparison.', 'idle');
    }

    function download(content, filename, type, label) {
      if (!state.result) return;
      const link = doc.createElement('a');
      const url = (doc.defaultView?.URL || URL).createObjectURL(new Blob([content], { type }));
      link.href = url;
      link.download = filename;
      link.click();
      (doc.defaultView || globalThis).setTimeout(() => (doc.defaultView?.URL || URL).revokeObjectURL(url), 1000);
      setStatus(`${label} download prepared.`, 'ready');
    }

    form.addEventListener('submit', (event) => { event.preventDefault(); run(); });
    [beforeInput, afterInput, keyInput].forEach((input) => input.addEventListener('input', () => run()));
    doc.querySelector('#load-example').addEventListener('click', applyExample);
    doc.querySelector('#clear-form').addEventListener('click', clearForm);
    filters.forEach((button) => button.addEventListener('click', () => {
      state.filter = button.dataset.filter;
      filters.forEach((item) => { const active = item === button; item.classList.toggle('is-active', active); item.setAttribute('aria-pressed', String(active)); });
      renderRows(state.result);
      if (state.result) setStatus(`${button.textContent.trim().replace(/\s+\d+$/, '')} records shown.`, 'ready');
    }));
    downloadJson.addEventListener('click', () => download(buildJsonExport(state.result), 'diffdesk-comparison.json', 'application/json', 'JSON'));
    downloadMarkdown.addEventListener('click', () => download(buildMarkdownExport(state.result), 'diffdesk-comparison.md', 'text/markdown', 'Markdown'));
    run();
  }

  return { LIMITS, STATUSES, EXAMPLE, isRecord, stableStringify, parseSnapshot, compareSnapshots, formatValue, buildJsonExport, buildMarkdownExport, init };
}));
