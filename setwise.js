(function attachSetwise(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.Setwise = api;
    if (root.document) {
      const start = () => api.initialize(root.document);
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start, { once: true });
      else start();
    }
  }
})(typeof window === 'object' ? window : null, function createSetwise() {
  'use strict';

  const MAX_INPUT_LENGTH = 200_000;
  const MAX_LINES = 10_000;

  function parseList(source, { trimWhitespace = true, caseSensitive = true } = {}) {
    if (typeof source !== 'string') return { ok: false, code: 'type', message: 'Enter a list as text.' };
    if (source.length > MAX_INPUT_LENGTH) return { ok: false, code: 'length', message: `Use at most ${MAX_INPUT_LENGTH.toLocaleString('en-US')} characters per list.` };
    if (typeof trimWhitespace !== 'boolean' || typeof caseSensitive !== 'boolean') return { ok: false, code: 'options', message: 'Choose valid comparison settings.' };
    const lines = source.split(/\r\n|\r|\n/);
    if (lines.at(-1) === '') lines.pop();
    if (lines.length > MAX_LINES) return { ok: false, code: 'lines', message: `Use at most ${MAX_LINES.toLocaleString('en-US')} lines per list.` };
    const unique = new Map();
    let entries = 0;
    let duplicates = 0;
    for (const line of lines) {
      const value = trimWhitespace ? line.trim() : line;
      if (value.trim() === '') continue;
      entries += 1;
      const key = caseSensitive ? value : value.toLowerCase();
      if (unique.has(key)) duplicates += 1;
      else unique.set(key, value);
    }
    return {
      ok: true,
      values: [...unique].map(([key, value]) => ({ key, value })),
      entries,
      uniqueCount: unique.size,
      duplicates,
    };
  }

  function compareLists(leftText, rightText, options = {}) {
    const left = parseList(leftText, options);
    if (!left.ok) return { ...left, side: 'left' };
    const right = parseList(rightText, options);
    if (!right.ok) return { ...right, side: 'right' };
    const leftKeys = new Set(left.values.map(({ key }) => key));
    const rightKeys = new Set(right.values.map(({ key }) => key));
    const leftOnly = left.values.filter(({ key }) => !rightKeys.has(key)).map(({ value }) => value);
    const rightOnly = right.values.filter(({ key }) => !leftKeys.has(key)).map(({ value }) => value);
    const shared = left.values.filter(({ key }) => rightKeys.has(key)).map(({ value }) => value);
    return {
      ok: true,
      left: { entries: left.entries, unique: left.uniqueCount, duplicates: left.duplicates },
      right: { entries: right.entries, unique: right.uniqueCount, duplicates: right.duplicates },
      shared,
      leftOnly,
      rightOnly,
    };
  }

  function initialize(doc) {
    const form = doc.getElementById('setwise-form');
    if (!form || form.dataset.initialized) return;
    form.dataset.initialized = 'true';
    const win = doc.defaultView;
    const get = (id) => doc.getElementById(id);
    const leftInput = get('left-list');
    const rightInput = get('right-list');
    const status = get('setwise-status');
    const outputs = {
      shared: get('shared-output'),
      leftOnly: get('left-only-output'),
      rightOnly: get('right-only-output'),
    };
    const placeholders = {
      shared: 'Compare two lists to see shared items.',
      leftOnly: 'No comparison yet.',
      rightOnly: 'No comparison yet.',
    };
    const copyButtons = [...form.querySelectorAll('[data-copy-list]')];
    let revision = 0;
    let copyOperation = 0;
    let current = null;

    const say = (message, state) => {
      status.textContent = message;
      status.dataset.state = state;
    };
    const invalidate = () => {
      revision += 1;
      copyOperation += 1;
      current = null;
      for (const [key, output] of Object.entries(outputs)) {
        output.value = '';
        output.placeholder = placeholders[key];
      }
      for (const button of copyButtons) button.disabled = true;
      for (const id of ['left-entries', 'left-unique', 'left-duplicates', 'right-entries', 'right-unique', 'right-duplicates', 'shared-count', 'left-only-count', 'right-only-count']) get(id).textContent = 'n/a';
      get('export-status').textContent = '';
    };
    const settings = () => ({ trimWhitespace: get('trim-whitespace').checked, caseSensitive: get('case-sensitive').checked });

    for (const input of [leftInput, rightInput, get('trim-whitespace'), get('case-sensitive')]) {
      input.addEventListener('input', () => {
        invalidate();
        leftInput.removeAttribute('aria-invalid');
        rightInput.removeAttribute('aria-invalid');
        say('Settings changed. Compare the lists to refresh results.', 'empty');
      });
      input.addEventListener('change', () => {
        if (input.type === 'checkbox') {
          invalidate();
          leftInput.removeAttribute('aria-invalid');
          rightInput.removeAttribute('aria-invalid');
          say('Settings changed. Compare the lists to refresh results.', 'empty');
        }
      });
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      invalidate();
      const result = compareLists(leftInput.value, rightInput.value, settings());
      if (!result.ok) {
        if (result.side === 'left') leftInput.setAttribute('aria-invalid', 'true');
        else rightInput.setAttribute('aria-invalid', 'true');
        say(`${result.side === 'left' ? 'First' : 'Second'} list: ${result.message}`, 'error');
        (result.side === 'left' ? leftInput : rightInput).focus();
        return;
      }
      leftInput.removeAttribute('aria-invalid');
      rightInput.removeAttribute('aria-invalid');
      current = { revision, result };
      outputs.shared.value = result.shared.join('\n');
      outputs.leftOnly.value = result.leftOnly.join('\n');
      outputs.rightOnly.value = result.rightOnly.join('\n');
      outputs.shared.placeholder = result.shared.length ? '' : 'No shared items.';
      outputs.leftOnly.placeholder = result.leftOnly.length ? '' : 'No first-list-only items.';
      outputs.rightOnly.placeholder = result.rightOnly.length ? '' : 'No second-list-only items.';
      for (const button of copyButtons) button.disabled = false;
      for (const [id, value] of Object.entries({
        'left-entries': result.left.entries,
        'left-unique': result.left.unique,
        'left-duplicates': result.left.duplicates,
        'right-entries': result.right.entries,
        'right-unique': result.right.unique,
        'right-duplicates': result.right.duplicates,
        'shared-count': result.shared.length,
        'left-only-count': result.leftOnly.length,
        'right-only-count': result.rightOnly.length,
      })) get(id).textContent = value.toLocaleString('en-US');
      say(`Compared ${result.left.unique.toLocaleString('en-US')} unique first-list items with ${result.right.unique.toLocaleString('en-US')} unique second-list items.`, 'ready');
    });

    for (const button of copyButtons) {
      button.addEventListener('click', async () => {
        if (!current || current.revision !== revision) return;
        const operation = ++copyOperation;
        const value = outputs[button.dataset.copyList].value;
        try {
          await win.navigator.clipboard.writeText(value);
          if (operation === copyOperation && current?.revision === revision) get('export-status').textContent = 'List copied.';
        } catch {
          if (operation !== copyOperation || current?.revision !== revision) return;
          const output = outputs[button.dataset.copyList];
          output.focus();
          output.select();
          get('export-status').textContent = 'Clipboard unavailable. The list is selected for manual copying.';
        }
      });
    }

    get('clear-lists').addEventListener('click', () => {
      leftInput.value = '';
      rightInput.value = '';
      invalidate();
      leftInput.removeAttribute('aria-invalid');
      rightInput.removeAttribute('aria-invalid');
      say('Both lists cleared.', 'empty');
      leftInput.focus();
    });
    get('trim-whitespace').checked = true;
    get('case-sensitive').checked = true;
    say('Add one item per line, then compare.', 'empty');
  }

  return Object.freeze({ MAX_INPUT_LENGTH, MAX_LINES, parseList, compareLists, initialize });
});
