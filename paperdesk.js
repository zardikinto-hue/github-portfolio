(function attachPaperdesk(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.Paperdesk = api;
    if (root.document) {
      const start = () => api.initialize(root.document);
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start, { once: true });
      else start();
    }
  }
})(typeof globalThis === 'object' ? globalThis : this, function createPaperdesk() {
  'use strict';

  const PRESETS = Object.freeze(Object.fromEntries([
    ['a0', 'A0', 841, 1189], ['a1', 'A1', 594, 841], ['a2', 'A2', 420, 594],
    ['a3', 'A3', 297, 420], ['a4', 'A4', 210, 297], ['a5', 'A5', 148, 210],
    ['a6', 'A6', 105, 148], ['letter', 'US Letter', 215.9, 279.4],
    ['legal', 'US Legal', 215.9, 355.6], ['tabloid', 'US Tabloid', 279.4, 431.8],
  ].map(([id, name, width, height]) => [id, Object.freeze({ name, width, height })])));
  const LIMITS = Object.freeze({ contentMin: 0.01, contentMax: 20000, marginMin: 0, marginMax: 2000, scaleMin: 10, scaleMax: 400, decimals: 2 });
  const FIELDS = Object.freeze({
    preset: 'paper-preset', orientation: 'orientation', marginTop: 'margin-top', marginRight: 'margin-right',
    marginBottom: 'margin-bottom', marginLeft: 'margin-left', contentWidth: 'content-width', contentHeight: 'content-height', scale: 'scale',
  });
  const DECIMAL = /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/;

  function validateDecimal(input, min, max) {
    const error = `Enter ${min}–${max} with up to 2 decimal places (no exponent).`;
    if (typeof input !== 'number' && typeof input !== 'string') return { valid: false, error };
    const text = String(input).trim();
    if (text.length > 32 || !DECIMAL.test(text)) return { valid: false, error };
    const value = Number(text);
    if (!Number.isFinite(value) || value < min || value > max) return { valid: false, error };
    return { valid: true, value, error: '' };
  }

  function getPaperSize(preset, orientation = 'portrait') {
    if (typeof preset !== 'string' || !Object.hasOwn(PRESETS, preset)) throw new RangeError('Choose a supported paper size.');
    if (!['portrait', 'landscape'].includes(orientation)) throw new RangeError('Choose portrait or landscape.');
    const paper = PRESETS[preset];
    return { preset, name: paper.name, orientation, width: orientation === 'portrait' ? paper.width : paper.height, height: orientation === 'portrait' ? paper.height : paper.width };
  }

  function validateInputs(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return { valid: false, errors: { form: 'Enter a complete layout.' }, values: null };
    const errors = {};
    const values = { preset: input.preset, orientation: input.orientation };
    if (typeof input.preset !== 'string' || !Object.hasOwn(PRESETS, input.preset)) errors.preset = 'Choose a supported paper size.';
    if (!['portrait', 'landscape'].includes(input.orientation)) errors.orientation = 'Choose portrait or landscape.';
    for (const name of ['marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'contentWidth', 'contentHeight', 'scale']) {
      const [min, max] = name === 'scale' ? [LIMITS.scaleMin, LIMITS.scaleMax] : name.startsWith('margin') ? [LIMITS.marginMin, LIMITS.marginMax] : [LIMITS.contentMin, LIMITS.contentMax];
      const result = validateDecimal(input[name], min, max);
      if (result.valid) values[name] = result.value;
      else errors[name] = result.error;
    }
    if (!errors.preset && !errors.orientation) {
      const paper = getPaperSize(values.preset, values.orientation);
      for (const [first, second, dimension, axis] of [['marginLeft', 'marginRight', paper.width, 'width'], ['marginTop', 'marginBottom', paper.height, 'height']]) {
        if (!errors[first] && !errors[second] && Math.round(values[first] * 100) + Math.round(values[second] * 100) >= Math.round(dimension * 100)) {
          errors[first] = errors[second] = `These margins must total less than the ${formatNumber(dimension)} mm paper ${axis}.`;
        }
      }
    }
    return { valid: Object.keys(errors).length === 0, errors, values };
  }

  function formatNumber(value) {
    if (!Number.isFinite(value)) throw new TypeError('A finite number is required.');
    return value.toFixed(7).replace(/\.?0+$/, '') || '0';
  }

  function areaText(units) {
    const text = units.toString().padStart(13, '0');
    return `${text.slice(0, -12)}.${text.slice(-12)}`.replace(/\.?0+$/, '');
  }

  function calculateLayout(input) {
    const validation = validateInputs(input);
    if (!validation.valid) throw new RangeError(Object.values(validation.errors).join(' '));
    const values = validation.values;
    const paper = getPaperSize(values.preset, values.orientation);
    const micro = (value) => Math.round(value * 1000000);
    const uw = micro(paper.width) - micro(values.marginLeft) - micro(values.marginRight);
    const uh = micro(paper.height) - micro(values.marginTop) - micro(values.marginBottom);
    const cw = Math.round(values.contentWidth * 100);
    const ch = Math.round(values.contentHeight * 100);
    const scaleCents = Math.round(values.scale * 100);
    const sw = cw * scaleCents;
    const sh = ch * scaleCents;
    const fw = uw - sw;
    const fh = uh - sh;
    const fitCents = Math.min(Math.floor(uw / cw), Math.floor(uh / ch), LIMITS.scaleMax * 100);
    const usableArea = BigInt(uw) * BigInt(uh);
    const unusedArea = usableArea - BigInt(Math.min(uw, sw)) * BigInt(Math.min(uh, sh));
    return {
      values, paper,
      usableMm: { width: uw / 1000000, height: uh / 1000000 },
      scaledMm: { width: sw / 1000000, height: sh / 1000000 },
      freeMm: { width: fw / 1000000, height: fh / 1000000 },
      extraMarginMm: { horizontal: fw / 2000000, vertical: fh / 2000000 },
      remainingMarginsMm: { top: (micro(values.marginTop) + fh / 2) / 1000000, right: (micro(values.marginRight) + fw / 2) / 1000000, bottom: (micro(values.marginBottom) + fh / 2) / 1000000, left: (micro(values.marginLeft) + fw / 2) / 1000000 },
      overflowMm: { width: Math.max(0, -fw) / 1000000, height: Math.max(0, -fh) / 1000000 },
      usableAreaMm2: Number(usableArea) / 1000000000000,
      unusedAreaMm2: Number(unusedArea) / 1000000000000,
      usableAreaText: areaText(usableArea), unusedAreaText: areaText(unusedArea),
      scaleFactor: values.scale / 100,
      fitScale: Math.min(uw / (cw * 100), uh / (ch * 100)),
      applicableFitScale: fitCents >= LIMITS.scaleMin * 100 ? fitCents / 100 : null,
      fits: fw >= 0 && fh >= 0,
    };
  }

  function calculateFitScale(input) { return calculateLayout(input).fitScale; }

  function generateCss(input) {
    const result = calculateLayout(input);
    const { paper, values, usableMm, extraMarginMm, scaleFactor } = result;
    const mm = (value) => `${formatNumber(value)}mm`;
    return `/* Wrap each page in .paperdesk-sheet; put original-size content in .paperdesk-content. */\n@page {\n  size: ${mm(paper.width)} ${mm(paper.height)};\n  margin: ${mm(values.marginTop)} ${mm(values.marginRight)} ${mm(values.marginBottom)} ${mm(values.marginLeft)};\n}\n\n@media print {\n  html, body {\n    margin: 0;\n    padding: 0;\n  }\n  .paperdesk-sheet {\n    position: relative;\n    box-sizing: border-box;\n    width: ${mm(usableMm.width)};\n    height: ${mm(usableMm.height)};\n    margin: 0;\n    padding: 0;\n    border: 0;\n    break-inside: avoid;\n    break-after: page;\n  }\n  .paperdesk-sheet:last-child { break-after: auto; }\n  .paperdesk-content {\n    position: absolute;\n    left: ${mm(extraMarginMm.horizontal)};\n    top: ${mm(extraMarginMm.vertical)};\n    box-sizing: border-box;\n    width: ${mm(values.contentWidth)};\n    height: ${mm(values.contentHeight)};\n    margin: 0;\n    transform: scale(${formatNumber(scaleFactor)});\n    transform-origin: top left;\n  }\n}\n`;
  }

  function initialize(doc) {
    const form = doc.getElementById('paperdesk-form');
    if (!form || form.dataset.initialized) return;
    form.dataset.initialized = 'true';
    const win = doc.defaultView;
    const byId = (id) => doc.getElementById(id);
    const fields = Object.fromEntries(Object.entries(FIELDS).map(([name, id]) => [name, byId(id)]));
    const status = byId('paperdesk-status');
    const css = byId('css-output');
    const copy = byId('copy-css');
    const download = byId('download-css');
    const fit = byId('apply-fit');
    const preview = byId('page-preview');
    let revision = 0;
    let current = null;
    const setStatus = (message, state) => { status.textContent = message; status.dataset.state = state; };
    const dimensions = (size) => `${formatNumber(size.width)} × ${formatNumber(size.height)} mm`;
    const outputIds = ['paper-dimensions', 'usable-dimensions', 'scaled-dimensions', 'usable-area', 'unused-area', 'free-space', 'fit-scale', 'remaining-top', 'remaining-right', 'remaining-bottom', 'remaining-left'];

    function update() {
      revision += 1;
      current = null;
      const input = Object.fromEntries(Object.entries(fields).map(([name, node]) => [name, node.value]));
      const validation = validateInputs(input);
      for (const [name, node] of Object.entries(fields)) {
        node.setAttribute('aria-invalid', String(Boolean(validation.errors[name])));
        byId(`${FIELDS[name]}-error`).textContent = validation.errors[name] || '';
      }
      copy.disabled = download.disabled = css.disabled = !validation.valid;
      if (!validation.valid) {
        css.value = '';
        fit.disabled = true;
        preview.setAttribute('hidden', '');
        byId('preview-placeholder').hidden = false;
        byId('preview-title').textContent = 'Layout unavailable';
        byId('preview-description').textContent = 'Correct the highlighted fields to calculate a new layout.';
        for (const id of outputIds) byId(id).textContent = 'n/a';
        byId('fit-note').textContent = 'Correct the highlighted fields to calculate a fit scale.';
        setStatus('Correct the highlighted fields. Layout and CSS are unavailable until all values are valid.', 'error');
        return;
      }
      current = calculateLayout(input);
      const { paper, usableMm, scaledMm, remainingMarginsMm, freeMm, overflowMm, values } = current;
      byId('paper-dimensions').textContent = dimensions(paper);
      byId('usable-dimensions').textContent = dimensions(usableMm);
      byId('scaled-dimensions').textContent = dimensions(scaledMm);
      byId('usable-area').textContent = `${current.usableAreaText} mm²`;
      byId('unused-area').textContent = `${current.unusedAreaText} mm²`;
      byId('free-space').textContent = dimensions(freeMm);
      byId('fit-scale').textContent = `${formatNumber(current.fitScale)}%`;
      for (const side of ['top', 'right', 'bottom', 'left']) byId(`remaining-${side}`).textContent = `${formatNumber(remainingMarginsMm[side])} mm`;
      fit.disabled = current.applicableFitScale === null;
      byId('fit-note').textContent = current.applicableFitScale === null ? 'The maximum fit is below 10%. Reduce the content dimensions or margins to fit within the allowed range.' : `Apply ${formatNumber(current.applicableFitScale)}%${current.fitScale > LIMITS.scaleMax ? ' (limited to 400%)' : ' (rounded down to 2 decimals)'}. Your scale stays unchanged until you click.`;
      const overflow = [];
      if (overflowMm.width) overflow.push(`${formatNumber(overflowMm.width)} mm horizontally`);
      if (overflowMm.height) overflow.push(`${formatNumber(overflowMm.height)} mm vertically`);
      setStatus(current.fits ? 'Fits inside the usable area.' : `Content exceeds the usable area by ${overflow.join(' and ')}.`, current.fits ? 'ready' : 'warning');
      css.value = generateCss(input);
      const rect = (id, x, y, width, height) => {
        const node = byId(id);
        for (const [key, value] of Object.entries({ x, y, width, height })) node.setAttribute(key, formatNumber(value));
      };
      rect('paper-rect', 0, 0, paper.width, paper.height);
      rect('usable-rect', values.marginLeft, values.marginTop, usableMm.width, usableMm.height);
      rect('content-rect', remainingMarginsMm.left, remainingMarginsMm.top, scaledMm.width, scaledMm.height);
      const x = Math.min(0, remainingMarginsMm.left);
      const y = Math.min(0, remainingMarginsMm.top);
      const right = Math.max(paper.width, remainingMarginsMm.left + scaledMm.width);
      const bottom = Math.max(paper.height, remainingMarginsMm.top + scaledMm.height);
      const padding = Math.max(right - x, bottom - y) * .06;
      preview.setAttribute('viewBox', [x - padding, y - padding, right - x + padding * 2, bottom - y + padding * 2].map(formatNumber).join(' '));
      preview.dataset.overflow = String(!current.fits);
      byId('preview-title').textContent = `${paper.name}, ${paper.orientation} layout`;
      byId('preview-description').textContent = `Paper: ${dimensions(paper)}. Usable area: ${dimensions(usableMm)}. Content at ${formatNumber(values.scale)}%: ${dimensions(scaledMm)}, centered inside the page margins. Paper edge to content: top ${formatNumber(remainingMarginsMm.top)}, right ${formatNumber(remainingMarginsMm.right)}, bottom ${formatNumber(remainingMarginsMm.bottom)}, left ${formatNumber(remainingMarginsMm.left)} mm. ${status.textContent}`;
      preview.removeAttribute('hidden');
      byId('preview-placeholder').hidden = true;
    }

    form.addEventListener('submit', (event) => event.preventDefault());
    form.addEventListener('input', update);
    form.addEventListener('change', update);
    form.addEventListener('reset', () => win.queueMicrotask(update));
    fit.addEventListener('click', () => {
      if (!current || current.applicableFitScale === null) return;
      fields.scale.value = formatNumber(current.applicableFitScale);
      update();
    });
    copy.addEventListener('click', async () => {
      if (!current || !css.value) return;
      const operationRevision = revision;
      const text = css.value;
      copy.disabled = true;
      try {
        if (!win.navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await win.navigator.clipboard.writeText(text);
        if (operationRevision !== revision) return;
        setStatus('CSS copied to the clipboard.', 'ready');
      } catch {
        if (operationRevision !== revision) return;
        css.focus();
        css.select();
        setStatus('Clipboard unavailable. CSS is selected; press Ctrl+C or ⌘C to copy.', 'warning');
      } finally {
        if (operationRevision === revision) copy.disabled = false;
      }
    });
    download.addEventListener('click', () => {
      if (!current || !css.value) return;
      let url;
      try {
        url = win.URL.createObjectURL(new win.Blob([css.value], { type: 'text/css;charset=utf-8' }));
        const link = doc.createElement('a');
        link.href = url;
        link.download = 'paperdesk.css';
        doc.body.append(link);
        try { link.click(); } finally { link.remove(); }
        setStatus('CSS download started.', 'ready');
      } catch {
        setStatus('Download unavailable. Select the CSS and save it as paperdesk.css.', 'warning');
      } finally {
        if (url) win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
      }
    });
    update();
  }

  return Object.freeze({ PRESETS, LIMITS, validateDecimal, getPaperSize, validateInputs, calculateLayout, calculateFitScale, generateCss, formatNumber, initialize });
});
