(function attachFramefit(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.Framefit = api;
    if (root.document) {
      const start = () => api.initialize(root.document);
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start, { once: true });
      else start();
    }
  }
})(typeof globalThis === 'object' ? globalThis : this, function createFramefit() {
  'use strict';

  const MIN_DIMENSION = 0.01;
  const MAX_DIMENSION = 1000000;
  const MODES = Object.freeze(['contain', 'cover', 'fill', 'none', 'scale-down']);
  const DIMENSION_FIELDS = Object.freeze(['sourceWidth', 'sourceHeight', 'boxWidth', 'boxHeight']);
  const POSITION_FIELDS = Object.freeze(['positionX', 'positionY']);
  const LABELS = Object.freeze({
    sourceWidth: 'Source width', sourceHeight: 'Source height',
    boxWidth: 'Target box width', boxHeight: 'Target box height',
    positionX: 'Horizontal position', positionY: 'Vertical position',
  });

  function numericValue(value) {
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return Number(value);
    return NaN;
  }

  function validateDimension(value) {
    const number = numericValue(value);
    if (!Number.isFinite(number)) return { valid: false, value: null, error: 'Enter a finite number.' };
    if (number <= 0) return { valid: false, value: number, error: 'Must be greater than zero.' };
    if (number < MIN_DIMENSION || number > MAX_DIMENSION) {
      return { valid: false, value: number, error: `Use a value from ${MIN_DIMENSION} to ${MAX_DIMENSION.toLocaleString('en-US')}.` };
    }
    return { valid: true, value: number, error: '' };
  }

  function validatePosition(value) {
    const number = numericValue(value);
    if (!Number.isFinite(number)) return { valid: false, value: null, error: 'Enter a finite percentage.' };
    if (number < 0 || number > 100) return { valid: false, value: number, error: 'Use a value from 0 to 100%.' };
    return { valid: true, value: number, error: '' };
  }

  function validateInputs(input) {
    const errors = {};
    const values = {};
    for (const field of DIMENSION_FIELDS) {
      const result = validateDimension(input?.[field]);
      values[field] = result.value;
      if (!result.valid) errors[field] = `${LABELS[field]}: ${result.error}`;
    }
    for (const field of POSITION_FIELDS) {
      const result = validatePosition(input?.[field]);
      values[field] = result.value;
      if (!result.valid) errors[field] = `${LABELS[field]}: ${result.error}`;
    }
    if (!MODES.includes(input?.mode)) errors.mode = 'Choose a supported object-fit mode.';
    return Object.keys(errors).length
      ? { valid: false, errors, values }
      : { valid: true, errors: {}, values: { ...values, mode: input.mode } };
  }

  function gcd(a, b) {
    while (b !== 0n) [a, b] = [b, a % b];
    return a < 0n ? -a : a;
  }

  function decimalFraction(value) {
    const source = Number(value).toString().toLowerCase();
    const [coefficient, exponentText] = source.split('e');
    const exponent = Number(exponentText || 0);
    const [whole, fraction = ''] = coefficient.split('.');
    let numerator = BigInt(`${whole}${fraction}`);
    let denominator = 1n;
    const scale = fraction.length - exponent;
    if (scale > 0) denominator = 10n ** BigInt(scale);
    else if (scale < 0) numerator *= 10n ** BigInt(-scale);
    const divisor = gcd(numerator, denominator);
    return { numerator: numerator / divisor, denominator: denominator / divisor };
  }

  function getAspectRatio(width, height) {
    const checkedWidth = validateDimension(width);
    const checkedHeight = validateDimension(height);
    if (!checkedWidth.valid || !checkedHeight.valid) throw new RangeError('Aspect ratio dimensions must be finite and within the supported bounds.');
    return checkedWidth.value / checkedHeight.value;
  }

  function formatCssNumber(value) {
    if (!Number.isFinite(value)) throw new RangeError('CSS values must be finite.');
    return Object.is(value, -0) ? '0' : String(value);
  }

  function formatAspectRatio(width, height) {
    const ratio = getAspectRatio(width, height);
    const w = decimalFraction(numericValue(width));
    const h = decimalFraction(numericValue(height));
    let numerator = w.numerator * h.denominator;
    let denominator = w.denominator * h.numerator;
    const divisor = gcd(numerator, denominator);
    numerator /= divisor;
    denominator /= divisor;
    const safe = BigInt(Number.MAX_SAFE_INTEGER);
    if (numerator <= safe && denominator <= safe) return `${numerator} / ${denominator}`;
    return `${formatCssNumber(ratio)} / 1`;
  }

  function calculateLayout(input) {
    const validation = validateInputs(input);
    if (!validation.valid) return { valid: false, errors: validation.errors };
    const { sourceWidth, sourceHeight, boxWidth, boxHeight, positionX, positionY, mode } = validation.values;
    const containScale = Math.min(boxWidth / sourceWidth, boxHeight / sourceHeight);
    let scale;
    if (mode === 'fill') scale = null;
    else if (mode === 'none') scale = 1;
    else if (mode === 'cover') scale = Math.max(boxWidth / sourceWidth, boxHeight / sourceHeight);
    else if (mode === 'scale-down') scale = Math.min(1, containScale);
    else scale = containScale;

    const renderedWidth = mode === 'fill' ? boxWidth : sourceWidth * scale;
    const renderedHeight = mode === 'fill' ? boxHeight : sourceHeight * scale;
    const overflowX = Math.max(0, renderedWidth - boxWidth);
    const overflowY = Math.max(0, renderedHeight - boxHeight);
    const visibleWidthFraction = Math.min(1, boxWidth / renderedWidth);
    const visibleHeightFraction = Math.min(1, boxHeight / renderedHeight);
    const visibleSourceArea = visibleWidthFraction * visibleHeightFraction;

    return {
      valid: true,
      mode,
      sourceWidth,
      sourceHeight,
      boxWidth,
      boxHeight,
      positionX,
      positionY,
      aspectRatio: getAspectRatio(boxWidth, boxHeight),
      renderedWidth,
      renderedHeight,
      overflowX,
      overflowY,
      visibleWidthFraction,
      visibleHeightFraction,
      visibleSourceArea,
      visibleSourceAreaPercent: visibleSourceArea * 100,
      offsetX: Object.is((boxWidth - renderedWidth) * positionX / 100, -0) ? 0 : (boxWidth - renderedWidth) * positionX / 100,
      offsetY: Object.is((boxHeight - renderedHeight) * positionY / 100, -0) ? 0 : (boxHeight - renderedHeight) * positionY / 100,
    };
  }

  function generateCss(input) {
    const validation = validateInputs(input);
    if (!validation.valid) throw new RangeError(Object.values(validation.errors).join(' '));
    const { boxWidth, boxHeight, mode, positionX, positionY } = validation.values;
    return [
      '.framefit-image {',
      `  aspect-ratio: ${formatAspectRatio(boxWidth, boxHeight)};`,
      `  object-fit: ${mode};`,
      `  object-position: ${formatCssNumber(positionX)}% ${formatCssNumber(positionY)}%;`,
      '}',
    ].join('\n');
  }

  function formatMeasurement(value) {
    if (!Number.isFinite(value)) return '—';
    const rounded = Number(value.toFixed(2));
    return String(Object.is(rounded, -0) ? 0 : rounded);
  }

  function initialize(doc) {
    if (!doc || doc.documentElement.dataset.framefitReady === 'true') return;
    const form = doc.querySelector('#framefit-form');
    if (!form) return;
    doc.documentElement.dataset.framefitReady = 'true';

    const fields = Object.fromEntries([...DIMENSION_FIELDS, ...POSITION_FIELDS].map((field) => [field, doc.querySelector(`[name="${field}"]`)]));
    const modeInput = doc.querySelector('[name="mode"]');
    const status = doc.querySelector('#framefit-status');
    const cssOutput = doc.querySelector('#css-output');
    const copyButton = doc.querySelector('#copy-css');
    const downloadButton = doc.querySelector('#download-css');
    const previewStage = doc.querySelector('.preview-stage');
    const previewFrame = doc.querySelector('#preview-frame');
    const specimen = doc.querySelector('#specimen-art');
    const placeholder = doc.querySelector('#preview-placeholder');
    const focalPosition = doc.querySelector('#focal-position');
    const renderedSize = doc.querySelector('#rendered-size');
    const cropOverflow = doc.querySelector('#crop-overflow');
    const visibleArea = doc.querySelector('#visible-area');
    let currentCss = '';
    let currentLayout = null;
    let revision = 0;
    let copyPending = false;

    const readValues = () => Object.fromEntries([
      ...Object.entries(fields).map(([key, input]) => [key, input.value === '' ? '' : input.valueAsNumber]),
      ['mode', modeInput.value],
    ]);

    function setStatus(message, state = 'ready') {
      status.textContent = message;
      status.dataset.state = state;
    }

    function updatePreview(layout) {
      if (!layout?.valid) {
        previewFrame.hidden = true;
        placeholder.hidden = false;
        return;
      }
      previewFrame.hidden = false;
      placeholder.hidden = true;
      const stage = previewStage.getBoundingClientRect();
      const scale = Math.min(
        520 / Math.max(layout.boxWidth, layout.renderedWidth),
        280 / Math.max(layout.boxHeight, layout.renderedHeight),
        stage.width / Math.max(layout.boxWidth, layout.renderedWidth),
        stage.height / Math.max(layout.boxHeight, layout.renderedHeight),
      );
      const frameWidth = layout.boxWidth * scale;
      const frameHeight = layout.boxHeight * scale;
      const artWidth = layout.renderedWidth * scale;
      const artHeight = layout.renderedHeight * scale;
      previewFrame.style.width = `${frameWidth}px`;
      previewFrame.style.height = `${frameHeight}px`;
      specimen.style.width = `${artWidth}px`;
      specimen.style.height = `${artHeight}px`;
      specimen.style.left = `${(frameWidth - artWidth) * layout.positionX / 100}px`;
      specimen.style.top = `${(frameHeight - artHeight) * layout.positionY / 100}px`;
      previewFrame.dataset.mode = layout.mode;
      previewFrame.dataset.positionX = formatCssNumber(layout.positionX);
      previewFrame.dataset.positionY = formatCssNumber(layout.positionY);
    }

    function render() {
      revision += 1;
      const input = readValues();
      const validation = validateInputs(input);
      for (const [field, element] of Object.entries(fields)) {
        const result = field.startsWith('position') ? validatePosition(input[field]) : validateDimension(input[field]);
        const error = doc.querySelector(`#${field.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}-error`);
        element.setAttribute('aria-invalid', String(!result.valid));
        error.textContent = result.error;
      }
      currentLayout = validation.valid ? calculateLayout(input) : null;
      if (!currentLayout?.valid) {
        currentCss = '';
        cssOutput.textContent = '';
        renderedSize.textContent = '—';
        cropOverflow.textContent = '—';
        visibleArea.textContent = '—';
        focalPosition.textContent = '—';
        copyButton.disabled = true;
        downloadButton.disabled = true;
        updatePreview(null);
        setStatus('Correct the highlighted fields to calculate layout or export CSS.', 'error');
        return;
      }
      const layout = currentLayout;
      currentCss = generateCss(input);
      cssOutput.textContent = currentCss;
      renderedSize.textContent = `${formatMeasurement(layout.renderedWidth)} × ${formatMeasurement(layout.renderedHeight)} px`;
      cropOverflow.textContent = `${formatMeasurement(layout.overflowX)} px horizontal · ${formatMeasurement(layout.overflowY)} px vertical`;
      visibleArea.textContent = `${formatMeasurement(layout.visibleSourceAreaPercent)}%`;
      focalPosition.textContent = `${formatCssNumber(layout.positionX)}% × ${formatCssNumber(layout.positionY)}%`;
      copyButton.disabled = copyPending;
      downloadButton.disabled = false;
      updatePreview(layout);
      setStatus(`Layout updated: ${formatMeasurement(layout.renderedWidth)} by ${formatMeasurement(layout.renderedHeight)} px; ${formatMeasurement(layout.visibleSourceAreaPercent)}% of source area visible.`, 'ready');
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
      if (!currentLayout?.valid || !currentCss || copyPending) return;
      const operationRevision = revision;
      const text = currentCss;
      copyPending = true;
      copyButton.disabled = true;
      let copied = false;
      try {
        const clipboard = doc.defaultView?.navigator?.clipboard;
        if (!clipboard?.writeText) throw new Error('Clipboard API unavailable');
        await clipboard.writeText(text);
        copied = true;
      } catch {
        if (operationRevision === revision) copied = copyFallback(text);
      }
      copyPending = false;
      if (operationRevision !== revision) {
        copyButton.disabled = !currentCss;
        setStatus('The values changed while copying. Copy the current CSS again.', 'error');
        return;
      }
      copyButton.disabled = !currentCss;
      setStatus(copied ? 'CSS copied to the clipboard.' : 'Copy failed. Select the CSS above and copy it manually.', copied ? 'ready' : 'error');
    }

    function downloadCss() {
      if (!currentLayout?.valid || !currentCss) return;
      const view = doc.defaultView;
      const url = view.URL.createObjectURL(new view.Blob([currentCss], { type: 'text/css;charset=utf-8' }));
      const link = doc.createElement('a');
      link.href = url;
      link.download = 'framefit.css';
      doc.body.append(link);
      link.click();
      link.remove();
      view.setTimeout(() => view.URL.revokeObjectURL(url), 1000);
      setStatus('CSS download started.', 'ready');
    }

    for (const input of Object.values(fields)) input.addEventListener('input', render);
    modeInput.addEventListener('change', render);
    copyButton.addEventListener('click', copyCss);
    downloadButton.addEventListener('click', downloadCss);
    form.addEventListener('submit', (event) => event.preventDefault());
    doc.defaultView?.addEventListener('resize', () => updatePreview(currentLayout));
    render();
  }

  return Object.freeze({
    MIN_DIMENSION,
    MAX_DIMENSION,
    MODES,
    validateDimension,
    validatePosition,
    validateInputs,
    getAspectRatio,
    formatAspectRatio,
    formatCssNumber,
    calculateLayout,
    generateCss,
    initialize,
  });
});
