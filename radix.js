/* Radix — local exact integer base converter. Classic script: no dependencies, no network, no storage. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') api.initializeRadix(document, typeof window !== 'undefined' ? window : root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MIN_BASE = 2;
  const MAX_BASE = 36;
  const MAX_DIGITS = 1024;
  const STANDARD_BASES = [2, 8, 10, 16];
  const PLAIN_FILENAME = 'radix.txt';
  const JSON_FILENAME = 'radix.json';
  const PLAIN_MIME = 'text/plain;charset=utf-8';
  const JSON_MIME = 'application/json;charset=utf-8';
  const EXAMPLE_INPUT = '-7FFF_FFFF_FFFF_FFFF';
  const EXAMPLE_INPUT_BASE = 16;
  const EXAMPLE_CUSTOM_BASE = 36;

  const INPUT_BASE_ERROR = 'Input base must be a whole number from 2 to 36.';
  const CUSTOM_BASE_ERROR = 'Custom base must be a whole number from 2 to 36.';
  const EMPTY_VALUE_ERROR = 'Enter an integer to convert.';
  const SIGN_ONLY_ERROR = 'Enter at least one digit after the sign.';
  const SIGN_SPACER_ERROR = 'A sign must be followed directly by a digit.';
  const LEADING_SEPARATOR_ERROR = 'A separator cannot come before the first digit.';
  const REPEATED_SEPARATOR_ERROR = 'Separators cannot repeat. Use one space or underscore between digits.';
  const TRAILING_SEPARATOR_ERROR = 'A separator cannot come after the last digit.';
  const TOO_MANY_ERROR = 'Too many digits: the limit is 1,024 digits after the sign and separators are removed.';

  const INITIAL_STATUS = 'Enter an integer and choose Convert. Everything stays in this browser tab.';
  const INITIAL_EMPTY = 'No number converted yet. Pick an input base, enter an integer and choose Convert.';
  const STALE_INPUT_STATUS = 'Input changed. Convert to refresh.';
  const STALE_INPUT_EMPTY = 'Results cleared because the input changed. Choose Convert to refresh.';
  const STALE_SETTINGS_STATUS = 'Base selection changed. Convert to refresh.';
  const STALE_SETTINGS_EMPTY = 'Results cleared because a base changed. Choose Convert to refresh.';
  const INVALID_EMPTY = 'Nothing converted. Fix the highlighted field and choose Convert again.';
  const CLEARED_STATUS = 'Cleared. Enter an integer and choose Convert.';

  function fmt(value) {
    return Number(value).toLocaleString('en-US');
  }

  function isValidBase(base) {
    return typeof base === 'number' && Number.isInteger(base) && base >= MIN_BASE && base <= MAX_BASE;
  }

  function digitRange(base) {
    if (base <= 10) return `0–${base - 1}`;
    if (base === 11) return '0–9, A';
    return `0–9, A–${String.fromCharCode(64 + base - 10)}`;
  }

  function digitsHelp(base) {
    if (base <= 10) return `Digits allowed: ${digitRange(base)}.`;
    return `Digits allowed: ${digitRange(base)}. Letter case is ignored.`;
  }

  function describeCodePoint(cp) {
    if (cp >= 0x21 && cp <= 0x7e && cp !== 0x22) return `"${String.fromCharCode(cp)}"`;
    return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
  }

  function valueError(message) {
    return { ok: false, errors: [{ field: 'value', message }] };
  }

  // Parses a signed integer in bases 2–36. Outer whitespace is ignored. Inside the
  // number a single space or underscore may sit between digits; it cannot lead,
  // trail, repeat or touch the sign. At most MAX_DIGITS digits are accepted after
  // the sign and separators are removed, so work stays bounded on any input.
  function parseInteger(text, base) {
    if (!isValidBase(base)) return { ok: false, errors: [{ field: 'base', message: INPUT_BASE_ERROR }] };
    if (typeof text !== 'string') return valueError('Integer input must be text.');
    const trimmed = text.trim();
    if (trimmed === '') return valueError(EMPTY_VALUE_ERROR);
    const length = trimmed.length;
    const range = digitRange(base);
    let index = 0;
    let negative = false;
    const firstCode = trimmed.charCodeAt(0);
    if (firstCode === 0x2b || firstCode === 0x2d) {
      negative = firstCode === 0x2d;
      index = 1;
      if (index >= length) return valueError(SIGN_ONLY_ERROR);
      const nextCode = trimmed.charCodeAt(index);
      if (nextCode === 0x20 || nextCode === 0x5f) return valueError(SIGN_SPACER_ERROR);
    }
    const bigBase = BigInt(base);
    let magnitude = 0n;
    let digits = 0;
    let seenDigit = false;
    let previousWasSeparator = false;
    while (index < length) {
      const cp = trimmed.codePointAt(index);
      const step = cp > 0xffff ? 2 : 1;
      if (cp === 0x20 || cp === 0x5f) {
        if (!seenDigit) return valueError(LEADING_SEPARATOR_ERROR);
        if (previousWasSeparator) return valueError(REPEATED_SEPARATOR_ERROR);
        if (index + 1 >= length) return valueError(TRAILING_SEPARATOR_ERROR);
        previousWasSeparator = true;
        index += 1;
        continue;
      }
      let digit = -1;
      if (cp >= 0x30 && cp <= 0x39) digit = cp - 0x30;
      else if (cp >= 0x41 && cp <= 0x5a) digit = cp - 0x41 + 10;
      else if (cp >= 0x61 && cp <= 0x7a) digit = cp - 0x61 + 10;
      if (digit < 0 || digit >= base) {
        return valueError(`${describeCodePoint(cp)} is not a valid digit in base ${base}. Valid digits: ${range}.`);
      }
      digits += 1;
      if (digits > MAX_DIGITS) return valueError(TOO_MANY_ERROR);
      magnitude = magnitude * bigBase + BigInt(digit);
      seenDigit = true;
      previousWasSeparator = false;
      index += step;
    }
    const sign = magnitude === 0n ? 'zero' : negative ? 'negative' : 'positive';
    const isNegative = sign === 'negative';
    return {
      ok: true,
      errors: [],
      input: trimmed,
      inputBase: base,
      sign,
      negative: isNegative,
      value: isNegative ? -magnitude : magnitude,
      magnitude,
      digits,
    };
  }

  function formatMagnitude(magnitude, base, negative) {
    const body = magnitude.toString(base).toUpperCase();
    return negative ? `-${body}` : body;
  }

  function bitLengthOf(magnitude) {
    return magnitude === 0n ? 0 : magnitude.toString(2).length;
  }

  // Full conversion used by the page and tests. Outputs use sign and magnitude:
  // one leading "-" for negative values, magnitude digits in uppercase for bases
  // above 10, no leading zeros and no sign on zero.
  function convertInteger(input, inputBase, customBase) {
    const errors = [];
    if (!isValidBase(inputBase)) errors.push({ field: 'base', message: INPUT_BASE_ERROR });
    if (!isValidBase(customBase)) errors.push({ field: 'customBase', message: CUSTOM_BASE_ERROR });
    if (errors.length) return { ok: false, errors };
    const parsed = parseInteger(input, inputBase);
    if (!parsed.ok) return parsed;
    const { magnitude, negative } = parsed;
    const outputs = {
      binary: formatMagnitude(magnitude, 2, negative),
      octal: formatMagnitude(magnitude, 8, negative),
      decimal: formatMagnitude(magnitude, 10, negative),
      hex: formatMagnitude(magnitude, 16, negative),
      custom: formatMagnitude(magnitude, customBase, negative),
    };
    return {
      ok: true,
      errors: [],
      input: parsed.input,
      inputBase,
      customBase,
      sign: parsed.sign,
      negative,
      value: parsed.value,
      magnitude,
      bitLength: bitLengthOf(magnitude),
      digits: parsed.digits,
      customDigits: outputs.custom.length - (negative ? 1 : 0),
      outputs,
    };
  }

  function groupSize(base) {
    if (base === 2) return 4;
    if (base <= 10) return 3;
    if (base <= 16) return 4;
    return 6;
  }

  // Display-only grouping from the leftmost digit, keeping a leading minus attached
  // to the first group: -1111 0000, -1 000 000, -1 Y2P0IJ 32E8E7.
  function groupDigits(text, size) {
    if (typeof text !== 'string' || !Number.isInteger(size) || size < 1 || text.length <= size) return text;
    const negative = text.charAt(0) === '-';
    const body = negative ? text.slice(1) : text;
    const groups = [];
    for (let end = body.length; end > 0; end -= size) groups.unshift(body.slice(Math.max(0, end - size), end));
    return `${negative ? '-' : ''}${groups.join(' ')}`;
  }

  function displayValue(text, base, grouped) {
    return grouped ? groupDigits(text, groupSize(base)) : text;
  }

  function outputForBase(result, base) {
    if (base === 2) return result.outputs.binary;
    if (base === 8) return result.outputs.octal;
    if (base === 10) return result.outputs.decimal;
    if (base === 16) return result.outputs.hex;
    return result.outputs.custom;
  }

  // Raw exports. The plain text always lists bases 2, 8, 10 and 16, then the custom
  // base when it is not one of those four; JSON always names every field.
  function buildExports(result) {
    if (!result || result.ok !== true) return null;
    const lines = ['radix'];
    for (const base of STANDARD_BASES) lines.push(`base ${base}: ${outputForBase(result, base)}`);
    if (!STANDARD_BASES.includes(result.customBase)) lines.push(`base ${result.customBase}: ${result.outputs.custom}`);
    const plain = {
      filename: PLAIN_FILENAME,
      mime: PLAIN_MIME,
      content: `${lines.join('\n')}\n`,
    };
    const jsonBody = {
      input: result.input,
      inputBase: result.inputBase,
      customBase: result.customBase,
      sign: result.sign,
      negative: result.negative,
      bitLength: result.bitLength,
      digits: result.digits,
      value: result.outputs.decimal,
      outputs: {
        binary: result.outputs.binary,
        octal: result.outputs.octal,
        decimal: result.outputs.decimal,
        hex: result.outputs.hex,
        custom: { base: result.customBase, value: result.outputs.custom },
      },
    };
    const json = {
      filename: JSON_FILENAME,
      mime: JSON_MIME,
      content: `${JSON.stringify(jsonBody, null, 2)}\n`,
    };
    return { plain, json };
  }

  function initializeRadix(doc, win) {
    const byId = (id) => doc.getElementById(id);
    const form = byId('rx-form');
    if (!form) return;
    const el = {
      value: byId('rx-value'),
      base: byId('rx-base'),
      custom: byId('rx-custom'),
      group: byId('rx-group'),
      status: byId('rx-status'),
      empty: byId('rx-empty'),
      outputs: byId('rx-outputs'),
      exportBox: byId('rx-export-text'),
      copyText: byId('rx-copy-text'),
      copyJson: byId('rx-copy-json'),
      downloadTxt: byId('rx-download-txt'),
      downloadJson: byId('rx-download-json'),
      baseHelp: byId('rx-base-help'),
      customIndex: byId('rx-index-custom'),
      customMeta: byId('rx-meta-custom'),
    };
    const outputCells = {
      binary: byId('rx-out-bin'),
      octal: byId('rx-out-oct'),
      decimal: byId('rx-out-dec'),
      hex: byId('rx-out-hex'),
      custom: byId('rx-out-custom'),
    };
    const factCells = {
      sign: byId('rx-fact-sign'),
      bitLength: byId('rx-fact-bits'),
      digits: byId('rx-fact-digits'),
      custom: byId('rx-fact-custom'),
    };
    const fields = {
      value: { control: el.value, error: byId('rx-value-error'), errorId: 'rx-value-error', help: 'rx-value-help rx-limits' },
      base: { control: el.base, error: byId('rx-base-error'), errorId: 'rx-base-error', help: 'rx-base-help' },
      customBase: { control: el.custom, error: byId('rx-custom-error'), errorId: 'rx-custom-error', help: 'rx-custom-help' },
    };
    const exportButtons = [el.copyText, el.copyJson, el.downloadTxt, el.downloadJson];
    let current = null;
    let state = 'idle';

    function setStatus(message, tone) {
      el.status.textContent = message;
      if (tone) el.status.dataset.state = tone;
      else el.status.removeAttribute('data-state');
    }

    function clearFieldError(name) {
      const field = fields[name];
      field.error.textContent = '';
      field.error.hidden = true;
      field.control.removeAttribute('aria-invalid');
      field.control.setAttribute('aria-describedby', field.help);
    }

    function clearFieldErrors() {
      for (const name of Object.keys(fields)) clearFieldError(name);
    }

    function setFieldError(name, message) {
      const field = fields[name];
      field.error.textContent = message;
      field.error.hidden = false;
      field.control.setAttribute('aria-invalid', 'true');
      field.control.setAttribute('aria-describedby', `${field.errorId} ${field.help}`);
    }

    function updateBaseHelp() {
      const base = Number(el.base.value);
      el.baseHelp.textContent = isValidBase(base) ? digitsHelp(base) : 'Choose a base from 2 to 36.';
    }

    function updateCustomLabel() {
      const base = Number(el.custom.value);
      if (isValidBase(base)) {
        el.customIndex.textContent = String(base).padStart(2, '0');
        el.customMeta.textContent = `base ${base} · groups of ${groupSize(base)}`;
      } else {
        el.customIndex.textContent = '??';
        el.customMeta.textContent = 'base not set';
      }
    }

    function clearWork(emptyText, message, nextState, tone) {
      current = null;
      state = nextState;
      for (const key of Object.keys(outputCells)) outputCells[key].textContent = '—';
      for (const key of Object.keys(factCells)) factCells[key].textContent = '—';
      el.outputs.hidden = true;
      el.empty.textContent = emptyText;
      el.empty.hidden = false;
      el.exportBox.value = '';
      for (const button of exportButtons) button.disabled = true;
      setStatus(message, tone);
    }

    function paintOutputs(result) {
      const grouped = Boolean(el.group.checked);
      const entries = [['binary', result.outputs.binary, 2], ['octal', result.outputs.octal, 8], ['decimal', result.outputs.decimal, 10], ['hex', result.outputs.hex, 16], ['custom', result.outputs.custom, result.customBase]];
      for (const [key, text, base] of entries) outputCells[key].textContent = displayValue(text, base, grouped);
    }

    function renderResult(result) {
      current = result;
      state = 'ready';
      updateCustomLabel();
      paintOutputs(result);
      factCells.sign.textContent = result.sign.charAt(0).toUpperCase() + result.sign.slice(1);
      factCells.bitLength.textContent = fmt(result.bitLength);
      factCells.digits.textContent = fmt(result.digits);
      factCells.custom.textContent = fmt(result.customDigits);
      el.empty.textContent = '';
      el.empty.hidden = true;
      el.outputs.hidden = false;
      el.exportBox.value = buildExports(result).plain.content;
      for (const button of exportButtons) button.disabled = false;
    }

    function runConvert(source) {
      clearFieldErrors();
      const result = convertInteger(el.value.value, Number(el.base.value), Number(el.custom.value));
      if (!result.ok) {
        for (const error of result.errors) setFieldError(error.field, error.message);
        const message = result.errors.map((error) => error.message).join(' ');
        clearWork(INVALID_EMPTY, `Not converted. ${message}`, 'error', 'error');
        const first = fields[result.errors[0].field];
        if (first && first.control && typeof first.control.focus === 'function') first.control.focus();
        return;
      }
      renderResult(result);
      const prefix = source === 'example' ? 'Example loaded: ' : '';
      const digitWord = result.digits === 1 ? 'digit' : 'digits';
      setStatus(`${prefix}Converted ${fmt(result.digits)} ${digitWord} from base ${result.inputBase}. Bit length ${fmt(result.bitLength)}.`);
    }

    function handleValueInput() {
      clearFieldError('value');
      if (state === 'ready' || state === 'stale') {
        clearWork(STALE_INPUT_EMPTY, STALE_INPUT_STATUS, 'stale', null);
      } else if (state === 'error') {
        clearFieldErrors();
        clearWork(INITIAL_EMPTY, INITIAL_STATUS, 'idle', null);
      }
    }

    function handleSettingChange() {
      clearFieldErrors();
      updateBaseHelp();
      updateCustomLabel();
      if (state === 'ready' || state === 'stale') {
        clearWork(STALE_SETTINGS_EMPTY, STALE_SETTINGS_STATUS, 'stale', null);
      } else if (state === 'error') {
        clearWork(INITIAL_EMPTY, INITIAL_STATUS, 'idle', null);
      }
    }

    function loadExample() {
      el.value.value = EXAMPLE_INPUT;
      el.base.value = String(EXAMPLE_INPUT_BASE);
      el.custom.value = String(EXAMPLE_CUSTOM_BASE);
      updateBaseHelp();
      updateCustomLabel();
      runConvert('example');
    }

    function clearAll() {
      el.value.value = '';
      el.base.value = '10';
      el.custom.value = '36';
      el.group.checked = false;
      clearFieldErrors();
      updateBaseHelp();
      updateCustomLabel();
      clearWork(INITIAL_EMPTY, CLEARED_STATUS, 'idle', null);
      if (typeof el.value.focus === 'function') el.value.focus();
    }

    async function copyExport(kind) {
      if (!current || state !== 'ready') return;
      const exported = buildExports(current);
      const payload = kind === 'json' ? exported.json : exported.plain;
      const shown = current;
      try {
        if (!win.navigator || !win.navigator.clipboard || typeof win.navigator.clipboard.writeText !== 'function') throw new Error('Clipboard unavailable');
        await win.navigator.clipboard.writeText(payload.content);
        if (current !== shown || state !== 'ready') return;
        setStatus(kind === 'json' ? 'JSON copied to the clipboard.' : 'Plain text copied to the clipboard.');
      } catch (error) {
        if (current !== shown || state !== 'ready') return;
        if (kind === 'json') {
          setStatus('Copy is unavailable in this browser. Download the .json file instead.');
          return;
        }
        el.exportBox.focus();
        if (typeof el.exportBox.select === 'function') el.exportBox.select();
        setStatus('Copy is unavailable in this browser. The plain text is selected for manual copying.');
      }
    }

    function downloadExport(kind) {
      if (!current || state !== 'ready') return;
      const exported = buildExports(current);
      const payload = kind === 'json' ? exported.json : exported.plain;
      const blob = new Blob([payload.content], { type: payload.mime });
      const url = win.URL.createObjectURL(blob);
      const link = doc.createElement('a');
      link.href = url;
      link.download = payload.filename;
      link.rel = 'noopener';
      doc.body.append(link);
      link.click();
      link.remove();
      win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
      setStatus(`Download started: ${payload.filename}.`);
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      runConvert('convert');
    });
    el.value.addEventListener('input', handleValueInput);
    el.value.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        runConvert('convert');
      }
    });
    el.base.addEventListener('change', handleSettingChange);
    el.custom.addEventListener('change', handleSettingChange);
    el.group.addEventListener('change', () => {
      if (state === 'ready' && current) paintOutputs(current);
    });
    byId('rx-example').addEventListener('click', loadExample);
    byId('rx-clear').addEventListener('click', clearAll);
    el.copyText.addEventListener('click', () => { copyExport('plain'); });
    el.copyJson.addEventListener('click', () => { copyExport('json'); });
    el.downloadTxt.addEventListener('click', () => { downloadExport('plain'); });
    el.downloadJson.addEventListener('click', () => { downloadExport('json'); });

    updateBaseHelp();
    updateCustomLabel();
    clearWork(INITIAL_EMPTY, INITIAL_STATUS, 'idle', null);
  }

  return {
    MIN_BASE,
    MAX_BASE,
    MAX_DIGITS,
    STANDARD_BASES,
    PLAIN_FILENAME,
    JSON_FILENAME,
    PLAIN_MIME,
    JSON_MIME,
    EXAMPLE_INPUT,
    EXAMPLE_INPUT_BASE,
    EXAMPLE_CUSTOM_BASE,
    INITIAL_STATUS,
    INITIAL_EMPTY,
    STALE_INPUT_STATUS,
    STALE_INPUT_EMPTY,
    STALE_SETTINGS_STATUS,
    STALE_SETTINGS_EMPTY,
    INVALID_EMPTY,
    CLEARED_STATUS,
    TOO_MANY_ERROR,
    EMPTY_VALUE_ERROR,
    isValidBase,
    digitRange,
    digitsHelp,
    parseInteger,
    convertInteger,
    groupSize,
    groupDigits,
    displayValue,
    buildExports,
    initializeRadix,
  };
});
