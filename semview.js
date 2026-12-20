'use strict';

const LIMITS = Object.freeze({
  maxVersionLength: 256,
  maxBulkUnits: 200000,
  maxVersions: 1000,
});

const EXAMPLE = Object.freeze({
  left: '2.0.0-rc.1+build.7',
  right: '2.0.0',
  list: '2.0.0+build.9\n2.0.0-rc.1\n\n2.0.0\r2.0.0+build.1\n1.9.9',
  compare: Object.freeze({ a: '2.0.0-rc.1+build.7', b: '2.0.0' }),
  sort: Object.freeze(['2.0.0+build.9', '2.0.0-rc.1', '2.0.0', '2.0.0+build.1', '1.9.9']),
});

const CORE_PART = '(?:0|[1-9][0-9]*)';
const IDENTIFIER = '[0-9A-Za-z-]+';
const VERSION_PATTERN = new RegExp(`^(${CORE_PART})\\.(${CORE_PART})\\.(${CORE_PART})(?:-(${IDENTIFIER}(?:\\.${IDENTIFIER})*))?(?:\\+(${IDENTIFIER}(?:\\.${IDENTIFIER})*))?$`);
const NUMERIC = /^[0-9]+$/;

function frozen(value) {
  return Object.freeze(value);
}

function invalid(error, code = 'invalid') {
  return frozen({ ok: false, valid: false, code, error });
}

function parseVersion(value) {
  if (typeof value !== 'string') return invalid('Version must be text.', 'type');
  if (value.length > LIMITS.maxVersionLength) return invalid(`Version must be ${LIMITS.maxVersionLength} UTF-16 units or fewer.`, 'length');
  if (value.length === 0) return invalid('Enter a version.', 'empty');
  const match = VERSION_PATTERN.exec(value);
  if (!match) return invalid('Use SemVer 2.0.0: major.minor.patch with optional prerelease and build metadata.', 'syntax');
  const prerelease = match[4] ? match[4].split('.') : [];
  const build = match[5] ? match[5].split('.') : [];
  if (prerelease.some((part) => NUMERIC.test(part) && part.length > 1 && part.startsWith('0'))) {
    return invalid('Numeric prerelease identifiers cannot have leading zeroes.', 'syntax');
  }
  return frozen({
    ok: true,
    valid: true,
    original: value,
    major: match[1],
    minor: match[2],
    patch: match[3],
    core: frozen([match[1], match[2], match[3]]),
    prerelease: frozen(prerelease),
    build: frozen(build),
    buildMetadata: match[5] || '',
  });
}

function compareDigits(left, right) {
  if (left.length !== right.length) return left.length < right.length ? -1 : 1;
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function compareIdentifiers(left, right) {
  const leftNumeric = NUMERIC.test(left);
  const rightNumeric = NUMERIC.test(right);
  if (leftNumeric && rightNumeric) return compareDigits(left, right);
  if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function parsedVersion(value) {
  if (value && typeof value === 'object' && value.ok === true && typeof value.original === 'string') return value;
  const result = parseVersion(value);
  if (!result.ok) throw new TypeError(result.error);
  return result;
}

function compareVersions(left, right) {
  const a = parsedVersion(left);
  const b = parsedVersion(right);
  for (const part of ['major', 'minor', 'patch']) {
    const result = compareDigits(a[part], b[part]);
    if (result) return result;
  }
  const aRelease = a.prerelease;
  const bRelease = b.prerelease;
  if (!aRelease.length && !bRelease.length) return 0;
  if (!aRelease.length) return 1;
  if (!bRelease.length) return -1;
  const count = Math.min(aRelease.length, bRelease.length);
  for (let index = 0; index < count; index += 1) {
    const result = compareIdentifiers(aRelease[index], bRelease[index]);
    if (result) return result;
  }
  if (aRelease.length === bRelease.length) return 0;
  return aRelease.length < bRelease.length ? -1 : 1;
}

function sortParsed(values) {
  return values.map((value, index) => ({ value, index })).sort((left, right) => {
    return compareVersions(left.value, right.value) || left.index - right.index;
  }).map((entry) => entry.value);
}

function batchFailure(error, code = 'invalid') {
  return frozen({ ok: false, valid: false, code, error, sorted: frozen([]), versions: frozen([]), output: '', blankLines: 0, count: 0 });
}

function sortText(text) {
  if (typeof text !== 'string') return batchFailure('Version list must be text.', 'type');
  if (text.length > LIMITS.maxBulkUnits) return batchFailure(`Keep the version list to ${LIMITS.maxBulkUnits.toLocaleString('en-US')} UTF-16 units or fewer.`, 'length');
  const lines = text.split(/\r\n|\n|\r/);
  const values = [];
  let blankLines = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() === '') {
      blankLines += 1;
      continue;
    }
    if (values.length >= LIMITS.maxVersions) return batchFailure(`A batch can contain at most ${LIMITS.maxVersions.toLocaleString('en-US')} non-empty versions.`, 'count');
    const parsed = parseVersion(line);
    if (!parsed.ok) return frozen({ ...batchFailure(`Line ${index + 1}: ${parsed.error}`, 'line'), lineNumber: index + 1 });
    values.push(line);
  }
  if (!values.length) return frozen({ ...batchFailure('Enter at least one non-empty version.', 'empty'), blankLines });
  const sorted = frozen(sortParsed(values));
  return frozen({
    ok: true,
    valid: true,
    sorted,
    versions: sorted,
    output: sorted.join('\n'),
    blankLines,
    count: sorted.length,
  });
}

