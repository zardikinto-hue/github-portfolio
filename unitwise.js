/* Unitwise — exact offline unit converter. Classic script: no dependencies, no network, no storage. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') api.initializeUnitwise(document, typeof window !== 'undefined' ? window : root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_INPUT_CHARS = 32;
  const MAX_WHOLE_DIGITS = 15;
  const MAX_INPUT_DECIMALS = 12;
  const MAX_OUTPUT_DECIMALS = 12;
  const RATIO_DECIMALS = 15;
  const REVOKE_DELAY_MS = 1000;
  const EXPORT_NAMES = { text: 'unitwise-conversion.txt', json: 'unitwise-conversion.json' };
  const EXPORT_MIME = { text: 'text/plain;charset=utf-8', json: 'application/json;charset=utf-8' };
  const ASSUMPTIONS = [
    'Exact arithmetic uses BigInt fractions (integers), never binary floating point.',
    'A result is shown as exact only when its decimal terminates within 12 decimal places; otherwise it is rounded half-up (ties away from zero) to at most 12 decimal places, with trailing zeros trimmed, and the exact fraction is kept.',
    'Length, mass, area, volume and speed accept zero and positive values only; negative inputs are rejected for these quantities.',
    'Temperature is affine and accepts negative values down to absolute zero: 0 K = -273.15 °C = -459.67 °F; values below absolute zero are rejected.',
    'Length: 1 in = 25.4 mm, 1 ft = 12 in, 1 yd = 3 ft, 1 mi = 1760 yd (all exact).',
    'Mass: 1 lb = 0.45359237 kg and 1 oz = 1/16 lb (exact). Area: 1 acre = 43560 ft² and 1 ha = 10000 m² (exact).',
    'Volume uses US liquid measures: 1 US gallon = 231 in³ = 473176473/125000000 L, 1 US fl oz = 1/128 US gallon, 1 tbsp = 1/2 US fl oz, 1 tsp = 1/3 US tbsp, 1 US cup = 8 US fl oz (all exact).',
    'Speed: 1 mph = 1.609344 km/h and 1 knot (kn) = 1.852 km/h (exact). Temperature scales: K = °C + 273.15 and K = (°F + 459.67) × 5/9.',
    'Input: signed decimals only, up to 15 digits before the decimal point, 12 decimal places and 32 characters; blanks, fractions, exponents, commas, Infinity and NaN are rejected.',
    'Runs offline in this browser tab; no network, storage, accounts or automatic saving.',
  ];

  // ---- Exact rational arithmetic (BigInt numerator, positive BigInt denominator) ----
  function gcd(a, b) {
    let x = a < 0n ? -a : a;
    let y = b < 0n ? -b : b;
    while (y !== 0n) {
      const t = x % y;
      x = y;
      y = t;
    }
    return x;
  }
  function rat(n, d = 1n) {
    let num = BigInt(n);
    let den = BigInt(d);
    if (den === 0n) throw new RangeError('Zero denominator.');
    if (den < 0n) {
      num = -num;
      den = -den;
    }
    if (num === 0n) return { n: 0n, d: 1n };
    const g = gcd(num, den);
    return { n: num / g, d: den / g };
  }
  const addR = (x, y) => rat(x.n * y.d + y.n * x.d, x.d * y.d);
  const subR = (x, y) => rat(x.n * y.d - y.n * x.d, x.d * y.d);
  const mulR = (x, y) => rat(x.n * y.n, x.d * y.d);
  const divR = (x, y) => rat(x.n * y.d, x.d * y.n);
  const negR = (x) => ({ n: -x.n, d: x.d });
  const pow10 = (exponent) => 10n ** BigInt(exponent);

  // Decimal digits of p/q rounded half-up (ties away from zero) at maxDecimals, or exact when q divides 10^maxDecimals.
  function formatRational(value, maxDecimals = MAX_OUTPUT_DECIMALS) {
    const p = value.n;
    const q = value.d;
    const scale = pow10(maxDecimals);
    const negative = p < 0n;
    const abs = negative ? -p : p;
    let scaled;
    let exact;
    if (scale % q === 0n) {
      scaled = p * (scale / q);
      exact = true;
    } else {
      const product = abs * scale;
      let rounded = product / q;
      if ((product % q) * 2n >= q) rounded += 1n;
      scaled = negative ? -rounded : rounded;
      exact = false;
    }
    const belowZero = scaled < 0n;
    const magnitude = belowZero ? -scaled : scaled;
    const whole = magnitude / scale;
    const fraction = (magnitude % scale).toString().padStart(maxDecimals, '0').replace(/0+$/, '');
    return {
      text: `${belowZero ? '-' : ''}${whole.toString()}${fraction ? `.${fraction}` : ''}`,
      exact,
      decimals: fraction.length,
    };
  }

  // Exact decimal when it terminates within limit places; otherwise the reduced fraction "p/q".
  function formatRatio(value, limit = RATIO_DECIMALS) {
    const formatted = formatRational(value, limit);
    return formatted.exact ? { text: formatted.text, isDecimal: true } : { text: `${value.n}/${value.d}`, isDecimal: false };
  }

  // ---- Unit catalogue: every unit is base = a × value + b with exact a and b; linear units have b = 0 ----
  function linearUnit(id, name, symbol, n, d) {
    return { id, name, symbol, a: rat(n, d), b: rat(0n), baseLabel: '' };
  }
  function affineUnit(id, name, symbol, a, b) {
    return { id, name, symbol, a, b, baseLabel: '' };
  }

  const CATEGORIES = {
    length: {
      id: 'length', label: 'Length', affine: false, base: 'the meter (m)',
      meta: '8 units · exact factors to the meter (m)',
      example: { from: 'in', to: 'cm', value: '12' },
      units: [
        linearUnit('mm', 'Millimeter', 'mm', 1n, 1000n),
        linearUnit('cm', 'Centimeter', 'cm', 1n, 100n),
        linearUnit('m', 'Meter', 'm', 1n, 1n),
        linearUnit('km', 'Kilometer', 'km', 1000n, 1n),
        linearUnit('in', 'Inch', 'in', 127n, 5000n),
        linearUnit('ft', 'Foot', 'ft', 381n, 1250n),
        linearUnit('yd', 'Yard', 'yd', 1143n, 1250n),
        linearUnit('mi', 'Mile', 'mi', 201168n, 125n),
      ],
    },
    mass: {
      id: 'mass', label: 'Mass', affine: false, base: 'the kilogram (kg)',
      meta: '5 units · exact factors to the kilogram (kg)',
      example: { from: 'lb', to: 'kg', value: '1' },
      units: [
        linearUnit('mg', 'Milligram', 'mg', 1n, 1000000n),
        linearUnit('g', 'Gram', 'g', 1n, 1000n),
        linearUnit('kg', 'Kilogram', 'kg', 1n, 1n),
        linearUnit('oz', 'Ounce', 'oz', 45359237n, 1600000000n),
        linearUnit('lb', 'Pound', 'lb', 45359237n, 100000000n),
      ],
    },
    temperature: {
      id: 'temperature', label: 'Temperature', affine: true, base: 'the kelvin (K)',
      meta: '3 scales · exact affine formulas, absolute zero at 0 K',
      example: { from: 'c', to: 'f', value: '100' },
      units: [
        affineUnit('c', 'Degree Celsius', '°C', rat(1n), rat(5463n, 20n)),
        affineUnit('f', 'Degree Fahrenheit', '°F', rat(5n, 9n), rat(45967n, 180n)),
        affineUnit('k', 'Kelvin', 'K', rat(1n), rat(0n)),
      ],
    },
    area: {
      id: 'area', label: 'Area', affine: false, base: 'the square meter (m²)',
      meta: '5 units · exact factors to the square meter (m²)',
      example: { from: 'acre', to: 'm2', value: '1' },
      units: [
        linearUnit('m2', 'Square meter', 'm²', 1n, 1n),
        linearUnit('km2', 'Square kilometer', 'km²', 1000000n, 1n),
        linearUnit('ft2', 'Square foot', 'ft²', 145161n, 1562500n),
        linearUnit('acre', 'Acre', 'acre', 316160658n, 78125n),
        linearUnit('ha', 'Hectare', 'ha', 10000n, 1n),
      ],
    },
    volume: {
      id: 'volume', label: 'Volume', affine: false, base: 'the liter (L)',
      meta: '8 units · US liquid measures, exact factors to the liter (L)',
      example: { from: 'gal', to: 'l', value: '1' },
      units: [
        linearUnit('ml', 'Milliliter', 'mL', 1n, 1000n),
        linearUnit('l', 'Liter', 'L', 1n, 1n),
        linearUnit('cm3', 'Cubic centimeter', 'cm³', 1n, 1000n),
        linearUnit('tsp', 'US teaspoon', 'tsp', 473176473n, 96000000000n),
        linearUnit('tbsp', 'US tablespoon', 'tbsp', 473176473n, 32000000000n),
        linearUnit('cup', 'US cup', 'cup', 473176473n, 2000000000n),
        linearUnit('floz', 'US fluid ounce', 'US fl oz', 473176473n, 16000000000n),
        linearUnit('gal', 'US gallon', 'US gal', 473176473n, 125000000n),
      ],
    },
    speed: {
      id: 'speed', label: 'Speed', affine: false, base: 'the meter per second (m/s)',
      meta: '4 units · exact factors to the meter per second (m/s)',
      example: { from: 'knot', to: 'kph', value: '1' },
      units: [
        linearUnit('mps', 'Meter per second', 'm/s', 1n, 1n),
        linearUnit('kph', 'Kilometer per hour', 'km/h', 5n, 18n),
        linearUnit('mph', 'Mile per hour', 'mph', 1397n, 3125n),
        linearUnit('knot', 'Knot', 'kn', 463n, 900n),
      ],
    },
  };
  const BASE_SYMBOLS = { length: 'm', mass: 'kg', area: 'm²', volume: 'L', speed: 'm/s' };
  for (const id of Object.keys(BASE_SYMBOLS)) {
    for (const unit of CATEGORIES[id].units) unit.baseLabel = `${formatRatio(unit.a).text} ${BASE_SYMBOLS[id]}`;
  }
  const CATEGORY_ORDER = ['length', 'mass', 'temperature', 'area', 'volume', 'speed'];

  function findUnit(category, unitId) {
    return category.units.find((unit) => unit.id === unitId) || null;
  }
  function optionLabel(unit) {
    return unit.name.toLowerCase() === unit.symbol.toLowerCase() ? unit.name : `${unit.name} (${unit.symbol})`;
  }

  // ---- Explanation lines ----
  function affineExpression(subject, coefficient, offset) {
    let expression = coefficient.n === 1n && coefficient.d === 1n ? subject : `${subject} × ${formatRatio(coefficient).text}`;
    if (offset.n > 0n) expression += ` + ${formatRatio(offset).text}`;
    else if (offset.n < 0n) expression += ` - ${formatRatio(negR(offset)).text}`;
    return expression;
  }

  const TEMPERATURE_SCALES = 'K = °C + 273.15; K = (°F + 459.67) × 5/9. Both definitions are exact.';
  const TEMPERATURE_POINTS = '0 K = -273.15 °C = -459.67 °F (absolute zero); 0 °C = 32 °F = 273.15 K; 100 °C = 212 °F = 373.15 K.';

  function buildExplanation(category, from, to, inputValue, resultText, exact) {
    const eq = exact ? '=' : '≈';
    if (category.affine) {
      const coefficient = divR(from.a, to.a);
      const offset = divR(subR(from.b, to.b), to.a);
      return {
        formula: `${to.symbol} = ${affineExpression(from.symbol, coefficient, offset)}`,
        worked: `${affineExpression(inputValue, coefficient, offset)} ${eq} ${resultText} ${to.symbol}`,
        factorLabel: 'Exact scales',
        factorText: TEMPERATURE_SCALES,
        definitionsLabel: 'Reference points',
        definitionsText: TEMPERATURE_POINTS,
      };
    }
    const fromFactor = formatRatio(from.a).text;
    const toFactor = formatRatio(to.a).text;
    const pairFactor = formatRatio(divR(from.a, to.a));
    const factorText = pairFactor.isDecimal
      ? `1 ${from.symbol} = ${pairFactor.text} ${to.symbol} exactly.`
      : `1 ${from.symbol} = ${pairFactor.text} ${to.symbol} exactly (a repeating decimal, so the fraction is shown).`;
    return {
      formula: `result (${to.symbol}) = value (${from.symbol}) × ${fromFactor} ÷ ${toFactor}`,
      worked: `${inputValue} × ${fromFactor} ÷ ${toFactor} ${eq} ${resultText} ${to.symbol}`,
      factorLabel: 'Exact factor',
      factorText,
      definitionsLabel: 'Exact definitions',
      definitionsText: `1 ${from.symbol} = ${from.baseLabel}; 1 ${to.symbol} = ${to.baseLabel}.`,
    };
  }

  // ---- Validation and conversion ----
  function fail(code, error, categoryId, fromId, toId) {
    return { ok: false, code, error, category: categoryId || '', fromId: fromId || '', toId: toId || '' };
  }

  function convertValue(rawValue, categoryId, fromId, toId) {
    const category = Object.hasOwn(CATEGORIES, categoryId) ? CATEGORIES[categoryId] : null;
    if (!category) return fail('unknown-category', 'Choose a supported category: length, mass, temperature, area, volume or speed.');
    const from = findUnit(category, fromId);
    const to = findUnit(category, toId);
    if (!from || !to) return fail('unknown-unit', `Choose both units from the ${category.label} category.`, categoryId, fromId, toId);

    const raw = typeof rawValue === 'string' ? rawValue : rawValue == null ? '' : String(rawValue);
    const trimmed = raw.trim();
    if (trimmed === '') return fail('blank', 'Enter a value to convert.', categoryId, fromId, toId);
    if ([...trimmed].length > MAX_INPUT_CHARS) return fail('too-long', `Input is too long: use at most ${MAX_INPUT_CHARS} characters.`, categoryId, fromId, toId);
    if (/^[+-]?(?:inf(?:inity)?|nan)$/i.test(trimmed)) return fail('non-finite', 'Enter a finite decimal number; Infinity and NaN are not accepted.', categoryId, fromId, toId);

    const match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))$/.exec(trimmed);
    if (!match) return fail('format', 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.', categoryId, fromId, toId);
    const negativeSign = match[1] === '-';
    const wholeRaw = match[2] !== undefined ? match[2] : '0';
    const fractionRaw = match[2] !== undefined ? (match[3] || '') : match[4];
    const whole = wholeRaw.replace(/^0+(?=\d)/, '');
    if (whole.length > MAX_WHOLE_DIGITS) return fail('bounds', `Value is out of bounds: use at most ${MAX_WHOLE_DIGITS} digits before the decimal point (absolute value below 10^${MAX_WHOLE_DIGITS}).`, categoryId, fromId, toId);
    if (fractionRaw.length > MAX_INPUT_DECIMALS) return fail('bounds', `Use at most ${MAX_INPUT_DECIMALS} decimal places.`, categoryId, fromId, toId);

    const digits = BigInt(whole + fractionRaw);
    const value = rat(negativeSign ? -digits : digits, pow10(fractionRaw.length));

    if (category.affine) {
      const kelvin = addR(mulR(from.a, value), from.b);
      if (kelvin.n < 0n) return fail('below-absolute-zero', 'Temperature cannot be below absolute zero (0 K = -273.15 °C = -459.67 °F).', categoryId, fromId, toId);
    } else if (value.n < 0n) {
      return fail('negative', `${category.label} cannot be negative: enter zero or a positive value. Negative values are accepted only for temperature, where absolute zero is the lower bound.`, categoryId, fromId, toId);
    }

    const base = addR(mulR(from.a, value), from.b);
    const resultRational = divR(subR(base, to.b), to.a);
    const formatted = formatRational(resultRational, MAX_OUTPUT_DECIMALS);
    const inputValue = formatRational(value, MAX_INPUT_DECIMALS).text;
    const fraction = `${resultRational.n}/${resultRational.d}`;
    const exact = formatted.exact;
    const eq = exact ? '=' : '≈';
    const precisionNote = exact
      ? `Exact result: the decimal terminates within ${MAX_OUTPUT_DECIMALS} decimal places, so nothing was rounded. Fraction: ${fraction} ${to.symbol}.`
      : `Rounded half-up (ties away from zero) to ${MAX_OUTPUT_DECIMALS} decimal places, then trailing zeros trimmed. Exact fraction: ${fraction} ${to.symbol}.`;
    const explanation = buildExplanation(category, from, to, inputValue, formatted.text, exact);
    const sentence = `${inputValue} ${from.symbol} ${eq} ${formatted.text} ${to.symbol} (${exact ? 'exact' : `rounded half-up to ${MAX_OUTPUT_DECIMALS} decimal places`}).`;
    return {
      ok: true,
      code: 'ok',
      error: '',
      category: category.id,
      categoryLabel: category.label,
      from: { id: from.id, name: from.name, symbol: from.symbol },
      to: { id: to.id, name: to.name, symbol: to.symbol },
      inputValue,
      resultText: formatted.text,
      resultRational,
      exact,
      exactFraction: fraction,
      eq,
      badge: exact ? 'Exact' : `Rounded (${MAX_OUTPUT_DECIMALS} dp)`,
      precisionLabel: exact ? 'Exact' : 'Rounded',
      precisionNote,
      formula: explanation.formula,
      worked: explanation.worked,
      factorLabel: explanation.factorLabel,
      factorText: explanation.factorText,
      definitionsLabel: explanation.definitionsLabel,
      definitionsText: explanation.definitionsText,
      sentence,
    };
  }

  // ---- Exports ----
  function buildTextExport(result) {
    if (!result || !result.ok) throw new TypeError('A valid conversion is required to build an export.');
    const lines = [
      'Unitwise conversion',
      `Category: ${result.categoryLabel}`,
      `Input: ${result.inputValue} ${result.from.symbol}`,
      `Result: ${result.resultText} ${result.to.symbol}`,
      `Precision: ${result.precisionNote}`,
      `Accurate: ${result.exact ? 'yes (exact)' : 'no (rounded half-up, ties away from zero)'}`,
      `Formula: ${result.formula}`,
      `Worked: ${result.worked}`,
      `${result.factorLabel}: ${result.factorText}`,
      `${result.definitionsLabel}: ${result.definitionsText}`,
      '',
      'Assumptions:',
      ...ASSUMPTIONS.map((line) => `- ${line}`),
      '',
    ];
    return lines.join('\n');
  }

  function buildJsonExport(result) {
    if (!result || !result.ok) throw new TypeError('A valid conversion is required to build an export.');
    const payload = {
      tool: 'Unitwise',
      schemaVersion: 1,
      category: result.category,
      categoryLabel: result.categoryLabel,
      input: { value: result.inputValue, unitId: result.from.id, unit: result.from.symbol, unitName: result.from.name },
      output: { value: result.resultText, unitId: result.to.id, unit: result.to.symbol, unitName: result.to.name },
      accurate: result.exact,
      exactFraction: { numerator: result.resultRational.n.toString(), denominator: result.resultRational.d.toString(), unit: result.to.symbol },
      precision: result.precisionNote,
      rounding: { mode: 'half-up, ties away from zero', maxDecimalPlaces: MAX_OUTPUT_DECIMALS, applied: !result.exact },
      explanation: {
        formula: result.formula,
        worked: result.worked,
        factorLabel: result.factorLabel,
        factor: result.factorText,
        definitionsLabel: result.definitionsLabel,
        definitions: result.definitionsText,
      },
      assumptions: ASSUMPTIONS,
    };
    return `${JSON.stringify(payload, null, 2)}\n`;
  }

  function buildExports(result) {
    return { text: buildTextExport(result), json: buildJsonExport(result) };
  }

  // ---- Browser UI ----
  function initializeUnitwise(doc, win) {
    const byId = (id) => doc.getElementById(id);
    const form = byId('uw-form');
    if (!form) return;
    const input = byId('uw-input');
    const fromSelect = byId('uw-from');
    const toSelect = byId('uw-to');
    const errorNote = byId('uw-error');
    const resultBox = byId('uw-result');
    const resultValue = byId('uw-result-value');
    const resultUnit = byId('uw-result-unit');
    const badge = byId('uw-badge');
    const precision = byId('uw-precision');
    const status = byId('uw-status');
    const categoryName = byId('uw-category-name');
    const categoryMeta = byId('uw-category-meta');
    const panel = byId('uw-panel');
    const tablist = doc.querySelector('[role="tablist"]');
    const tabs = tablist ? [...tablist.querySelectorAll('[role="tab"]')] : [];
    const expFormula = byId('uw-exp-formula');
    const expWorked = byId('uw-exp-worked');
    const expFactorLabel = byId('uw-exp-factor-label');
    const expFactor = byId('uw-exp-factor');
    const expDefsLabel = byId('uw-exp-defs-label');
    const expDefs = byId('uw-exp-defs');
    const exampleButton = byId('uw-example');
    const clearButton = byId('uw-clear');
    const swapButton = byId('uw-swap');
    const preview = byId('uw-export-preview');
    const copyButton = byId('uw-copy');
    const downloadButton = byId('uw-download');
    const formatFieldset = byId('uw-format');

    const state = { categoryId: 'length', format: 'text', current: null, exports: null };
    let version = 0;
    let copySequence = 0;

    function setStatus(message, stateName) {
      status.textContent = message;
      if (stateName) status.dataset.state = stateName;
      else status.removeAttribute('data-state');
    }

    function renderExportControls() {
      const isJson = state.format === 'json';
      copyButton.textContent = isJson ? 'Copy JSON' : 'Copy text';
      downloadButton.textContent = isJson ? 'Download .json' : 'Download .txt';
      const enabled = Boolean(state.current && state.exports);
      copyButton.disabled = !enabled;
      downloadButton.disabled = !enabled;
      preview.value = enabled ? state.exports[state.format] : '';
    }

    function resetExplanation() {
      expFormula.textContent = '—';
      expWorked.textContent = '—';
      expFactorLabel.textContent = 'Exact factor';
      expFactor.textContent = '—';
      expDefsLabel.textContent = 'Exact definitions';
      expDefs.textContent = '—';
    }

    function renderValid(res, statusText) {
      version += 1;
      copySequence += 1;
      state.current = res;
      state.exports = buildExports(res);
      input.removeAttribute('aria-invalid');
      input.setAttribute('aria-describedby', 'uw-limits');
      errorNote.textContent = '';
      errorNote.hidden = true;
      resultBox.dataset.state = 'valid';
      resultBox.dataset.exact = String(res.exact);
      resultValue.textContent = res.resultText;
      resultUnit.textContent = res.to.symbol;
      badge.hidden = false;
      badge.textContent = res.badge;
      badge.dataset.tone = res.exact ? 'exact' : 'rounded';
      precision.textContent = res.precisionNote;
      expFormula.textContent = res.formula;
      expWorked.textContent = res.worked;
      expFactorLabel.textContent = res.factorLabel;
      expFactor.textContent = res.factorText;
      expDefsLabel.textContent = res.definitionsLabel;
      expDefs.textContent = res.definitionsText;
      renderExportControls();
      setStatus(statusText, 'valid');
    }

    function renderInvalid(message, statusText) {
      version += 1;
      copySequence += 1;
      state.current = null;
      state.exports = null;
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', 'uw-error uw-limits');
      errorNote.textContent = message;
      errorNote.hidden = false;
      resultBox.dataset.state = 'invalid';
      delete resultBox.dataset.exact;
      resultValue.textContent = '—';
      resultUnit.textContent = '';
      badge.hidden = true;
      badge.textContent = 'Exact';
      delete badge.dataset.tone;
      precision.textContent = 'No current conversion: the value is not valid, so the previous result and export were cleared.';
      resetExplanation();
      renderExportControls();
      setStatus(statusText, 'invalid');
    }

    function readConversion() {
      return convertValue(input.value, state.categoryId, fromSelect.value, toSelect.value);
    }

    function refresh(prefix, invalidPrefix) {
      const res = readConversion();
      if (res.ok) renderValid(res, `${prefix || ''}${res.sentence}`);
      else renderInvalid(res.error, `${invalidPrefix || ''}${res.error}`);
    }

    function populateUnits(category, fromId, toId) {
      for (const select of [fromSelect, toSelect]) {
        const fragment = doc.createDocumentFragment();
        for (const unit of category.units) {
          const option = doc.createElement('option');
          option.value = unit.id;
          option.textContent = optionLabel(unit);
          fragment.append(option);
        }
        select.replaceChildren(fragment);
      }
      fromSelect.value = fromId;
      toSelect.value = toId;
    }

    function updateTabs(categoryId) {
      for (const tab of tabs) {
        const selected = tab.dataset.category === categoryId;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
      }
      if (panel) panel.setAttribute('aria-labelledby', `uw-tab-${categoryId}`);
    }

    function loadCategory(categoryId, source) {
      const category = CATEGORIES[categoryId];
      if (!category) return;
      state.categoryId = categoryId;
      populateUnits(category, category.example.from, category.example.to);
      input.value = category.example.value;
      categoryName.textContent = category.label;
      categoryMeta.textContent = category.meta;
      updateTabs(categoryId);
      const res = readConversion();
      if (!res.ok) {
        renderInvalid(res.error, res.error);
        return;
      }
      const lead = source === 'tab' ? `Category changed to ${category.label}. ` : '';
      renderValid(res, `${lead}Example loaded: ${res.sentence}`);
    }

    function activateTab(tab) {
      const categoryId = tab.dataset.category;
      if (categoryId && CATEGORIES[categoryId] && categoryId !== state.categoryId) loadCategory(categoryId, 'tab');
    }

    tablist?.addEventListener('click', (event) => {
      const tab = event.target.closest ? event.target.closest('[role="tab"]') : null;
      if (tab && tabs.includes(tab)) activateTab(tab);
    });
    tablist?.addEventListener('keydown', (event) => {
      const index = tabs.indexOf(doc.activeElement);
      if (index < 0) return;
      let next = -1;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      if (next < 0) return;
      event.preventDefault();
      tabs[next].focus();
      activateTab(tabs[next]);
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      refresh('Converted: ');
    });
    input.addEventListener('input', () => refresh('Converted: '));
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        refresh('Converted: ');
      }
    });
    fromSelect.addEventListener('change', () => refresh('Converted: '));
    toSelect.addEventListener('change', () => refresh('Converted: '));
    swapButton.addEventListener('click', () => {
      const previousFrom = fromSelect.value;
      fromSelect.value = toSelect.value;
      toSelect.value = previousFrom;
      refresh('Swapped: ');
    });
    exampleButton.addEventListener('click', () => loadCategory(state.categoryId, 'example'));
    clearButton.addEventListener('click', () => {
      input.value = '';
      refresh('Converted: ', 'Cleared. ');
      input.focus();
    });
    formatFieldset.addEventListener('change', (event) => {
      const target = event.target;
      if (!target || target.name !== 'uw-export-format' || !target.checked) return;
      state.format = target.value === 'json' ? 'json' : 'text';
      version += 1;
      copySequence += 1;
      renderExportControls();
    });

    async function copyExport() {
      if (!state.current || !state.exports) return;
      const capturedVersion = version;
      const sequence = ++copySequence;
      const format = state.format;
      const content = state.exports[format];
      const label = format === 'json' ? 'JSON' : 'plain text';
      try {
        if (!win.navigator || !win.navigator.clipboard || typeof win.navigator.clipboard.writeText !== 'function') throw new Error('Clipboard unavailable');
        await win.navigator.clipboard.writeText(content);
        if (sequence !== copySequence || capturedVersion !== version) return;
        setStatus(`Copied ${label} export to the clipboard.`, 'valid');
      } catch (error) {
        if (sequence !== copySequence || capturedVersion !== version) return;
        preview.focus();
        if (typeof preview.select === 'function') preview.select();
        setStatus('Copy is unavailable in this browser. The export is selected for manual copying.', 'info');
      }
    }

    function downloadExport() {
      if (!state.current || !state.exports) return;
      const format = state.format;
      const content = state.exports[format];
      const name = EXPORT_NAMES[format];
      const blob = new win.Blob([content], { type: EXPORT_MIME[format] });
      const url = win.URL.createObjectURL(blob);
      const link = doc.createElement('a');
      link.href = url;
      link.download = name;
      link.rel = 'noopener';
      doc.body.append(link);
      link.click();
      link.remove();
      win.setTimeout(() => win.URL.revokeObjectURL(url), REVOKE_DELAY_MS);
      setStatus(`Download started: ${name}.`, 'valid');
    }

    copyButton.addEventListener('click', () => { copyExport(); });
    downloadButton.addEventListener('click', () => downloadExport());

    loadCategory('length', 'init');
  }

  return {
    MAX_INPUT_CHARS,
    MAX_WHOLE_DIGITS,
    MAX_INPUT_DECIMALS,
    MAX_OUTPUT_DECIMALS,
    EXPORT_NAMES,
    EXPORT_MIME,
    ASSUMPTIONS,
    CATEGORIES,
    CATEGORY_ORDER,
    rat,
    formatRational,
    formatRatio,
    optionLabel,
    convertValue,
    buildTextExport,
    buildJsonExport,
    buildExports,
    initializeUnitwise,
  };
});
