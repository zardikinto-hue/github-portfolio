'use strict';

const HASHMARK_LIMITS = Object.freeze({
  maxTextCodeUnits: 500_000,
  maxFileBytes: 32 * 1024 * 1024,
});

const HASHMARK_ALGORITHMS = Object.freeze([
  Object.freeze({ name: 'SHA-256', hexLength: 64 }),
  Object.freeze({ name: 'SHA-384', hexLength: 96 }),
  Object.freeze({ name: 'SHA-512', hexLength: 128 }),
]);

function algorithmInfo(name) {
  const found = HASHMARK_ALGORITHMS.find((algorithm) => algorithm.name === name);
  if (!found) throw new RangeError('Unsupported digest algorithm.');
  return found;
}

function asBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  throw new TypeError('Input must be an ArrayBuffer or typed array.');
}

function bytesToHex(input) {
  const bytes = asBytes(input);
  let output = '';
  for (const byte of bytes) output += byte.toString(16).padStart(2, '0');
  return output;
}

function validateDigest(value, algorithm) {
  const info = algorithmInfo(algorithm);
  const text = String(value ?? '').trim();
  if (text === '') return Object.freeze({ state: 'incomplete', expectedLength: info.hexLength });
  if (text.length !== info.hexLength || !/^[0-9a-f]+$/i.test(text)) {
    return Object.freeze({ state: 'invalid', expectedLength: info.hexLength });
  }
  return Object.freeze({ state: 'valid', expectedLength: info.hexLength, value: text.toLowerCase() });
}

async function computeDigests(inputBytes, subtle = globalThis.crypto?.subtle) {
  const bytes = asBytes(inputBytes);
  if (bytes.byteLength > HASHMARK_LIMITS.maxFileBytes) throw new RangeError('Input exceeds the 32 MiB limit.');
  if (!subtle || typeof subtle.digest !== 'function') throw new Error('Web Crypto SHA-2 support is unavailable.');
  const entries = await Promise.all(HASHMARK_ALGORITHMS.map(async ({ name }) => {
    const digest = await subtle.digest(name, bytes);
    return [name, bytesToHex(digest)];
  }));
  return Object.freeze(Object.fromEntries(entries));
}

