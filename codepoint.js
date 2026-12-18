const CODEPOINT_MAX_UNITS = 5000;
const CODEPOINT_TABLE_LIMIT = 200;
const CODEPOINT_UNPAIRED_LISTED = 5;
const CODEPOINT_EXAMPLE = 'Hello, мир! 🌍\nCafé — 42 €';

const CODEPOINT_FORMATS = Object.freeze({
  utf8: Object.freeze({ label: 'UTF-8 hex bytes', hint: 'Lowercase hex byte pairs separated by single spaces. No byte-order mark is added.', file: 'codepoint-utf8.txt', mime: 'text/plain' }),
  base64: Object.freeze({ label: 'Base64', hint: 'Standard Base64 (RFC 4648) of the UTF-8 bytes, with = padding and no line breaks.', file: 'codepoint-base64.txt', mime: 'text/plain' }),
  url: Object.freeze({ label: 'URL percent-encoding', hint: "Matches encodeURIComponent: letters, digits and - _ . ! ~ * ' ( ) stay literal; a space becomes %20.", file: 'codepoint-url.txt', mime: 'text/plain' }),
  json: Object.freeze({ label: 'JSON escaped string', hint: 'A quoted JSON string as JSON.stringify emits it. Non-ASCII characters stay literal; quotes, backslashes and control characters are escaped.', file: 'codepoint.json', mime: 'application/json' }),
  points: Object.freeze({ label: 'Code point list (TSV)', hint: 'Tab-separated: index, code point, visible glyph, UTF-8 hex bytes and UTF-16 units. One header row, then one row per code point.', file: 'codepoint-points.tsv', mime: 'text/tab-separated-values' }),
});

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const MARK_PATTERN = /\p{M}/u;
const INVISIBLE_PATTERN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const SPACE_SEPARATOR_PATTERN = /\p{Zs}/u;

function formatNumber(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function hex4(unit) {
  return unit.toString(16).toUpperCase().padStart(4, '0');
}

function formatCodePoint(codePoint) {
  return `U+${codePoint.toString(16).toUpperCase().padStart(4, '0')}`;
}

function isHighSurrogate(unit) {
  return unit >= 0xd800 && unit <= 0xdbff;
}

function isLowSurrogate(unit) {
  return unit >= 0xdc00 && unit <= 0xdfff;
}

function isScalar(codePoint) {
  return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff && !(codePoint >= 0xd800 && codePoint <= 0xdfff);
}

function utf8BytesForCodePoint(codePoint) {
  if (!isScalar(codePoint)) throw new RangeError('Code point is not a Unicode scalar value.');
  if (codePoint < 0x80) return [codePoint];
  if (codePoint < 0x800) return [0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f)];
  if (codePoint < 0x10000) return [0xe0 | (codePoint >> 12), 0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f)];
  return [0xf0 | (codePoint >> 18), 0x80 | ((codePoint >> 12) & 0x3f), 0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f)];
}

function bytesToHex(bytes) {
  return bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(' ');
}

function visibleGlyph(codePoint, glyph) {
  if (codePoint === 0x20) return '\u2420';
  if (codePoint < 0x20) return String.fromCodePoint(0x2400 + codePoint);
  if (codePoint === 0x7f) return '\u2421';
  if (INVISIBLE_PATTERN.test(glyph) || SPACE_SEPARATOR_PATTERN.test(glyph)) return `\\u{${codePoint.toString(16).toUpperCase()}}`;
  if (MARK_PATTERN.test(glyph)) return `\u25cc${glyph}`;
  return glyph;
}

