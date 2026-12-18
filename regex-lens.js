const REGEX_MAX_INPUT = 100000;
const REGEX_MAX_PATTERN = 2048;
const REGEX_MAX_MATCHES = 1000;
const REGEX_FLAG_CANDIDATES = 'dgimsuvy';

function supportedRegexFlags() {
  return REGEX_FLAG_CANDIDATES.split('').filter((flag) => {
    try {
      new RegExp('', flag);
      return true;
    } catch {
      return false;
    }
  }).join('');
}

function validateRegexFields(pattern, flags, input) {
  if (typeof pattern !== 'string' || pattern.length > REGEX_MAX_PATTERN) return 'Pattern must be 2,048 characters or fewer.';
  if (typeof flags !== 'string' || flags.length > REGEX_FLAG_CANDIDATES.length || !new RegExp(`^[${REGEX_FLAG_CANDIDATES}]*$`).test(flags) || new Set(flags).size !== flags.length) return `Use unique standard flags: ${supportedRegexFlags().split('').join(' ')}.`;
  const supported = supportedRegexFlags();
  if ([...flags].some((flag) => !supported.includes(flag))) return `This browser does not support one of those flags. Supported here: ${supported.split('').join(' ')}.`;
  try {
    new RegExp('', flags);
  } catch {
    return 'That flag combination is not supported by this browser.';
  }
  if (typeof input !== 'string' || input.length > REGEX_MAX_INPUT) return 'Sample must be 100,000 characters or fewer.';
  return '';
}

function valueText(value) {
  return value === null ? '∅' : value;
}

function createTextElement(doc, tag, className, value) {
  const element = doc.createElement(tag);
  if (className) element.className = className;
  element.textContent = valueText(value);
  return element;
}

function makeExportText(result) {
  const lines = [`Regex Lens result`, `Pattern: ${result.pattern}`, `Flags: ${result.flags || '(none)'}`, `Matches: ${result.matches.length}${result.capped ? ' (capped at 1,000)' : ''}`, ''];
  result.matches.forEach((item, index) => {
    lines.push(`Match ${index + 1} at index ${item.index}: ${item.match}`);
    if (item.captures.length) lines.push(`Captures: ${item.captures.map((capture, captureIndex) => `$${captureIndex + 1}=${valueText(capture)}`).join(' · ')}`);
    const names = Object.keys(item.named);
    if (names.length) lines.push(`Named: ${names.map((name) => `${name}=${valueText(item.named[name])}`).join(' · ')}`);
    lines.push('');
  });
  return lines.join('\n');
}

function makeExportJson(result) {
  return JSON.stringify({ pattern: result.pattern, flags: result.flags, matches: result.matches, capped: result.capped }, null, 2);
}

if (typeof module !== 'undefined' && module.exports) module.exports = { supportedRegexFlags, validateRegexFields, makeExportText, makeExportJson };

if (typeof document !== 'undefined') initializeRegexLens(document);

