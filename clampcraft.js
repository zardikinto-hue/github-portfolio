const LIMITS = Object.freeze({
  minSize: Object.freeze({ min: 0, max: 1000, unit: 'px' }),
  maxSize: Object.freeze({ min: 0, max: 1000, unit: 'px' }),
  minViewport: Object.freeze({ min: 1, max: 10000, unit: 'px' }),
  maxViewport: Object.freeze({ min: 1, max: 10000, unit: 'px' }),
});

const FIELD_LABELS = Object.freeze({
  minSize: 'Minimum size',
  maxSize: 'Maximum size',
  minViewport: 'Minimum viewport width',
  maxViewport: 'Maximum viewport width',
});

const CSS_PROPERTIES = Object.freeze(['font-size', 'padding', 'margin', 'gap']);
const MIN_VIEWPORT_SPAN = 1;
const NUMBER_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !NUMBER_PATTERN.test(value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function formatCssNumber(value) {
  if (!Number.isFinite(value)) return null;
  const places = Math.abs(value) < 0.000_000_005 ? 12 : 8;
  const rounded = Number(value.toFixed(places));
  if (Object.is(rounded, -0) || rounded === 0) return '0';
  return rounded.toFixed(places).replace(/\.?0+$/, '');
}

function calculateClamp(values) {
  const errors = [];
  const numbers = {};

  for (const [field, bounds] of Object.entries(LIMITS)) {
    const value = parseNumber(values?.[field]);
    if (value === null) {
      errors.push({ fields: [field], message: `${FIELD_LABELS[field]} must be a finite number.` });
      continue;
    }
    numbers[field] = value;
    if (value < bounds.min || value > bounds.max) {
      errors.push({ fields: [field], message: `${FIELD_LABELS[field]} must be between ${bounds.min} and ${bounds.max} ${bounds.unit}.` });
    }
  }

  const hasAllNumbers = Object.keys(LIMITS).every((field) => Number.isFinite(numbers[field]));
  const withinBounds = hasAllNumbers && Object.entries(LIMITS).every(([field, bounds]) => numbers[field] >= bounds.min && numbers[field] <= bounds.max);
  if (withinBounds && numbers.maxSize < numbers.minSize) {
    errors.push({ fields: ['minSize', 'maxSize'], message: 'Maximum size must be greater than or equal to minimum size.' });
  }
  if (withinBounds && numbers.maxViewport <= numbers.minViewport) {
    errors.push({ fields: ['minViewport', 'maxViewport'], message: 'Maximum viewport width must be greater than minimum viewport width.' });
  } else if (withinBounds && numbers.maxViewport - numbers.minViewport < MIN_VIEWPORT_SPAN) {
    errors.push({ fields: ['minViewport', 'maxViewport'], message: `Viewport widths must be at least ${MIN_VIEWPORT_SPAN} px apart.` });
  }

  if (errors.length) return { valid: false, errors, css: null };

  const slope = (numbers.maxSize - numbers.minSize) * 100 / (numbers.maxViewport - numbers.minViewport);
  const intercept = numbers.minSize - slope * numbers.minViewport / 100;
  const css = `clamp(${formatCssNumber(numbers.minSize)}px, calc(${formatCssNumber(intercept)}px + ${formatCssNumber(slope)}vw), ${formatCssNumber(numbers.maxSize)}px)`;
  return { valid: true, errors: [], ...numbers, slope, intercept, css };
}

function evaluateClamp(calculation, viewportWidth) {
  const width = parseNumber(viewportWidth);
  if (!calculation?.valid || width === null) return null;
  const fluidSize = calculation.intercept + calculation.slope * width / 100;
  return Math.min(calculation.maxSize, Math.max(calculation.minSize, fluidSize));
}

function buildCss(values, property = 'font-size') {
  const calculation = calculateClamp(values);
  if (!calculation.valid || !CSS_PROPERTIES.includes(property)) return null;
  return `.fluid-value {\n  ${property}: ${calculation.css};\n}`;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { LIMITS, CSS_PROPERTIES, MIN_VIEWPORT_SPAN, formatCssNumber, calculateClamp, evaluateClamp, buildCss };
}

if (typeof document !== 'undefined') initializeClampcraft(document);

function initializeClampcraft(doc) {
  const fields = {
    minSize: doc.querySelector('#min-size'),
    maxSize: doc.querySelector('#max-size'),
    minViewport: doc.querySelector('#min-viewport'),
    maxViewport: doc.querySelector('#max-viewport'),
  };
  const errorNodes = {
    minSize: doc.querySelector('#min-size-error'),
    maxSize: doc.querySelector('#max-size-error'),
    minViewport: doc.querySelector('#min-viewport-error'),
    maxViewport: doc.querySelector('#max-viewport-error'),
  };
  const propertySelect = doc.querySelector('#css-property');
  const previewViewport = doc.querySelector('#preview-viewport');
  const previewWidth = doc.querySelector('#preview-width');
  const previewWidthHelp = doc.querySelector('#preview-width-help');
  const previewSize = doc.querySelector('#preview-size');
  const previewName = doc.querySelector('#preview-property-name');
  const previewDemo = doc.querySelector('#preview-demo');
  const previewMeasure = doc.querySelector('#preview-measure-fill');
  const cssOutput = doc.querySelector('#css-output');
  const copyButton = doc.querySelector('#copy-css');
  const downloadButton = doc.querySelector('#download-css');
  const statusOutput = doc.querySelector('#clamp-status');
  let revision = 0;
  let currentCss = '';
  let currentCalculation = null;
  let copyPending = false;

  const readValues = () => Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.value]));
  const setStatus = (message, state = 'ready') => {
    if (statusOutput.textContent === message && statusOutput.dataset.state === state) return;
    statusOutput.textContent = message;
    statusOutput.dataset.state = state;
  };

  function setPreviewRange(calculation) {
    const minimum = Math.min(320, calculation.minViewport);
    const maximum = Math.max(1920, calculation.maxViewport);
    previewViewport.min = String(minimum);
    previewViewport.max = String(maximum);
    previewWidthHelp.textContent = `Adjust the simulated viewport width from ${formatCssNumber(minimum)} to ${formatCssNumber(maximum)} pixels.`;
    const width = Number(previewViewport.value);
    if (width < minimum || width > maximum) previewViewport.value = String(Math.min(maximum, Math.max(minimum, width)));
  }

  function updatePreview() {
    if (!currentCalculation?.valid) return;
    const width = Number(previewViewport.value);
    const size = evaluateClamp(currentCalculation, width);
    const formattedSize = formatCssNumber(size);
    const formattedWidth = formatCssNumber(width);
    previewWidth.textContent = `${formattedWidth}px`;
    previewSize.textContent = `${formatCssNumber(Number(size.toFixed(2)))}px`;
    previewDemo.dataset.property = propertySelect.value;
    previewDemo.style.setProperty('--preview-size', `${formattedSize}px`);
    previewMeasure.style.width = `${formattedSize}px`;
    previewName.textContent = propertySelect.options[propertySelect.selectedIndex].text;
  }

  function render() {
    revision += 1;
    const calculation = calculateClamp(readValues());
    currentCalculation = calculation;
    const messages = new Map();
    for (const error of calculation.errors) {
      for (const field of error.fields) if (!messages.has(field)) messages.set(field, error.message);
    }
    for (const [field, input] of Object.entries(fields)) {
      const message = messages.get(field) || '';
      input.setAttribute('aria-invalid', String(Boolean(message)));
      errorNodes[field].textContent = message;
    }

    if (!calculation.valid) {
      currentCss = '';
      cssOutput.textContent = '';
      previewSize.textContent = '—';
      previewWidth.textContent = `${formatCssNumber(Number(previewViewport.value))}px`;
      previewDemo.hidden = true;
      copyButton.disabled = true;
      downloadButton.disabled = true;
      setStatus('Correct the highlighted fields to enable CSS export.', 'error');
      return;
    }

    setPreviewRange(calculation);
    currentCss = buildCss(calculation, propertySelect.value);
    cssOutput.textContent = currentCss;
    previewDemo.hidden = false;
    copyButton.disabled = !currentCss || copyPending;
    downloadButton.disabled = !currentCss;
    updatePreview();
    setStatus('Range is valid. CSS is ready to export.', 'ready');
  }

  function copyFallback(text) {
    const active = doc.activeElement;
    const temporary = doc.createElement('textarea');
    temporary.value = text;
    temporary.setAttribute('readonly', '');
    temporary.setAttribute('aria-hidden', 'true');
    temporary.style.position = 'fixed';
    temporary.style.opacity = '0';
    temporary.style.pointerEvents = 'none';
    doc.body.append(temporary);
    temporary.select();
    let copied = false;
    try { copied = doc.execCommand('copy') === true; } catch {}
    temporary.remove();
    if (active?.focus) active.focus({ preventScroll: true });
    return copied;
  }

  async function copyCss() {
    if (!currentCalculation?.valid || !currentCss || copyPending) return;
    const operationRevision = revision;
    const text = currentCss;
    copyPending = true;
    copyButton.disabled = true;
    try {
      const clipboard = doc.defaultView?.navigator?.clipboard;
      let copied = false;
      try {
        if (!clipboard?.writeText) throw new Error('Clipboard API unavailable');
        await clipboard.writeText(text);
        copied = true;
      } catch {
        if (operationRevision === revision) copied = copyFallback(text);
      }
      if (operationRevision !== revision) {
        setStatus('The values changed while copying. Copy the current CSS again.', 'error');
        return;
      }
      setStatus(copied ? 'CSS copied to the clipboard.' : 'Copy failed. Allow clipboard access or select the CSS above.', copied ? 'ready' : 'error');
    } finally {
      copyPending = false;
      copyButton.disabled = !currentCss;
    }
  }

  function downloadCss() {
    if (!currentCalculation?.valid || !currentCss) return;
    const url = doc.defaultView.URL.createObjectURL(new Blob([currentCss], { type: 'text/css;charset=utf-8' }));
    const link = doc.createElement('a');
    link.href = url;
    link.download = 'fluid-value.css';
    doc.body.append(link);
    link.click();
    link.remove();
    doc.defaultView.setTimeout(() => doc.defaultView.URL.revokeObjectURL(url), 1000);
    setStatus('CSS download prepared.', 'ready');
  }

Object.values(fields).forEach((input) => input.addEventListener('input', render));
  propertySelect.addEventListener('change', render);
  previewViewport.addEventListener('input', updatePreview);
  copyButton.addEventListener('click', copyCss);
  downloadButton.addEventListener('click', downloadCss);
  doc.querySelector('#clamp-form').addEventListener('submit', (event) => event.preventDefault());
  render();
}