function scanText(text) {
  const rows = [];
  const unpaired = [];
  for (let unitIndex = 0; unitIndex < text.length;) {
    const first = text.charCodeAt(unitIndex);
    const next = unitIndex + 1 < text.length ? text.charCodeAt(unitIndex + 1) : -1;
    if (isHighSurrogate(first) && isLowSurrogate(next)) {
      const codePoint = 0x10000 + ((first - 0xd800) << 10) + (next - 0xdc00);
      const glyph = String.fromCodePoint(codePoint);
      const bytes = utf8BytesForCodePoint(codePoint);
      rows.push({ index: rows.length, unitIndex, width: 2, kind: 'pair', valid: true, codePoint, display: formatCodePoint(codePoint), glyph, glyphDisplay: visibleGlyph(codePoint, glyph), utf16Hex: [hex4(first), hex4(next)], utf8Hex: bytesToHex(bytes), utf8Bytes: bytes });
      unitIndex += 2;
    } else if (isHighSurrogate(first) || isLowSurrogate(first)) {
      const kind = isHighSurrogate(first) ? 'lone-high' : 'lone-low';
      rows.push({ index: rows.length, unitIndex, width: 1, kind, valid: false, codePoint: null, display: formatCodePoint(first), glyph: null, glyphDisplay: '\ufffd', utf16Hex: [hex4(first)], utf8Hex: null, utf8Bytes: null });
      unpaired.push({ codePointIndex: rows.length - 1, unitIndex, hex: formatCodePoint(first), kind });
      unitIndex += 1;
    } else {
      const glyph = String.fromCodePoint(first);
      const bytes = utf8BytesForCodePoint(first);
      rows.push({ index: rows.length, unitIndex, width: 1, kind: 'scalar', valid: true, codePoint: first, display: formatCodePoint(first), glyph, glyphDisplay: visibleGlyph(first, glyph), utf16Hex: [hex4(first)], utf8Hex: bytesToHex(bytes), utf8Bytes: bytes });
      unitIndex += 1;
    }
  }
  return { rows, unpaired };
}

function encodeUtf8(text) {
  if (typeof text !== 'string') throw new TypeError('Text to encode must be a string.');
  const bytes = [];
  for (let unitIndex = 0; unitIndex < text.length;) {
    const first = text.charCodeAt(unitIndex);
    const next = unitIndex + 1 < text.length ? text.charCodeAt(unitIndex + 1) : -1;
    if (isHighSurrogate(first) && isLowSurrogate(next)) {
      bytes.push(...utf8BytesForCodePoint(0x10000 + ((first - 0xd800) << 10) + (next - 0xdc00)));
      unitIndex += 2;
    } else if (isHighSurrogate(first) || isLowSurrogate(first)) {
      throw new Error(`Unpaired surrogate ${formatCodePoint(first)} at UTF-16 index ${unitIndex} cannot be encoded as UTF-8.`);
    } else {
      bytes.push(...utf8BytesForCodePoint(first));
      unitIndex += 1;
    }
  }
  return bytes;
}

function bytesToBase64(bytes) {
  let output = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    output += BASE64_ALPHABET[first >> 2];
    if (second === undefined) { output += BASE64_ALPHABET[(first & 3) << 4] + '=='; continue; }
    output += BASE64_ALPHABET[((first & 3) << 4) | (second >> 4)];
    if (third === undefined) { output += BASE64_ALPHABET[(second & 15) << 2] + '='; continue; }
    output += BASE64_ALPHABET[((second & 15) << 2) | (third >> 6)] + BASE64_ALPHABET[third & 63];
  }
  return output;
}

function pointsOutput(rows) {
  if (!rows.length) return '';
  const lines = ['#\tCode point\tGlyph\tUTF-8 hex\tUTF-16 units'];
  rows.forEach((row) => lines.push(`${row.index}\t${row.display}\t${row.glyphDisplay}\t${row.utf8Hex ?? 'unpaired'}\t${row.utf16Hex.join(' ')}`));
  return lines.join('\n');
}

function describeUnpaired(unpaired, limit = CODEPOINT_UNPAIRED_LISTED) {
  const listed = unpaired.slice(0, limit).map((item) => `code point #${item.codePointIndex} (UTF-16 index ${item.unitIndex}, ${item.hex})`);
  const more = unpaired.length > limit ? ` and ${unpaired.length - limit} more` : '';
  return `${listed.join('; ')}${more}`;
}