function sortVersions(input) {
  if (Array.isArray(input)) {
    if (input.length > LIMITS.maxVersions) throw new RangeError(`A batch can contain at most ${LIMITS.maxVersions.toLocaleString('en-US')} versions.`);
    let units = 0;
    const values = input.map((value) => {
      if (typeof value !== 'string') throw new TypeError('Every version must be text.');
      units += value.length + (units ? 1 : 0);
      const parsed = parseVersion(value);
      if (!parsed.ok) throw new TypeError(parsed.error);
      return value;
    });
    if (units > LIMITS.maxBulkUnits) throw new RangeError(`Keep the version list to ${LIMITS.maxBulkUnits.toLocaleString('en-US')} UTF-16 units or fewer.`);
    return frozen(sortParsed(values));
  }
  return sortText(input);
}

function displayRelation(result) {
  if (result === 0) return 'Equal precedence';
  return result < 0 ? 'Version B has higher precedence' : 'Version A has higher precedence';
}

function displayExpression(left, right, result) {
  const sign = result === 0 ? '=' : result < 0 ? '<' : '>';
  return `${left} ${sign} ${right}`;
}

function makeDownload(doc, name, content) {
  const objectUrl = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const link = doc.createElement('a');
  link.href = objectUrl;
  link.download = name;
  doc.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function initialize(doc) {
  const root = doc || (typeof document !== 'undefined' ? document : null);
  if (!root || !root.querySelector) return frozen({});
  if (root.documentElement?.dataset.semviewReady === 'true') return frozen({});
  const compareForm = root.querySelector('#compare-form');
  const sortForm = root.querySelector('#sort-form');
  if (!compareForm || !sortForm) return frozen({});
  if (root.documentElement) root.documentElement.dataset.semviewReady = 'true';

  const leftInput = root.querySelector('#version-a');
  const rightInput = root.querySelector('#version-b');
  const compareResult = root.querySelector('#compare-result');
  const compareStatus = root.querySelector('#compare-status');
  const compareVerdict = root.querySelector('#compare-verdict');
  const compareExpression = root.querySelector('#compare-expression');
  const compareExplanation = root.querySelector('#compare-explanation');
  const copyComparison = root.querySelector('#copy-comparison');
  const listInput = root.querySelector('#version-list');
  const sortResult = root.querySelector('#sort-result');
  const sortStatus = root.querySelector('#sort-status');
  const sortedOutput = root.querySelector('#sorted-output');
  const sortCount = root.querySelector('#sort-count');
  const copySorted = root.querySelector('#copy-sorted');
  const downloadSorted = root.querySelector('#download-sorted');
  let compareData = null;
  let sortData = null;
  let compareRevision = 0;
  let sortRevision = 0;

  function setState(node, state) {
    if (node) node.dataset.state = state;
  }

  function clearCompareResult(message = 'Enter two versions, then compare them.') {
    compareData = null;
    compareVerdict.textContent = 'Awaiting two versions';
    compareExpression.textContent = '—';
    compareExplanation.textContent = 'Precedence appears here after an explicit comparison.';
    compareStatus.textContent = message;
    setState(compareResult, 'empty');
    copyComparison.disabled = true;
  }

  function clearSortResult(message = 'Paste one version per line, then sort the release ledger.') {
    sortData = null;
    sortedOutput.textContent = '';
    sortCount.textContent = 'No sorted list';
    sortStatus.textContent = message;
    setState(sortResult, 'empty');
    copySorted.disabled = true;
    downloadSorted.disabled = true;
  }

  function markFields(fields, bad) {
    fields.forEach((field) => {
      if (bad.has(field)) field.setAttribute('aria-invalid', 'true');
      else field.removeAttribute('aria-invalid');
    });
  }

  function runCompare() {
    const left = parseVersion(leftInput.value);
    const right = parseVersion(rightInput.value);
    const bad = new Set();
    if (!left.ok) bad.add(leftInput);
    if (!right.ok) bad.add(rightInput);
    markFields([leftInput, rightInput], bad);
    compareData = null;
    copyComparison.disabled = true;
    if (!left.ok && !right.ok && left.code === 'empty' && right.code === 'empty') {
      leftInput.removeAttribute('aria-invalid');
      rightInput.removeAttribute('aria-invalid');
      clearCompareResult();
      return;
    }
    if (!left.ok || !right.ok) {
      compareVerdict.textContent = 'Comparison needs two valid versions';
      compareExpression.textContent = '—';
      compareExplanation.textContent = 'SemVer 2.0.0 versions have three numeric core parts; fix the highlighted field.';
      compareStatus.textContent = left.ok ? `Version B: ${right.error}` : right.ok ? `Version A: ${left.error}` : 'Enter two valid SemVer 2.0.0 versions.';
      setState(compareResult, 'invalid');
      return;
    }
    const result = compareVersions(left, right);
    compareData = { left: left.original, right: right.original, result, expression: displayExpression(left.original, right.original, result) };
    compareVerdict.textContent = displayRelation(result);
    compareExpression.textContent = compareData.expression;
    compareExplanation.textContent = result === 0
      ? 'Core and prerelease precedence match. Build metadata stays visible but does not change precedence.'
      : result < 0
        ? 'A prerelease has lower precedence than its released core.'
        : 'The left version sorts after the right version by SemVer precedence.';
    compareStatus.textContent = 'Comparison updated locally.';
    setState(compareResult, 'valid');
    copyComparison.disabled = false;
  }

  function runSort() {
    const data = sortVersions(listInput.value);
    sortData = null;
    copySorted.disabled = true;
    downloadSorted.disabled = true;
    if (!data.ok) {
      sortedOutput.textContent = '';
      sortCount.textContent = 'No sorted list';
      sortStatus.textContent = data.error;
      if (data.code === 'empty') {
        listInput.removeAttribute('aria-invalid');
        setState(sortResult, 'empty');
      } else {
        listInput.setAttribute('aria-invalid', 'true');
        setState(sortResult, 'invalid');
      }
      return;
    }
    listInput.removeAttribute('aria-invalid');
    sortData = data;
    sortedOutput.textContent = data.output;
    sortCount.textContent = `${data.count.toLocaleString('en-US')} version${data.count === 1 ? '' : 's'}${data.blankLines ? ` · ${data.blankLines.toLocaleString('en-US')} blank line${data.blankLines === 1 ? '' : 's'} skipped` : ''}`;
    sortStatus.textContent = `Sorted ${data.count.toLocaleString('en-US')} version${data.count === 1 ? '' : 's'}${data.blankLines ? `; skipped ${data.blankLines.toLocaleString('en-US')} blank line${data.blankLines === 1 ? '' : 's'}` : ''}.`;
    setState(sortResult, 'valid');
    copySorted.disabled = false;
    downloadSorted.disabled = false;
  }

  function applyExample() {
    leftInput.value = EXAMPLE.left;
    rightInput.value = EXAMPLE.right;
    listInput.value = EXAMPLE.list;
    leftInput.removeAttribute('aria-invalid');
    rightInput.removeAttribute('aria-invalid');
    listInput.removeAttribute('aria-invalid');
    compareRevision += 1;
    sortRevision += 1;
    runCompare();
    runSort();
  }

  function clearCompare() {
    compareRevision += 1;
    leftInput.value = '';
    rightInput.value = '';
    leftInput.removeAttribute('aria-invalid');
    rightInput.removeAttribute('aria-invalid');
    clearCompareResult();
  }

  function clearSort() {
    sortRevision += 1;
    listInput.value = '';
    listInput.removeAttribute('aria-invalid');
    clearSortResult();
  }

  compareForm.addEventListener('submit', (event) => { event.preventDefault(); runCompare(); });
  sortForm.addEventListener('submit', (event) => { event.preventDefault(); runSort(); });
  [leftInput, rightInput].forEach((field) => field.addEventListener('input', () => {
    compareRevision += 1;
    field.removeAttribute('aria-invalid');
    clearCompareResult('Edited version. Compare again to refresh precedence.');
  }));
  listInput.addEventListener('input', () => {
    sortRevision += 1;
    listInput.removeAttribute('aria-invalid');
    clearSortResult('Edited release list. Sort again to refresh the ledger.');
  });
  root.querySelector('#clear-comparison').addEventListener('click', clearCompare);
  root.querySelector('#clear-sort').addEventListener('click', clearSort);
  root.querySelector('#load-example').addEventListener('click', applyExample);
  root.querySelector('#load-sort-example').addEventListener('click', () => {
    sortRevision += 1;
    listInput.value = EXAMPLE.list;
    listInput.removeAttribute('aria-invalid');
    runSort();
  });
  copyComparison.addEventListener('click', async () => {
    if (!compareData) return;
    const revision = compareRevision;
    const text = `${compareData.expression}\n${compareVerdict.textContent}`;
    if (!root.defaultView?.navigator?.clipboard?.writeText) {
      compareStatus.textContent = 'Clipboard access is unavailable here. Use the visible result instead.';
      return;
    }
    try {
      await root.defaultView.navigator.clipboard.writeText(text);
      if (revision === compareRevision && compareData) compareStatus.textContent = 'Comparison copied.';
    } catch {
      if (revision === compareRevision) compareStatus.textContent = 'Clipboard access failed. Use the visible result instead.';
    }
  });
  copySorted.addEventListener('click', async () => {
    if (!sortData) return;
    const revision = sortRevision;
    const text = sortData.output;
    if (!root.defaultView?.navigator?.clipboard?.writeText) {
      sortStatus.textContent = 'Clipboard access is unavailable here. Use the download instead.';
      return;
    }
    try {
      await root.defaultView.navigator.clipboard.writeText(text);
      if (revision === sortRevision && sortData) sortStatus.textContent = 'Sorted list copied.';
    } catch {
      if (revision === sortRevision) sortStatus.textContent = 'Clipboard access failed. Use the download instead.';
    }
  });
  downloadSorted.addEventListener('click', () => {
    if (!sortData) return;
    makeDownload(root, 'semview-sorted.txt', sortData.output);
    sortStatus.textContent = 'Text download prepared: semview-sorted.txt.';
  });

  applyExample();
  return frozen({
    clearCompare,
    clearSort,
    applyExample,
    runCompare,
    runSort,
  });
}

const API = frozen({ LIMITS, EXAMPLE, parseVersion, compareVersions, sortVersions, initialize });

if (typeof module !== 'undefined' && module.exports) module.exports = API;
if (typeof window !== 'undefined') {
  try { Object.defineProperty(window, 'Semview', { value: API, enumerable: true, configurable: false, writable: false }); }
  catch { window.Semview = API; }
  if (typeof document !== 'undefined') initialize(document);
}
