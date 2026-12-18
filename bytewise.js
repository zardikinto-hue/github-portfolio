const BYTEWISE_SIZE_UNITS = Object.freeze({ B: 1, KB: 1e3, MB: 1e6, GB: 1e9, KiB: 1024, MiB: 1048576, GiB: 1073741824 });
const BYTEWISE_RATE_UNITS = Object.freeze({
  bits: Object.freeze({ 'bit/s': 1 / 8, kbps: 1000 / 8, Mbps: 1e6 / 8, Gbps: 1e9 / 8 }),
  bytes: Object.freeze({ 'B/s': 1, 'kB/s': 1000, 'MB/s': 1e6, 'GB/s': 1e9, 'KiB/s': 1024, 'MiB/s': 1048576, 'GiB/s': 1073741824 }),
});

function parseFiniteNumber(value, label, allowZero) {
  if (typeof value !== 'string' && typeof value !== 'number') throw new Error(`${label} must be a number.`);
  const text = String(value).trim();
  if (!text || !/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) throw new Error(`${label} must be a finite number.`);
  const number = Number(text);
  if (!Number.isFinite(number) || (allowZero ? number < 0 : number <= 0)) throw new Error(`${label} must be ${allowZero ? 'zero or greater' : 'greater than zero'} and finite.`);
  return number;
}

function calculateTransfer(sizeValue, sizeUnit, rateValue, rateMode, rateUnit, efficiencyValue) {
  const size = parseFiniteNumber(sizeValue, 'File size', true);
  const rate = parseFiniteNumber(rateValue, 'Transfer rate', false);
  const efficiency = parseFiniteNumber(efficiencyValue, 'Efficiency', false);
  if (!(sizeUnit in BYTEWISE_SIZE_UNITS)) throw new Error('Choose a supported file size unit.');
  if (!(rateMode in BYTEWISE_RATE_UNITS) || !(rateUnit in BYTEWISE_RATE_UNITS[rateMode])) throw new Error('Choose a supported transfer rate unit.');
  if (efficiency > 100) throw new Error('Efficiency must be 100% or less.');
  const rawBytes = size * BYTEWISE_SIZE_UNITS[sizeUnit];
  if (!Number.isFinite(rawBytes)) throw new Error('The converted file size is outside the supported range.');
  const bytes = Math.round(rawBytes);
  const tolerance = Math.min(0.01, Math.max(1e-9, Math.abs(rawBytes) * 1e-12));
  if (!Number.isSafeInteger(bytes) || Math.abs(rawBytes - bytes) > tolerance) throw new Error('The converted file size must be a whole byte count within the safe integer range.');
  const rawBytesPerSecond = rate * BYTEWISE_RATE_UNITS[rateMode][rateUnit];
  const effectiveBytesPerSecond = rawBytesPerSecond * (efficiency / 100);
  if (!Number.isFinite(rawBytesPerSecond) || !Number.isFinite(effectiveBytesPerSecond) || effectiveBytesPerSecond <= 0) throw new Error('The effective transfer rate is outside the supported range.');
  const seconds = bytes / effectiveBytesPerSecond;
  if (!Number.isFinite(seconds)) throw new Error('The transfer duration is outside the supported range.');
  return { bytes, rawBytesPerSecond, effectiveBytesPerSecond, efficiency, seconds, rateMode, rateUnit };
}

function formatNumber(value, significant = 3) {
  if (!Number.isFinite(value)) return '—';
  return String(Number(value.toPrecision(significant)));
}

function formatBytes(bytes, system = 'decimal') {
  if (!Number.isFinite(bytes) || bytes < 0 || !['decimal', 'binary'].includes(system)) return '—';
  const units = system === 'binary' ? [['GiB', 1073741824], ['MiB', 1048576], ['KiB', 1024]] : [['GB', 1e9], ['MB', 1e6], ['KB', 1e3]];
  for (const [label, factor] of units) if (Number((bytes / factor).toPrecision(3)) >= 1) return `${formatNumber(bytes / factor)} ${label}`;
  return `${formatNumber(bytes)} B`;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds === 0) return '0 seconds';
  const rounded = Number(seconds.toPrecision(3));
  if (rounded < 60) return `${formatNumber(seconds, 3)} ${rounded === 1 ? 'second' : 'seconds'}`;
  let remaining = Math.round(seconds);
  const days = Math.floor(remaining / 86400); remaining %= 86400;
  const hours = Math.floor(remaining / 3600); remaining %= 3600;
  const minutes = Math.floor(remaining / 60); remaining %= 60;
  const parts = [];
  if (days) parts.push(`${days} day${days === 1 ? '' : 's'}`);
  if (hours) parts.push(`${hours} hour${hours === 1 ? '' : 's'}`);
  if (minutes) parts.push(`${minutes} minute${minutes === 1 ? '' : 's'}`);
  if (remaining && parts.length < 2) parts.push(`${remaining} second${remaining === 1 ? '' : 's'}`);
  return parts.slice(0, 2).join(', ');
}