function initialize(doc) {
  const byId = (id) => doc.getElementById(id);
  const form = byId('hashmark-form');
  if (!form) return null;

  const els = {
    text: byId('source-text'),
    textPane: byId('text-pane'),
    textCount: byId('text-count'),
    file: byId('source-file'),
    filePane: byId('file-pane'),
    fileName: byId('file-name'),
    textMode: byId('choose-text'),
    fileMode: byId('choose-file'),
    generate: byId('generate-checksums'),
    clear: byId('clear-hashmark'),
    status: byId('hashmark-status'),
    algorithm: byId('compare-algorithm'),
    expected: byId('expected-digest'),
    expectedHelp: byId('expected-help'),
    comparison: byId('compare-status'),
    results: byId('hash-results'),
    empty: byId('ledger-empty'),
    resultMeta: byId('result-meta'),
    download: byId('download-ledger'),
  };
  if (Object.values(els).some((node) => !node)) return null;

  let sourceMode = 'text';
  let textTouched = false;
  let digests = null;
  let resultSource = '';
  let resultBytes = 0;
  let revision = 0;
  let busy = false;

  function setStatus(message, state = 'idle') {
    els.status.textContent = message;
    els.status.dataset.state = state;
  }

  function selectedFile() { return els.file.files?.[0] ?? null; }

  function hasSource() {
    if (sourceMode === 'file') return Boolean(selectedFile());
    return textTouched || els.text.value.length > 0;
  }

  function hasChanges() {
    return textTouched || els.text.value !== '' || Boolean(selectedFile()) || els.expected.value !== '' || els.algorithm.value !== 'SHA-256';
  }

  function updateControls() {
    els.generate.disabled = busy || !hasSource();
    els.clear.disabled = !hasChanges();
  }

  function selectedAlgorithm() { return algorithmInfo(els.algorithm.value); }

  function updateComparison() {
    const info = selectedAlgorithm();
    const validation = validateDigest(els.expected.value, info.name);
    els.expectedHelp.textContent = `Expected ${info.name}: ${info.hexLength} hexadecimal characters. Surrounding whitespace is ignored.`;
    if (validation.state === 'invalid') els.expected.setAttribute('aria-invalid', 'true');
    else els.expected.removeAttribute('aria-invalid');

    let state = validation.state;
    let message;
    if (validation.state === 'incomplete') message = `Enter an expected digest for ${info.name}.`;
    else if (validation.state === 'invalid') message = `Expected ${info.name} digest must be exactly ${info.hexLength} hexadecimal characters.`;
    else if (!digests) {
      state = 'waiting';
      message = `Generate checksums to compare the expected ${info.name} digest.`;
    } else if (validation.value === digests[info.name]) {
      state = 'match';
      message = `Matches ${info.name}.`;
    } else {
      state = 'mismatch';
      message = `Does not match ${info.name}.`;
    }
    els.comparison.dataset.state = state;
    els.comparison.textContent = message;
  }

  function clearOutput() {
    digests = null;
    resultSource = '';
    resultBytes = 0;
    els.results.hidden = true;
    els.empty.hidden = false;
    els.resultMeta.textContent = '';
    for (const algorithm of HASHMARK_ALGORITHMS) {
      byId(`digest-${algorithm.name.toLowerCase()}`).textContent = '—';
    }
    els.download.disabled = true;
    updateComparison();
  }

  function invalidate(message) {
    revision += 1;
    busy = false;
    clearOutput();
    if (message) setStatus(message, 'idle');
    updateControls();
  }

  function syncSourceMode() {
    const isText = sourceMode === 'text';
    els.textMode.classList.toggle('is-active', isText);
    els.fileMode.classList.toggle('is-active', !isText);
    els.textMode.setAttribute('aria-pressed', String(isText));
    els.fileMode.setAttribute('aria-pressed', String(!isText));
    els.textPane.hidden = !isText;
    els.filePane.hidden = isText;
    els.text.disabled = !isText;
    els.file.disabled = isText;
  }

  function switchSource(mode) {
    if (sourceMode === mode) return;
    sourceMode = mode;
    if (mode === 'text') {
      els.file.value = '';
      els.fileName.textContent = 'No file selected.';
    }
    syncSourceMode();
    invalidate(mode === 'text' ? 'Text source selected. Enter text to begin.' : 'Local file source selected. Choose a file to begin.');
  }

  function renderDigests(result, source, byteLength) {
    digests = result;
    resultSource = source;
    resultBytes = byteLength;
    for (const algorithm of HASHMARK_ALGORITHMS) {
      const id = `digest-${algorithm.name.toLowerCase()}`;
      byId(id).textContent = result[algorithm.name];
    }
    els.resultMeta.textContent = `${source === 'text' ? 'Pasted text encoded as UTF-8' : 'Exact selected file bytes'} · ${byteLength.toLocaleString('en-US')} bytes`;
    els.results.hidden = false;
    els.empty.hidden = true;
    els.download.disabled = false;
    updateComparison();
  }

  async function generate(event) {
    event.preventDefault();
    if (busy || !hasSource()) return;
    const runRevision = ++revision;
    const runMode = sourceMode;
    const file = runMode === 'file' ? selectedFile() : null;
    const text = runMode === 'text' ? els.text.value : '';
    busy = true;
    clearOutput();
    updateControls();

    try {
      let bytes;
      if (runMode === 'file') {
        if (!file) throw new RangeError('Choose a local file before generating checksums.');
        if (file.size > HASHMARK_LIMITS.maxFileBytes) throw new RangeError('Choose a file no larger than 32 MiB.');
        setStatus('Reading the exact selected file bytes…', 'working');
        const buffer = await file.arrayBuffer();
        if (runRevision !== revision) return;
        bytes = new Uint8Array(buffer);
        if (bytes.byteLength !== file.size) throw new Error('The selected file could not be read completely.');
      } else {
        if (text.length > HASHMARK_LIMITS.maxTextCodeUnits) throw new RangeError('Text must be 500,000 UTF-16 units or fewer.');
        bytes = new TextEncoder().encode(text);
      }
      if (runRevision !== revision) return;
      setStatus('Generating SHA-256, SHA-384 and SHA-512…', 'working');
      const result = await computeDigests(bytes);
      if (runRevision !== revision) return;
      renderDigests(result, runMode, bytes.byteLength);
      busy = false;
      setStatus(`Checksums generated for ${runMode === 'text' ? 'the text input' : 'the selected local file'}.`, 'ready');
      updateControls();
    } catch (error) {
      if (runRevision !== revision) return;
      busy = false;
      clearOutput();
      const message = error instanceof RangeError ? error.message : 'Hashing failed. Check Web Crypto support and try again.';
      setStatus(message, 'error');
      updateControls();
    }
  }

  function ledgerText() {
    const sourceLine = resultSource === 'text' ? 'Source: pasted text (UTF-8)' : 'Source: selected local file bytes';
    return [
      'Hashmark checksum ledger',
      sourceLine,
      `Input bytes: ${resultBytes}`,
      '',
      ...HASHMARK_ALGORITHMS.map(({ name }) => `${name}: ${digests[name]}`),
      '',
    ].join('\n');
  }

  function download() {
    if (!digests) return;
    const view = doc.defaultView || globalThis;
    const blob = new view.Blob([ledgerText()], { type: 'text/plain;charset=utf-8' });
    const url = view.URL.createObjectURL(blob);
    const link = doc.createElement('a');
    link.href = url;
    link.download = 'hashmark-checksums.txt';
    doc.body.append(link);
    link.click();
    link.remove();
    view.setTimeout(() => view.URL.revokeObjectURL(url), 1000);
    setStatus('Checksum ledger download prepared.', 'ready');
  }

  els.textMode.addEventListener('click', () => switchSource('text'));
  els.fileMode.addEventListener('click', () => switchSource('file'));
  els.text.addEventListener('focus', () => {
    if (!textTouched && els.text.value === '') {
      textTouched = true;
      setStatus('Empty text is ready to hash.');
      updateControls();
    }
  });
  els.text.addEventListener('input', () => {
    textTouched = true;
    const tooLong = els.text.value.length > HASHMARK_LIMITS.maxTextCodeUnits;
    if (tooLong) els.text.setAttribute('aria-invalid', 'true');
    else els.text.removeAttribute('aria-invalid');
    els.textCount.textContent = `${els.text.value.length.toLocaleString('en-US')} / 500,000 UTF-16 units`;
    invalidate(tooLong ? 'Text exceeds the 500,000 UTF-16 unit limit.' : 'Text changed. Generate checksums to update the ledger.');
  });
  els.file.addEventListener('change', () => {
    sourceMode = 'file';
    syncSourceMode();
    const file = selectedFile();
    els.fileName.textContent = file ? `Selected file: ${file.name}` : 'No file selected.';
    invalidate(file ? 'File selected. Generate checksums to read its exact bytes.' : 'No file selected. Choose a local file to begin.');
  });
  els.expected.addEventListener('input', () => invalidate('Expected digest changed. Generate checksums to compare it.'));
  els.algorithm.addEventListener('change', () => invalidate(`${els.algorithm.value} selected. Generate checksums to compare this algorithm.`));
  form.addEventListener('submit', generate);
  els.clear.addEventListener('click', () => {
    revision += 1;
    busy = false;
    sourceMode = 'text';
    textTouched = false;
    els.text.value = '';
    els.text.removeAttribute('aria-invalid');
    els.textCount.textContent = '0 / 500,000 UTF-16 units';
    els.file.value = '';
    els.fileName.textContent = 'No file selected.';
    els.algorithm.value = 'SHA-256';
    els.expected.value = '';
    els.expected.removeAttribute('aria-invalid');
    syncSourceMode();
    clearOutput();
    setStatus('Cleared. Enter text or choose a local file to begin.', 'idle');
    updateControls();
  });
  els.download.addEventListener('click', download);

  syncSourceMode();
  clearOutput();
  setStatus('Enter text or choose a local file to begin.', 'idle');
  updateControls();
  return Object.freeze({ clear: () => els.clear.click(), generate, invalidate });
}

const HASHMARK_API = Object.freeze({
  LIMITS: HASHMARK_LIMITS,
  ALGORITHMS: HASHMARK_ALGORITHMS,
  validateDigest,
  bytesToHex,
  computeDigests,
  initialize,
});

if (typeof module !== 'undefined' && module.exports) module.exports = HASHMARK_API;
if (typeof window !== 'undefined') window.Hashmark = HASHMARK_API;
if (typeof document !== 'undefined') initialize(document);
