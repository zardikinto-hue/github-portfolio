(function attachJSONDesk(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.JSONDesk = api;
    if (root.document) {
      const start = () => api.initialize(root.document);
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start, { once: true });
      else start();
    }
  }
})(typeof window === 'object' ? window : null, function createJSONDesk() {
  'use strict';
  const MAX_INPUT_LENGTH = 200_000;
  const MAX_DEPTH = 80;
  const MAX_LEXEMES = 50_000;
  const MAX_OUTPUT_LENGTH = 2_000_000;
  const EXAMPLE = '{\n  "record": ' + '90071992' + '54740993' + ',\n  "title": "Harbor notes",\n  "tags": ["local", "draft"],\n  "active": true,\n  "weight": 1.2300e+02\n}';
  const digit = (char) => char >= '0' && char <= '9';

  function positionAt(source, index) {
    let line = 1;
    let column = 1;
    for (let i = 0; i < index; i += 1) {
      if (source[i] === '\r') {
        line += 1;
        column = 1;
        if (source[i + 1] === '\n' && i + 1 < index) i += 1;
      } else if (source[i] === '\n') { line += 1; column = 1; }
      else column += 1;
    }
    return { line, column };
  }

  function failure(source, code, message, index = 0) {
    const location = positionAt(source, index);
    return { ok: false, code, message, index, ...location, error: `Line ${location.line}, column ${location.column}: ${message}` };
  }

  function parseJSON(source) {
    if (typeof source !== 'string') return failure('', 'type', 'Enter JSON as text.');
    if (source.length > MAX_INPUT_LENGTH) return failure(source, 'length', 'Use at most 200,000 UTF-16 input units.', MAX_INPUT_LENGTH);
    const tokens = [];
    const stats = { topLevelType: '', objects: 0, arrays: 0, strings: 0, keys: 0, numbers: 0, booleans: 0, nulls: 0, values: 0, duplicateKeys: 0, maxDepth: 0, tokens: 0, inputLength: source.length, bom: source[0] === '\uFEFF' };
    let i = stats.bom ? 1 : 0;
    const fail = (message, index = i, code = 'syntax') => { throw failure(source, code, message, index); };
    try {
      while (i < source.length) {
        const char = source[i];
        if (char === ' ' || char === '\t' || char === '\n' || char === '\r') { i += 1; continue; }
        if (tokens.length >= MAX_LEXEMES) fail('Use at most 50,000 tokens.', i, 'tokens');
        const start = i;
        let type;
        let decoded;
        if ('{}[],:'.includes(char)) { type = char; i += 1; }
        else if (char === '"') {
          type = 'string';
          const parts = [];
          i += 1;
          let segment = i;
          while (i < source.length && source[i] !== '"') {
            if (source.charCodeAt(i) < 32) fail('Escape control characters inside strings.');
            if (source[i] !== '\\') { i += 1; continue; }
            parts.push(source.slice(segment, i));
            i += 1;
            if (i === source.length) fail('Complete the string escape.');
            const escape = source[i];
            if (escape === 'u') {
              for (let offset = 1; offset <= 4; offset += 1) {
                if (i + offset >= source.length || !/[0-9a-fA-F]/.test(source[i + offset])) fail('Use exactly four hexadecimal digits after \\u.', Math.min(i + offset, source.length));
              }
              parts.push(String.fromCharCode(Number.parseInt(source.slice(i + 1, i + 5), 16)));
              i += 5;
            } else {
              const escapeIndex = '"\\/bfnrt'.indexOf(escape);
              if (escapeIndex < 0) fail('Use a valid JSON string escape.');
              parts.push(['"', '\\', '/', '\b', '\f', '\n', '\r', '\t'][escapeIndex]);
              i += 1;
            }
            segment = i;
          }
          if (i === source.length) fail('Close the string with a double quote.');
          parts.push(source.slice(segment, i));
          decoded = parts.join('');
          i += 1;
        } else if (char === '-' || digit(char)) {
          type = 'number';
          if (source[i] === '-') i += 1;
          if (!digit(source[i])) fail('Put a digit after the minus sign.');
          if (source[i] === '0') {
            i += 1;
            if (digit(source[i])) fail('Leading zeros are not allowed in JSON numbers.');
          } else { while (digit(source[i])) i += 1; }
          if (source[i] === '.') {
            i += 1;
            if (!digit(source[i])) fail('Put at least one digit after the decimal point.');
            while (digit(source[i])) i += 1;
          }
          if (source[i] === 'e' || source[i] === 'E') {
            i += 1;
            if (source[i] === '+' || source[i] === '-') i += 1;
            if (!digit(source[i])) fail('Put at least one digit in the exponent.');
            while (digit(source[i])) i += 1;
          }
        } else {
          const literal = ['true', 'false', 'null'].find((word) => source.startsWith(word, i));
          if (!literal) fail('Expected a JSON value or punctuation.');
          type = literal === 'null' ? 'null' : 'boolean';
          i += literal.length;
        }
        tokens.push({ type, raw: source.slice(start, i), start, ...(type === 'string' ? { decoded } : {}) });
      }
      let cursor = 0;
      const current = () => tokens[cursor];
      const at = () => current() ? current().start : source.length;
      function value(depth) {
        const token = current();
        if (!token) fail('Expected a JSON value.', at());
        stats.values += 1;
        cursor += 1;
        if (token.type === '{' || token.type === '[') {
          const object = token.type === '{';
          const close = object ? '}' : ']';
          const nextDepth = depth + 1;
          if (nextDepth > MAX_DEPTH) fail('Use at most 80 nested objects or arrays.', token.start, 'depth');
          stats.maxDepth = Math.max(stats.maxDepth, nextDepth);
          if (object) stats.objects += 1;
          else stats.arrays += 1;
          const seen = object ? new Set() : null;
          if (current()?.type === close) { cursor += 1; return; }
          while (true) {
            if (object) {
              if (current()?.type !== 'string') fail('Expected a double-quoted object key.', at());
              const key = current().decoded;
              if (seen.has(key)) stats.duplicateKeys += 1;
              seen.add(key);
              stats.keys += 1;
              stats.strings += 1;
              cursor += 1;
              if (current()?.type !== ':') fail('Expected a colon after the object key.', at());
              cursor += 1;
            }
            value(nextDepth);
            if (current()?.type === close) { cursor += 1; return; }
            if (current()?.type !== ',') fail(`Expected a comma or ${close} after the value.`, at());
            cursor += 1;
            if (current()?.type === close) fail('Trailing commas are not allowed.', at());
          }
        }
        if (token.type === 'string') stats.strings += 1;
        else if (token.type === 'number') stats.numbers += 1;
        else if (token.type === 'boolean') stats.booleans += 1;
        else if (token.type === 'null') stats.nulls += 1;
        else fail('Expected a JSON value.', token.start);
      }
      if (tokens.length === 0) fail('Enter a JSON value.', source.length, 'empty');
      stats.topLevelType = tokens[0].type === '{' ? 'object' : tokens[0].type === '[' ? 'array' : tokens[0].type;
      value(0);
      if (current()) fail('Unexpected data after the top-level JSON value.', at());
      stats.tokens = tokens.length;
      return { ok: true, tokens, stats };
    } catch (error) {
      if (error && error.ok === false) return error;
      throw error;
    }
  }

  function transform(source, indent) {
    const parsed = parseJSON(source);
    if (!parsed.ok) return parsed;
    const parts = [];
    let length = 0;
    let depth = 0;
    const padding = Array.from({ length: MAX_DEPTH + 1 }, (_, level) => indent.repeat(level));
    for (let index = 0; index < parsed.tokens.length; index += 1) {
      const token = parsed.tokens[index];
      const previous = parsed.tokens[index - 1]?.type;
      const next = parsed.tokens[index + 1]?.type;
      let text = token.raw;
      if (indent) {
        if (token.type === '{' || token.type === '[') {
          depth += 1;
          if (next !== '}' && next !== ']') text += '\n' + padding[depth];
        } else if (token.type === '}' || token.type === ']') {
          depth -= 1;
          if (previous !== '{' && previous !== '[') text = '\n' + padding[depth] + text;
        } else if (token.type === ',') text += '\n' + padding[depth];
        else if (token.type === ':') text += ' ';
      }
      length += text.length;
      if (length > MAX_OUTPUT_LENGTH) return failure(source, 'output', 'Formatted output exceeds 2,000,000 units. Try fewer spaces, tabs or Minify.', token.start);
      parts.push(text);
    }
    return { ok: true, output: parts.join(''), stats: parsed.stats };
  }

  function formatJSON(source, indent = '2') {
    if (!['2', '4', 'tab'].includes(indent)) return failure('', 'indent', 'Choose 2 spaces, 4 spaces or tabs.');
    return transform(source, indent === 'tab' ? '\t' : ' '.repeat(Number(indent)));
  }
  function minifyJSON(source) { return transform(source, ''); }

  function initialize(doc) {
    const form = doc.getElementById('jsondesk-form');
    if (!form || form.dataset.initialized) return;
    form.dataset.initialized = 'true';
    const win = doc.defaultView;
    const byId = (id) => doc.getElementById(id);
    const input = byId('json-input');
    const output = byId('json-output');
    const indent = byId('json-indent');
    const status = byId('jsondesk-status');
    const exportStatus = byId('export-status');
    const copy = byId('copy-json');
    const download = byId('download-json');
    const statFields = [['type', 'topLevelType'], ['objects', 'objects'], ['arrays', 'arrays'], ['strings', 'strings'], ['numbers', 'numbers'], ['duplicates', 'duplicateKeys']];
    let revision = 0;
    let operation = 0;
    let current = null;
    const count = (number) => number.toLocaleString('en-US');
    const setStatus = (message, state) => { status.textContent = message; status.dataset.state = state; };

    function invalidate() {
      revision += 1;
      operation += 1;
      current = null;
      output.value = '';
      output.disabled = copy.disabled = download.disabled = true;
      input.removeAttribute('aria-invalid');
      byId('input-count').textContent = `${count(input.value.length)} input units`;
      byId('output-count').textContent = 'No output yet';
      exportStatus.textContent = '';
      for (const [id] of statFields) byId(`stat-${id}`).textContent = 'n/a';
      setStatus(input.value ? 'Source or settings changed. Choose Format or Minify to check this version.' : 'Paste JSON or load the example, then choose Format or Minify.', 'idle');
    }

    function run(minify) {
      invalidate();
      const result = minify ? minifyJSON(input.value) : formatJSON(input.value, indent.value);
      if (!result.ok) {
        input.setAttribute('aria-invalid', 'true');
        setStatus(result.error, 'invalid');
        return;
      }
      current = result;
      output.value = result.output;
      output.style.tabSize = indent.value === '4' ? '4' : '2';
      output.disabled = copy.disabled = download.disabled = false;
      byId('output-count').textContent = `${count(result.output.length)} output units`;
      for (const [id, key] of statFields) byId(`stat-${id}`).textContent = typeof result.stats[key] === 'number' ? count(result.stats[key]) : result.stats[key];
      const duplicates = result.stats.duplicateKeys;
      setStatus(`Valid JSON. ${minify ? 'Minified' : 'Formatted'}. ${duplicates ? `${count(duplicates)} duplicate key occurrence${duplicates === 1 ? '' : 's'} preserved.` : 'No duplicate keys.'}${result.stats.bom ? ' Leading BOM omitted.' : ''}`, 'valid');
    }

    form.addEventListener('submit', (event) => { event.preventDefault(); run(false); });
    input.addEventListener('input', invalidate);
    indent.addEventListener('change', invalidate);
    input.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.isComposing && !event.repeat) { event.preventDefault(); run(false); }
    });
    byId('minify-json').addEventListener('click', () => run(true));
    byId('example-json').addEventListener('click', () => { input.value = EXAMPLE; invalidate(); input.focus(); });
    byId('clear-json').addEventListener('click', () => { input.value = ''; invalidate(); input.focus(); });
    copy.addEventListener('click', async () => {
      if (!current) return;
      const activeRevision = revision;
      const activeOperation = ++operation;
      const text = current.output;
      const latest = () => activeRevision === revision && activeOperation === operation;
      exportStatus.textContent = 'Copying output...';
      try {
        if (typeof win.navigator.clipboard?.writeText !== 'function') throw new Error('Clipboard unavailable');
        await win.navigator.clipboard.writeText(text);
        if (latest()) exportStatus.textContent = 'Output copied.';
      } catch {
        if (!latest()) return;
        output.focus();
        output.select();
        exportStatus.textContent = 'Clipboard unavailable. Output is selected; press Ctrl+C or ⌘C to copy.';
      }
    });
    download.addEventListener('click', () => {
      if (!current) return;
      operation += 1;
      let url;
      let link;
      try {
        url = win.URL.createObjectURL(new win.Blob([current.output], { type: 'application/json;charset=utf-8' }));
        link = doc.createElement('a');
        link.href = url;
        link.download = 'jsondesk.json';
        doc.body.append(link);
        link.click();
        exportStatus.textContent = 'JSON download started.';
      } catch {
        output.focus();
        output.select();
        exportStatus.textContent = 'Download unavailable. Copy the output and save it as a JSON file.';
      } finally {
        if (link) link.remove();
        if (url) win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
      }
    });
    invalidate();
  }

  return Object.freeze({ MAX_INPUT_LENGTH, MAX_DEPTH, MAX_LEXEMES, MAX_OUTPUT_LENGTH, EXAMPLE, parseJSON, formatJSON, minifyJSON, initialize });
});