function inspectText(text) {
  if (typeof text !== 'string') return { ok: false, valid: false, reason: 'type', error: 'Text to inspect must be a string.', counts: { codePoints: null, utf16Units: null, utf8Bytes: null }, unpaired: [], rows: [], encodings: null };
  const utf16Units = text.length;
  if (utf16Units > CODEPOINT_MAX_UNITS) return {
    ok: false, valid: false, reason: 'too-long',
    error: `Text has ${formatNumber(utf16Units)} UTF-16 code units; the limit is ${formatNumber(CODEPOINT_MAX_UNITS)}. Shorten the text to inspect it.`,
    counts: { codePoints: null, utf16Units, utf8Bytes: null }, unpaired: [], rows: [], encodings: null,
  };
  const { rows, unpaired } = scanText(text);
  const counts = { codePoints: rows.length, utf16Units, utf8Bytes: null };
  if (unpaired.length) return {
    ok: false, valid: false, reason: 'unpaired-surrogate',
    error: `Invalid Unicode: ${unpaired.length} unpaired surrogate${unpaired.length === 1 ? '' : 's'} at ${describeUnpaired(unpaired)}. UTF-8 has no encoding for a lone surrogate, and TextEncoder would silently replace it with U+FFFD, so the encoded outputs are disabled.`,
    counts, unpaired, rows, encodings: null,
  };
  const utf8Bytes = [];
  rows.forEach((row) => utf8Bytes.push(...row.utf8Bytes));
  counts.utf8Bytes = utf8Bytes.length;
  const encodings = {
    utf8: rows.map((row) => row.utf8Hex).join(' '),
    base64: bytesToBase64(utf8Bytes),
    url: encodeURIComponent(text),
    json: JSON.stringify(text),
    points: pointsOutput(rows),
  };
  return { ok: true, valid: true, reason: null, error: null, counts, unpaired: [], rows, encodings };
}

function tablePreview(inspection, limit = CODEPOINT_TABLE_LIMIT) {
  const rows = Array.isArray(inspection?.rows) ? inspection.rows : [];
  const max = Number.isInteger(limit) && limit >= 0 ? limit : CODEPOINT_TABLE_LIMIT;
  const shown = rows.slice(0, max);
  return { rows: shown, total: rows.length, omitted: rows.length - shown.length };
}

if (typeof module !== 'undefined' && module.exports) module.exports = {
  CODEPOINT_MAX_UNITS, CODEPOINT_TABLE_LIMIT, CODEPOINT_UNPAIRED_LISTED, CODEPOINT_EXAMPLE, CODEPOINT_FORMATS,
  inspectText, encodeUtf8, utf8BytesForCodePoint, bytesToBase64, bytesToHex, tablePreview, formatNumber,
};

if (typeof document !== 'undefined') initializeCodepoint(document);