function initializeRegexLens(doc) {
  const pattern = doc.querySelector('#regex-pattern');
  const form = doc.querySelector('#regex-form');
  const flags = doc.querySelector('#regex-flags');
  const sample = doc.querySelector('#regex-sample');
  const runButton = doc.querySelector('#run-regex');
  const clearButton = doc.querySelector('#clear-regex');
  const status = doc.querySelector('#regex-status');
  const resultOutput = doc.querySelector('#regex-result');
  const resultSummary = doc.querySelector('#result-summary');
  const resultList = doc.querySelector('#match-list');
  const copyTextButton = doc.querySelector('#copy-result-text');
  const copyJsonButton = doc.querySelector('#copy-result-json');
  const downloadTextButton = doc.querySelector('#download-result-text');
  const downloadJsonButton = doc.querySelector('#download-result-json');
  const supported = doc.querySelector('#supported-flags');
  const fileMode = typeof location !== 'undefined' && location.protocol === 'file:';
  let worker = null;
  let timer = null;
  let runId = 0;
  let result = null;
  let hasRun = false;

  supported.textContent = supportedRegexFlags().split('').join(' ');

  function setExports(enabled) {
    [copyTextButton, copyJsonButton, downloadTextButton, downloadJsonButton].forEach((button) => { button.disabled = !enabled; });
  }

  function clearResult(message) {
    result = null;
    resultOutput.hidden = true;
    doc.querySelector('#result-empty').hidden = false;
    resultSummary.textContent = '';
    resultList.replaceChildren();
    setExports(false);
    if (message) status.textContent = message;
  }

  function cancelRun() {
    runId += 1;
    if (timer) clearTimeout(timer);
    timer = null;
    if (worker) worker.terminate();
    worker = null;
    runButton.disabled = false;
  }

  function addMapping(doc, parent, title, values) {
    const names = Object.keys(values);
    if (!names.length) return;
    const heading = createTextElement(doc, 'h4', 'capture-heading', title);
    parent.append(heading);
    const list = doc.createElement('dl');
    list.className = 'capture-list';
    names.forEach((name) => {
      const term = createTextElement(doc, 'dt', '', name);
      const definition = createTextElement(doc, 'dd', '', values[name]);
      list.append(term, definition);
    });
    parent.append(list);
  }

  function renderResult(payload) {
    result = { pattern: pattern.value, flags: flags.value, matches: payload.matches, capped: payload.capped };
    resultOutput.hidden = false;
    doc.querySelector('#result-empty').hidden = true;
    resultSummary.textContent = `${payload.matches.length.toLocaleString()} match${payload.matches.length === 1 ? '' : 'es'}${payload.capped ? ' shown; the 1,000 match cap was reached' : ''}.`;
    resultList.replaceChildren();
    payload.matches.forEach((item, index) => {
      const card = doc.createElement('article');
      card.className = 'match-card';
      const heading = createTextElement(doc, 'h3', 'match-heading', `Match ${index + 1}`);
      heading.append(createTextElement(doc, 'span', 'match-index', `index ${item.index}`));
      card.append(heading);
      card.append(createTextElement(doc, 'pre', 'match-value', item.match));
      const details = doc.createElement('div');
      details.className = 'capture-details';
      addMapping(doc, details, 'Numbered captures', Object.fromEntries(item.captures.map((value, captureIndex) => [`$${captureIndex + 1}`, value])));
      addMapping(doc, details, 'Named captures', item.named);
      if (!details.children.length) details.append(createTextElement(doc, 'p', 'no-captures', 'No captures in this match.'));
      card.append(details);
      resultList.append(card);
    });
    setExports(true);
    status.textContent = payload.capped ? 'Run complete. Results are capped at 1,000 matches.' : 'Run complete.';
  }

  function run() {
    cancelRun();
    clearResult();
    hasRun = true;
    const error = validateRegexFields(pattern.value, flags.value, sample.value);
    if (error) {
      const patternInvalid = pattern.value.length > REGEX_MAX_PATTERN;
      const flagsInvalid = !patternInvalid && validateRegexFields('', flags.value, '').length > 0;
      const sampleInvalid = !patternInvalid && !flagsInvalid && sample.value.length > REGEX_MAX_INPUT;
      pattern.setAttribute('aria-invalid', String(patternInvalid));
      flags.setAttribute('aria-invalid', String(flagsInvalid));
      sample.setAttribute('aria-invalid', String(sampleInvalid));
      status.textContent = error;
      return;
    }
    pattern.removeAttribute('aria-invalid');
    flags.removeAttribute('aria-invalid');
    sample.removeAttribute('aria-invalid');
    if (fileMode) {
      status.textContent = 'Web Workers are unavailable from file://. Serve this folder over HTTP, then open the page again.';
      return;
    }
    try {
      worker = new Worker('regex-lens-worker.js');
    } catch {
      status.textContent = 'The worker could not start. Serve this page over HTTP instead of opening it directly as a file.';
      return;
    }
    const currentId = ++runId;
    runButton.disabled = true;
    status.textContent = 'Running in a fresh worker…';
    timer = setTimeout(() => {
      if (currentId !== runId) return;
      cancelRun();
      status.textContent = 'Timed out after 450 ms. This pattern may be too expensive for the sample.';
    }, 450);
    worker.onmessage = (event) => {
      if (currentId !== runId) return;
      clearTimeout(timer);
      timer = null;
      worker.terminate();
      worker = null;
      runButton.disabled = false;
      if (!event.data.ok) {
        const message = event.data.error || 'The pattern could not run.';
        if (!message.startsWith('Result exceeded')) pattern.setAttribute('aria-invalid', 'true');
        status.textContent = message;
        return;
      }
      pattern.removeAttribute('aria-invalid');
      renderResult(event.data);
    };
    worker.onerror = () => {
      if (currentId !== runId) return;
      clearTimeout(timer);
      timer = null;
      worker.terminate();
      worker = null;
      runButton.disabled = false;
      status.textContent = 'The worker stopped before it could return a result.';
    };
    worker.postMessage({ id: currentId, pattern: pattern.value, flags: flags.value, input: sample.value });
  }

  function changed() {
    const wasRunning = Boolean(worker);
    if (wasRunning) cancelRun();
    const hadFieldError = [pattern, flags, sample].some((field) => field.hasAttribute('aria-invalid'));
    const hadActivity = Boolean(result || wasRunning || hasRun || hadFieldError);
    hasRun = false;
    [pattern, flags, sample].forEach((field) => field.removeAttribute('aria-invalid'));
    if (hadActivity) clearResult('Inputs changed. Run again to refresh the result.');
  }

  async function copyResult(kind) {
    if (!result || !navigator.clipboard?.writeText) {
      status.textContent = 'Clipboard access is unavailable here. Use a download instead.';
      return;
    }
    try {
      await navigator.clipboard.writeText(kind === 'json' ? makeExportJson(result) : makeExportText(result));
      status.textContent = `${kind === 'json' ? 'JSON' : 'Text'} result copied.`;
    } catch {
      status.textContent = 'Clipboard access is unavailable here. Use a download instead.';
    }
  }

  function downloadResult(kind) {
    if (!result) return;
    const isJson = kind === 'json';
    const content = isJson ? makeExportJson(result) : makeExportText(result);
    const objectUrl = URL.createObjectURL(new Blob([content], { type: `${isJson ? 'application/json' : 'text/plain'};charset=utf-8` }));
    const link = doc.createElement('a');
    link.href = objectUrl;
    link.download = `regex-lens-result.${isJson ? 'json' : 'txt'}`;
    doc.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    status.textContent = `${isJson ? 'JSON' : 'Text'} download prepared.`;
  }

  [pattern, flags, sample].forEach((field) => field.addEventListener('input', changed));
  form.addEventListener('submit', (event) => { event.preventDefault(); run(); });
  clearButton.addEventListener('click', () => { cancelRun(); hasRun = false; pattern.value = ''; flags.value = 'g'; sample.value = ''; [pattern, flags, sample].forEach((field) => field.removeAttribute('aria-invalid')); clearResult('Cleared. Add a pattern and sample to begin.'); pattern.focus(); });
  copyTextButton.addEventListener('click', () => copyResult('text'));
  copyJsonButton.addEventListener('click', () => copyResult('json'));
  downloadTextButton.addEventListener('click', () => downloadResult('text'));
  downloadJsonButton.addEventListener('click', () => downloadResult('json'));
  doc.querySelector('#load-example').addEventListener('click', () => { pattern.value = '(?<word>foo)(bar)?'; flags.value = 'giu'; sample.value = 'A foo, then Foo and food.'; changed(); run(); });
  setExports(false);
}