function buildEstimateExport(estimate, input) {
  if (!estimate) return null;
  return {
    fileSize: { value: Number(input.size), unit: input.sizeUnit, bytes: estimate.bytes },
    transferRate: { value: Number(input.rate), unit: input.rateUnit, mode: input.rateMode, bytesPerSecond: estimate.rawBytesPerSecond },
    efficiencyPercent: estimate.efficiency,
    effectiveBytesPerSecond: estimate.effectiveBytesPerSecond,
    durationSeconds: estimate.seconds,
    duration: formatDuration(estimate.seconds),
    assumptions: 'Estimate excludes latency, protocol overhead, server limits and rate variation.',
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { BYTEWISE_SIZE_UNITS, BYTEWISE_RATE_UNITS, calculateTransfer, formatNumber, formatBytes, formatDuration, buildEstimateExport };

if (typeof document !== 'undefined') initializeBytewise(document);

function initializeBytewise(doc) {
  const form = doc.querySelector('#bytewise-form');
  const sizeInput = doc.querySelector('#file-size');
  const sizeUnit = doc.querySelector('#size-unit');
  const rateInput = doc.querySelector('#rate-value');
  const rateUnit = doc.querySelector('#rate-unit');
  const efficiencyInput = doc.querySelector('#efficiency');
  const status = doc.querySelector('#bytewise-status');
  const output = doc.querySelector('#estimate-output');
  const durationOutput = doc.querySelector('#duration-value');
  const bytesOutput = doc.querySelector('#byte-count');
  const rateOutput = doc.querySelector('#effective-rate');
  const shareOutput = doc.querySelector('#efficiency-readout');
  const copyButton = doc.querySelector('#copy-estimate');
  const downloadButton = doc.querySelector('#download-estimate');
  const modeInputs = [...doc.querySelectorAll('input[name="rate-mode"]')];
  let estimate = null;
  let exportInput = null;

  function currentMode() { return modeInputs.find((input) => input.checked)?.value || 'bits'; }

  function fillRateUnits() {
    const mode = currentMode();
    const previous = rateUnit.value;
    rateUnit.replaceChildren();
    Object.keys(BYTEWISE_RATE_UNITS[mode]).forEach((unit) => { const option = doc.createElement('option'); option.value = unit; option.textContent = unit; rateUnit.append(option); });
    if ([...rateUnit.options].some((option) => option.value === previous)) rateUnit.value = previous;
    else rateUnit.value = mode === 'bits' ? 'Mbps' : 'MB/s';
  }

  function setStatus(message) {
    if (status.textContent !== message) status.textContent = message;
  }

  function setInvalid(message) {
    estimate = null; exportInput = null;
    output.hidden = true;
    copyButton.disabled = true; downloadButton.disabled = true;
    setStatus(message);
  }

  function render() {
    try {
      const mode = currentMode();
      estimate = calculateTransfer(sizeInput.value, sizeUnit.value, rateInput.value, mode, rateUnit.value, efficiencyInput.value);
      exportInput = { size: sizeInput.value, sizeUnit: sizeUnit.value, rate: rateInput.value, rateMode: mode, rateUnit: rateUnit.value };
      output.hidden = false;
      durationOutput.textContent = formatDuration(estimate.seconds);
      bytesOutput.textContent = `${estimate.bytes.toLocaleString('en-US')} byte${estimate.bytes === 1 ? '' : 's'} (${formatBytes(estimate.bytes, sizeUnit.value.startsWith('Ki') || sizeUnit.value.startsWith('Mi') || sizeUnit.value.startsWith('Gi') ? 'binary' : 'decimal')})`;
      rateOutput.textContent = `${formatBytes(estimate.effectiveBytesPerSecond, 'decimal')}/s`;
      shareOutput.textContent = `${formatNumber(estimate.efficiency, 6)}%`;
      copyButton.disabled = false; downloadButton.disabled = false;
      setStatus('Estimate updated. Real transfer rates vary.');
      [sizeInput, rateInput, efficiencyInput].forEach((field) => field.removeAttribute('aria-invalid'));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Check the entered values.';
      [sizeInput, rateInput, efficiencyInput].forEach((field) => field.removeAttribute('aria-invalid'));
      if (message.startsWith('File size') || message.startsWith('The converted file size')) sizeInput.setAttribute('aria-invalid', 'true');
      else if (message.startsWith('Transfer rate') || message.startsWith('The effective transfer rate')) rateInput.setAttribute('aria-invalid', 'true');
      else if (message.startsWith('Efficiency')) efficiencyInput.setAttribute('aria-invalid', 'true');
      setInvalid(message);
    }
  }

  async function copy() {
    if (!estimate || !exportInput || !navigator.clipboard?.writeText) { setStatus('Clipboard access is unavailable here. Use the download instead.'); return; }
    try { await navigator.clipboard.writeText(JSON.stringify(buildEstimateExport(estimate, exportInput), null, 2)); setStatus('Estimate JSON copied.'); }
    catch { setStatus('Clipboard access is unavailable here. Use the download instead.'); }
  }

  function download() {
    if (!estimate || !exportInput) return;
    const content = JSON.stringify(buildEstimateExport(estimate, exportInput), null, 2);
    const objectUrl = URL.createObjectURL(new Blob([content], { type: 'application/json;charset=utf-8' }));
    const link = doc.createElement('a'); link.href = objectUrl; link.download = 'bytewise-estimate.json'; doc.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    setStatus('Estimate JSON download prepared.');
  }

  form.addEventListener('submit', (event) => { event.preventDefault(); render(); });
  [sizeInput, sizeUnit, rateInput, rateUnit, efficiencyInput].forEach((field) => field.addEventListener('input', render));
  sizeUnit.addEventListener('change', render); rateUnit.addEventListener('change', render);
  modeInputs.forEach((input) => input.addEventListener('change', () => { fillRateUnits(); render(); }));
  copyButton.addEventListener('click', copy); downloadButton.addEventListener('click', download);
  doc.querySelector('#load-bytewise-example').addEventListener('click', () => { sizeInput.value = '700'; sizeUnit.value = 'MB'; modeInputs.find((input) => input.value === 'bits').checked = true; fillRateUnits(); rateUnit.value = 'Mbps'; rateInput.value = '100'; efficiencyInput.value = '85'; render(); });
  fillRateUnits(); render();
}