function initializeCodepoint(doc) {
  const form = doc.querySelector('#text-form');
  const input = doc.querySelector('#text-input');
  const counter = doc.querySelector('#input-counter');
  const controls = doc.querySelector('.cp-controls');
  const formatSelect = doc.querySelector('#format-select');
  const output = doc.querySelector('#output-text');
  const outputLabel = doc.querySelector('#output-format-label');
  const outputSize = doc.querySelector('#output-size');
  const formatHint = doc.querySelector('#format-hint');
  const copyButton = doc.querySelector('#copy-output');
  const downloadButton = doc.querySelector('#download-output');
  const status = doc.querySelector('#codepoint-status');
  const alert = doc.querySelector('#unicode-alert');
  const metrics = doc.querySelector('#metrics');
  const metricCodePoints = doc.querySelector('#metric-codepoints');
  const metricUtf16 = doc.querySelector('#metric-utf16');
  const metricUtf8 = doc.querySelector('#metric-utf8');
  const metricStatus = doc.querySelector('#metric-status');
  const rowsBody = doc.querySelector('#codepoint-rows');
  const tableWrap = doc.querySelector('#table-wrap');
  const tableEmpty = doc.querySelector('#table-empty');
  const tableNote = doc.querySelector('#table-note');
  const stateLabels = { valid: 'Valid Unicode', empty: 'No text', 'unpaired-surrogate': 'Unpaired surrogate', 'too-long': 'Over limit', type: 'Invalid' };
  let result = null;
  let format = CODEPOINT_FORMATS[formatSelect.value] ? formatSelect.value : 'utf8';
  let stateRevision = 0;

  function setStatus(message) {
    if (status.textContent !== message) status.textContent = message;
  }

  function currentState() {
    if (!result) return 'empty';
    if (result.ok) return result.counts.codePoints === 0 ? 'empty' : 'valid';
    return result.reason || 'type';
  }

  function defaultStatus() {
    const state = currentState();
    if (state === 'valid') return `Ready: ${formatNumber(result.counts.codePoints)} code points. Every output is exact; no replacement characters are added.`;
    if (state === 'empty') return `Enter or paste text to inspect. Up to ${formatNumber(CODEPOINT_MAX_UNITS)} UTF-16 code units.`;
    if (state === 'unpaired-surrogate') return 'Unpaired surrogate found. Encoded outputs are disabled; read the Unicode alert for the affected indices.';
    if (state === 'too-long') return `Over the ${formatNumber(CODEPOINT_MAX_UNITS)} code-unit limit. Shorten the text to inspect it.`;
    return result.error || 'Enter text to inspect.';
  }

  function updateCounter() {
    const units = input.value.length;
    counter.textContent = `${formatNumber(units)} / ${formatNumber(CODEPOINT_MAX_UNITS)} code units`;
    counter.classList.toggle('is-over', units > CODEPOINT_MAX_UNITS);
  }

  function renderFormatHint() {
    const info = CODEPOINT_FORMATS[format];
    formatHint.textContent = info.hint;
    outputLabel.textContent = info.label;
    output.setAttribute('aria-label', `${info.label} output`);
  }

  function renderMetrics() {
    const state = currentState();
    metrics.dataset.state = state;
    const counts = result.counts;
    metricCodePoints.textContent = state === 'valid' || state === 'unpaired-surrogate' ? formatNumber(counts.codePoints) : state === 'empty' ? '0' : '\u2014';
    metricUtf16.textContent = typeof counts.utf16Units === 'number' ? formatNumber(counts.utf16Units) : '\u2014';
    metricUtf8.textContent = state === 'valid' || state === 'empty' ? formatNumber(counts.utf8Bytes) : '\u2014';
    metricStatus.textContent = stateLabels[state] || 'Invalid';
    controls.classList.toggle('is-invalid', state !== 'valid' && state !== 'empty');
  }

  function renderAlert() {
    if (result && !result.ok) {
      if (alert.textContent !== result.error) alert.textContent = result.error;
      alert.hidden = false;
    } else {
      alert.hidden = true;
      alert.textContent = '';
    }
  }

  function renderTable() {
    rowsBody.replaceChildren();
    const preview = tablePreview(result);
    if (!preview.total) {
      tableWrap.hidden = true;
      tableEmpty.hidden = false;
      tableEmpty.textContent = currentState() === 'too-long' ? 'No rows are scanned while the text is over the limit.' : 'No code points yet. Enter or load text to inspect.';
      tableNote.textContent = '';
      return;
    }
    tableWrap.hidden = false;
    tableEmpty.hidden = true;
    preview.rows.forEach((row) => {
      const tr = doc.createElement('tr');
      if (!row.valid) tr.className = 'cp-row-unpaired';
      const index = doc.createElement('td');
      index.className = 'cp-index';
      index.textContent = String(row.index);
      const glyph = doc.createElement('td');
      glyph.className = 'cp-glyph';
      glyph.textContent = row.glyphDisplay;
      if (!row.valid) glyph.setAttribute('aria-label', `Unpaired surrogate ${row.display}`);
      const point = doc.createElement('td');
      point.className = 'cp-point';
      const code = doc.createElement('span');
      code.className = 'cp-uplus';
      code.textContent = row.display;
      point.append(code);
      if (!row.valid) {
        const flag = doc.createElement('span');
        flag.className = 'cp-flag';
        flag.textContent = row.kind === 'lone-high' ? 'unpaired high' : 'unpaired low';
        point.append(flag);
      }
      const utf8 = doc.createElement('td');
      utf8.className = 'cp-utf8';
      utf8.textContent = row.utf8Hex ?? '\u2014';
      const utf16 = doc.createElement('td');
      utf16.className = 'cp-utf16';
      utf16.textContent = row.utf16Hex.join(' ');
      tr.append(index, glyph, point, utf8, utf16);
      rowsBody.append(tr);
    });
    if (!result.ok) tableNote.textContent = `Showing the first ${formatNumber(preview.rows.length)} of ${formatNumber(preview.total)} entries; unpaired rows are marked.`;
    else if (preview.omitted) tableNote.textContent = `Showing the first ${formatNumber(preview.rows.length)} of ${formatNumber(preview.total)} code points. ${formatNumber(preview.omitted)} more are not listed here.`;
    else tableNote.textContent = `Showing all ${formatNumber(preview.total)} code point${preview.total === 1 ? '' : 's'}.`;
  }

  function renderOutput() {
    renderFormatHint();
    const state = currentState();
    const blocked = state !== 'valid';
    output.disabled = blocked;
    copyButton.disabled = blocked;
    downloadButton.disabled = blocked;
    if (blocked) {
      output.value = '';
      outputSize.textContent = 'No output';
      return;
    }
    const value = result.encodings[format];
    output.value = value;
    const count = [...value].length;
    outputSize.textContent = `${formatNumber(count)} output code point${count === 1 ? '' : 's'}`;
  }

  function render() {
    updateCounter();
    renderMetrics();
    renderAlert();
    renderTable();
    renderOutput();
    if (result.ok) input.removeAttribute('aria-invalid');
    else input.setAttribute('aria-invalid', 'true');
    setStatus(defaultStatus());
  }

  function inspect(statusOverride) {
    stateRevision += 1;
    result = inspectText(input.value);
    render();
    if (statusOverride) setStatus(statusOverride);
  }

  function copyBlockedMessage() {
    return 'Clipboard access is unavailable here. Use Download instead.';
  }

  function copyOutput() {
    const state = currentState();
    if (state !== 'valid') return;
    const info = CODEPOINT_FORMATS[format];
    const revision = stateRevision;
    const value = result.encodings[format];
    const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : null;
    if (!clipboard || typeof clipboard.writeText !== 'function') { setStatus(copyBlockedMessage()); return; }
    clipboard.writeText(value).then(() => {
      if (revision === stateRevision) setStatus(`${info.label} copied to the clipboard.`);
    }).catch(() => {
      if (revision === stateRevision) setStatus(copyBlockedMessage());
    });
  }

  function downloadOutput() {
    const state = currentState();
    if (state !== 'valid') return;
    const info = CODEPOINT_FORMATS[format];
    const objectUrl = URL.createObjectURL(new Blob([result.encodings[format]], { type: `${info.mime};charset=utf-8` }));
    const link = doc.createElement('a');
    link.href = objectUrl;
    link.download = info.file;
    doc.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    setStatus(`${info.label} download prepared.`);
  }

  input.addEventListener('input', () => inspect());
  form.addEventListener('submit', (event) => { event.preventDefault(); inspect(); });
  formatSelect.addEventListener('change', () => {
    stateRevision += 1;
    if (!CODEPOINT_FORMATS[formatSelect.value]) formatSelect.value = 'utf8';
    format = formatSelect.value;
    renderOutput();
    const state = currentState();
    if (state === 'valid') setStatus(`${CODEPOINT_FORMATS[format].label} output ready.`);
    else setStatus(defaultStatus());
  });
  copyButton.addEventListener('click', copyOutput);
  downloadButton.addEventListener('click', downloadOutput);
  doc.querySelector('#load-example').addEventListener('click', () => {
    input.value = CODEPOINT_EXAMPLE;
    inspect('Example text loaded.');
  });
  doc.querySelector('#clear-text').addEventListener('click', () => {
    input.value = '';
    inspect('Text cleared. Enter or paste text to inspect.');
    input.focus();
  });
  inspect();
}
