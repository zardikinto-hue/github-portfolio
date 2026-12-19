const TXT_DEFAULT = `Unitwise conversion
Category: Length
Input: 12 in
Result: 30.48 cm
Precision: Exact result: the decimal terminates within 12 decimal places, so nothing was rounded. Fraction: 762/25 cm.
Accurate: yes (exact)
Formula: result (cm) = value (in) × 0.0254 ÷ 0.01
Worked: 12 × 0.0254 ÷ 0.01 = 30.48 cm
Exact factor: 1 in = 2.54 cm exactly.
Exact definitions: 1 in = 0.0254 m; 1 cm = 0.01 m.

Assumptions:
- Exact arithmetic uses BigInt fractions (integers), never binary floating point.
- A result is shown as exact only when its decimal terminates within 12 decimal places; otherwise it is rounded half-up (ties away from zero) to at most 12 decimal places, with trailing zeros trimmed, and the exact fraction is kept.
- Length, mass, area, volume and speed accept zero and positive values only; negative inputs are rejected for these quantities.
- Temperature is affine and accepts negative values down to absolute zero: 0 K = -273.15 °C = -459.67 °F; values below absolute zero are rejected.
- Length: 1 in = 25.4 mm, 1 ft = 12 in, 1 yd = 3 ft, 1 mi = 1760 yd (all exact).
- Mass: 1 lb = 0.45359237 kg and 1 oz = 1/16 lb (exact). Area: 1 acre = 43560 ft² and 1 ha = 10000 m² (exact).
- Volume uses US liquid measures: 1 US gallon = 231 in³ = 473176473/125000000 L, 1 US fl oz = 1/128 US gallon, 1 tbsp = 1/2 US fl oz, 1 tsp = 1/3 US tbsp, 1 US cup = 8 US fl oz (all exact).
- Speed: 1 mph = 1.609344 km/h and 1 knot (kn) = 1.852 km/h (exact). Temperature scales: K = °C + 273.15 and K = (°F + 459.67) × 5/9.
- Input: signed decimals only, up to 15 digits before the decimal point, 12 decimal places and 32 characters; blanks, fractions, exponents, commas, Infinity and NaN are rejected.
- Runs offline in this browser tab; no network, storage, accounts or automatic saving.
`;
const JSON_DEFAULT = `{
  "tool": "Unitwise",
  "schemaVersion": 1,
  "category": "length",
  "categoryLabel": "Length",
  "input": {
    "value": "12",
    "unitId": "in",
    "unit": "in",
    "unitName": "Inch"
  },
  "output": {
    "value": "30.48",
    "unitId": "cm",
    "unit": "cm",
    "unitName": "Centimeter"
  },
  "accurate": true,
  "exactFraction": {
    "numerator": "762",
    "denominator": "25",
    "unit": "cm"
  },
  "precision": "Exact result: the decimal terminates within 12 decimal places, so nothing was rounded. Fraction: 762/25 cm.",
  "rounding": {
    "mode": "half-up, ties away from zero",
    "maxDecimalPlaces": 12,
    "applied": false
  },
  "explanation": {
    "formula": "result (cm) = value (in) × 0.0254 ÷ 0.01",
    "worked": "12 × 0.0254 ÷ 0.01 = 30.48 cm",
    "factorLabel": "Exact factor",
    "factor": "1 in = 2.54 cm exactly.",
    "definitionsLabel": "Exact definitions",
    "definitions": "1 in = 0.0254 m; 1 cm = 0.01 m."
  },
  "assumptions": [
    "Exact arithmetic uses BigInt fractions (integers), never binary floating point.",
    "A result is shown as exact only when its decimal terminates within 12 decimal places; otherwise it is rounded half-up (ties away from zero) to at most 12 decimal places, with trailing zeros trimmed, and the exact fraction is kept.",
    "Length, mass, area, volume and speed accept zero and positive values only; negative inputs are rejected for these quantities.",
    "Temperature is affine and accepts negative values down to absolute zero: 0 K = -273.15 °C = -459.67 °F; values below absolute zero are rejected.",
    "Length: 1 in = 25.4 mm, 1 ft = 12 in, 1 yd = 3 ft, 1 mi = 1760 yd (all exact).",
    "Mass: 1 lb = 0.45359237 kg and 1 oz = 1/16 lb (exact). Area: 1 acre = 43560 ft² and 1 ha = 10000 m² (exact).",
    "Volume uses US liquid measures: 1 US gallon = 231 in³ = 473176473/125000000 L, 1 US fl oz = 1/128 US gallon, 1 tbsp = 1/2 US fl oz, 1 tsp = 1/3 US tbsp, 1 US cup = 8 US fl oz (all exact).",
    "Speed: 1 mph = 1.609344 km/h and 1 knot (kn) = 1.852 km/h (exact). Temperature scales: K = °C + 273.15 and K = (°F + 459.67) × 5/9.",
    "Input: signed decimals only, up to 15 digits before the decimal point, 12 decimal places and 32 characters; blanks, fractions, exponents, commas, Infinity and NaN are rejected.",
    "Runs offline in this browser tab; no network, storage, accounts or automatic saving."
  ]
}
`;
const ROUNDED_HEAD = [
  'Unitwise conversion',
  'Category: Length',
  'Input: 1 m',
  'Result: 3.280839' + '895013 ft',
  'Precision: Rounded half-up (ties away from zero) to 12 decimal places, then trailing zeros trimmed. Exact fraction: 1250/381 ft.',
  'Accurate: no (rounded half-up, ties away from zero)',
  'Formula: result (ft) = value (m) × 1 ÷ 0.3048',
  'Worked: 1 × 1 ÷ 0.3048 ≈ 3.280839' + '895013 ft',
  'Exact factor: 1 m = 1250/381 ft exactly (a repeating decimal, so the fraction is shown).',
  'Exact definitions: 1 m = 1 m; 1 ft = 0.3048 m.',
].join('\n');
const FORMAT_ERROR = 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.';
const NEGATIVE_ERROR = 'Length cannot be negative: enter zero or a positive value. Negative values are accepted only for temperature, where absolute zero is the lower bound.';
const ABSOLUTE_ZERO_ERROR = 'Temperature cannot be below absolute zero (0 K = -273.15 °C = -459.67 °F).';

export default async function unitwise(page, { check, wait } = {}) {
  const verify = check ?? ((ok, label) => { if (!ok) throw new Error(label); });
  const settle = wait ?? ((target, fn, ...args) => target.waitForFunction(fn, { polling: 50, timeout: 3500 }, ...args));

  // Native selection + real typing replaces the value without Control+A.
  const replace = async (selector, text) => {
    await page.$eval(selector, (node) => { node.focus(); node.select(); });
    if (text === '') await page.keyboard.press('Backspace');
    else await page.keyboard.type(text);
  };
  const setInput = async (value) => page.$eval('#uw-input', (node, next) => { node.value = next; node.dispatchEvent(new Event('input', { bubbles: true })); }, value);
  const expectText = async (selector, expected, label) => verify(await page.$eval(selector, (node, value) => node.textContent === value, expected), label);
  const expectValue = async (selector, expected, label) => verify(await page.$eval(selector, (node, value) => node.value === value, expected), label);
  const expectDisabled = async (selector, expected, label) => verify(await page.$eval(selector, (node, value) => node.disabled === value, expected), label);
  const waitStatus = (expected) => settle(page, (value) => {
    const node = document.querySelector('#uw-status');
    return !!node && node.textContent === value;
  }, expected);
  const waitInvalid = (fragment) => settle(page, (value) => {
    const node = document.querySelector('#uw-status');
    return !!node && node.dataset.state === 'invalid' && node.textContent.includes(value);
  }, fragment);
  const cleanInput = async (label) => verify(await page.$eval('#uw-input', (node) => node.getAttribute('aria-invalid') === null && node.getAttribute('aria-describedby') === 'uw-limits' && document.querySelector('#uw-limits').textContent.startsWith('Signed decimals only') && document.querySelector('#uw-error').hidden === true && document.querySelector('#uw-error').textContent === ''), label);
  const expectOptions = async (select, values, labels, label) => verify(JSON.stringify(await page.$$eval(`${select} option`, (options) => options.map((option) => option.value))) === JSON.stringify(values) && JSON.stringify(await page.$$eval(`${select} option`, (options) => options.map((option) => option.textContent))) === JSON.stringify(labels), label);

  // ---- Static frame, default example and exact export preview ----
  verify(await page.$eval('#page-title', (node) => node.textContent === 'Unitwise' && node.tagName === 'H1'), 'unitwise-title');
  verify(await page.$eval('html', (node) => node.lang === 'en'), 'unitwise-lang');
  verify(await page.$eval('link[rel="icon"]', (node) => node.getAttribute('href') === 'favicon.svg'), 'unitwise-favicon');
  verify(await page.$eval('meta[name="description"]', (node) => (node.content || '').length > 60), 'unitwise-description');
  verify(await page.$eval('header nav', (node) => [...node.querySelectorAll('a')].map((link) => link.getAttribute('href')).join(',') === 'index.html,tools.html,tools-ru.html'), 'unitwise-local-nav');
  verify(await page.$eval('.skip-link', (node) => node.getAttribute('href') === '#main'), 'unitwise-skip-link');
  verify(await page.evaluate(() => {
    const tabs = [...document.querySelectorAll('[role="tab"]')];
    const panel = document.querySelector('#uw-panel');
    const status = document.querySelector('#uw-status');
    return tabs.length === 6 &&
      JSON.stringify(tabs.map((tab) => tab.dataset.category)) === JSON.stringify(['length', 'mass', 'temperature', 'area', 'volume', 'speed']) &&
      tabs.every((tab) => tab.getAttribute('aria-controls') === 'uw-panel' && document.getElementById(tab.id) === tab) &&
      tabs[0].getAttribute('aria-selected') === 'true' && tabs[0].tabIndex === 0 &&
      tabs.slice(1).every((tab) => tab.getAttribute('aria-selected') === 'false' && tab.tabIndex === -1) &&
      document.querySelector('[role="tablist"]').getAttribute('aria-label') === 'Unit category' &&
      panel.getAttribute('role') === 'tabpanel' && panel.getAttribute('aria-labelledby') === 'uw-tab-length' &&
      status.getAttribute('role') === 'status' && status.getAttribute('aria-live') === 'polite' &&
      document.querySelector('label[for="uw-input"]').textContent === 'Value' &&
      document.querySelector('label[for="uw-from"]').textContent === 'From unit' &&
      document.querySelector('label[for="uw-to"]').textContent === 'To unit' &&
      document.querySelector('#uw-input').getAttribute('aria-describedby') === 'uw-limits' &&
      document.querySelector('#uw-limits').textContent.startsWith('Signed decimals only') &&
      document.querySelector('label[for="uw-export-preview"]').textContent === 'Export preview' &&
      document.querySelector('#uw-format legend').textContent === 'Export format';
  }), 'unitwise-static-aria-and-labels');
  verify(await page.$$eval('#uw-explanation > *', (rows) => rows.length === 4 && rows.every((row) => [...row.children].map((child) => child.tagName).join(',') === 'DT,DD')), 'unitwise-explanation-dl-shape');

  await expectValue('#uw-input', '12', 'unitwise-default-input');
  await expectValue('#uw-from', 'in', 'unitwise-default-from');
  await expectValue('#uw-to', 'cm', 'unitwise-default-to');
  await expectText('#uw-status', 'Example loaded: 12 in = 30.48 cm (exact).', 'unitwise-default-status');
  verify(await page.$eval('#uw-status', (node) => node.dataset.state === 'valid'), 'unitwise-default-status-state');
  await expectText('#uw-result-value', '30.48', 'unitwise-default-result');
  await expectText('#uw-result-unit', 'cm', 'unitwise-default-unit');
  await expectText('#uw-badge', 'Exact', 'unitwise-default-badge');
  verify(await page.$eval('#uw-result', (node) => node.dataset.state === 'valid' && node.dataset.exact === 'true' && document.querySelector('#uw-badge').hidden === false), 'unitwise-default-result-state');
  await expectText('#uw-precision', 'Exact result: the decimal terminates within 12 decimal places, so nothing was rounded. Fraction: 762/25 cm.', 'unitwise-default-precision');
  await expectText('#uw-exp-formula', 'result (cm) = value (in) × 0.0254 ÷ 0.01', 'unitwise-default-formula');
  await expectText('#uw-exp-worked', '12 × 0.0254 ÷ 0.01 = 30.48 cm', 'unitwise-default-worked');
  await expectText('#uw-exp-factor-label', 'Exact factor', 'unitwise-default-factor-label');
  await expectText('#uw-exp-factor', '1 in = 2.54 cm exactly.', 'unitwise-default-factor');
  await expectText('#uw-exp-defs-label', 'Exact definitions', 'unitwise-default-defs-label');
  await expectText('#uw-exp-defs', '1 in = 0.0254 m; 1 cm = 0.01 m.', 'unitwise-default-defs');
  await expectText('#uw-category-name', 'Length', 'unitwise-default-category-name');
  await expectText('#uw-category-meta', '8 units · exact factors to the meter (m)', 'unitwise-default-category-meta');
  await cleanInput('unitwise-default-input-clean');
  await expectDisabled('#uw-copy', false, 'unitwise-default-copy-enabled');
  await expectDisabled('#uw-download', false, 'unitwise-default-download-enabled');
  await expectText('#uw-copy', 'Copy text', 'unitwise-default-copy-label');
  await expectText('#uw-download', 'Download .txt', 'unitwise-default-download-label');
  verify(await page.$eval('#uw-export-preview', (node, expected) => node.value === expected && node.readOnly, TXT_DEFAULT), 'unitwise-default-preview-text');
  verify(await page.$eval('input[name="uw-export-format"][value="text"]', (node) => node.checked && !document.querySelector('input[name="uw-export-format"][value="json"]').checked), 'unitwise-default-format-text');

  // ---- Live edits, select changes, swap and rounded precision ----
  await page.select('#uw-from', 'm');
  await waitStatus('Converted: 12 m = 1200 cm (exact).');
  await expectText('#uw-result-value', '1200', 'unitwise-from-change-result');
  await page.select('#uw-to', 'ft');
  await waitStatus('Converted: 12 m ≈ 39.3700' + '78740157 ft (rounded half-up to 12 decimal places).');
  await expectText('#uw-result-value', '39.3700' + '78740157', 'unitwise-to-change-result');
  await expectText('#uw-result-unit', 'ft', 'unitwise-to-change-unit');
  await expectText('#uw-badge', 'Rounded (12 dp)', 'unitwise-to-change-badge');
  verify(await page.$eval('#uw-result', (node) => node.dataset.exact === 'false' && document.querySelector('#uw-badge').dataset.tone === 'rounded'), 'unitwise-to-change-state');

  await replace('#uw-input', '1');
  await waitStatus('Converted: 1 m ≈ 3.28083' + '9895013 ft (rounded half-up to 12 decimal places).');
  await expectValue('#uw-input', '1', 'unitwise-edit-input');
  await expectText('#uw-result-value', '3.28083' + '9895013', 'unitwise-rounded-result');
  await expectText('#uw-badge', 'Rounded (12 dp)', 'unitwise-rounded-badge');
  await expectText('#uw-precision', 'Rounded half-up (ties away from zero) to 12 decimal places, then trailing zeros trimmed. Exact fraction: 1250/381 ft.', 'unitwise-rounded-precision');
  await expectText('#uw-exp-formula', 'result (ft) = value (m) × 1 ÷ 0.3048', 'unitwise-rounded-formula');
  await expectText('#uw-exp-worked', '1 × 1 ÷ 0.3048 ≈ 3.28083' + '9895013 ft', 'unitwise-rounded-worked');
  await expectText('#uw-exp-factor', '1 m = 1250/381 ft exactly (a repeating decimal, so the fraction is shown).', 'unitwise-rounded-factor');
  verify(await page.$eval('#uw-export-preview', (node, expected) => node.value.startsWith(expected) && node.value.endsWith('- Runs offline in this browser tab; no network, storage, accounts or automatic saving.\n'), ROUNDED_HEAD), 'unitwise-rounded-preview-updated');
  await cleanInput('unitwise-rounded-input-clean');

  // Swap keeps the typed value and reverses the units.
  await page.click('#uw-swap');
  await waitStatus('Swapped: 1 ft = 0.3048 m (exact).');
  await expectValue('#uw-from', 'ft', 'unitwise-swap-from');
  await expectValue('#uw-to', 'm', 'unitwise-swap-to');
  await expectValue('#uw-input', '1', 'unitwise-swap-keeps-input');
  await expectText('#uw-result-value', '0.3048', 'unitwise-swap-result');
  await expectText('#uw-result-unit', 'm', 'unitwise-swap-unit');
  await expectText('#uw-badge', 'Exact', 'unitwise-swap-badge');
  await expectText('#uw-precision', 'Exact result: the decimal terminates within 12 decimal places, so nothing was rounded. Fraction: 381/1250 m.', 'unitwise-swap-precision');
  verify(await page.$eval('#uw-export-preview', (node) => node.value.startsWith('Unitwise conversion\nCategory: Length\nInput: 1 ft\nResult: 0.3048 m\n')), 'unitwise-swap-preview-updated');
  await page.click('#uw-swap');
  await waitStatus('Swapped: 1 m ≈ 3.28083' + '9895013 ft (rounded half-up to 12 decimal places).');
  await expectValue('#uw-from', 'm', 'unitwise-swap-back-from');
  await expectValue('#uw-to', 'ft', 'unitwise-swap-back-to');
  await expectText('#uw-result-value', '3.28083' + '9895013', 'unitwise-swap-back-result');

  // Negative length is rejected: result, explanation and exports are cleared, and only the input is flagged.
  await replace('#uw-input', '-5');
  await waitInvalid(NEGATIVE_ERROR);
  await expectText('#uw-status', NEGATIVE_ERROR, 'unitwise-negative-status');
  verify(await page.evaluate((expected) => {
    const input = document.querySelector('#uw-input');
    const error = document.querySelector('#uw-error');
    return input.getAttribute('aria-invalid') === 'true' && input.getAttribute('aria-describedby') === 'uw-error uw-limits' &&
      error.hidden === false && error.textContent === expected && error.id === 'uw-error' &&
      document.querySelectorAll('[aria-invalid="true"]').length === 1 && document.querySelectorAll('[aria-describedby]').length === 1;
  }, NEGATIVE_ERROR), 'unitwise-negative-field-aria');
  verify(await page.evaluate(() => {
    const badge = document.querySelector('#uw-badge');
    const result = document.querySelector('#uw-result');
    return document.querySelector('#uw-result-value').textContent === '—' && document.querySelector('#uw-result-unit').textContent === '' &&
      badge.hidden === true && result.dataset.state === 'invalid' && result.dataset.exact === undefined &&
      document.querySelector('#uw-precision').textContent === 'No current conversion: the value is not valid, so the previous result and export were cleared.' &&
      ['#uw-exp-formula', '#uw-exp-worked', '#uw-exp-factor', '#uw-exp-defs'].every((selector) => document.querySelector(selector).textContent === '—') &&
      document.querySelector('#uw-exp-factor-label').textContent === 'Exact factor' && document.querySelector('#uw-exp-defs-label').textContent === 'Exact definitions' &&
      document.querySelector('#uw-copy').disabled && document.querySelector('#uw-download').disabled && document.querySelector('#uw-export-preview').value === '';
  }), 'unitwise-negative-cleared');
  await expectText('#uw-copy', 'Copy text', 'unitwise-negative-copy-label');
  await expectText('#uw-download', 'Download .txt', 'unitwise-negative-download-label');

  // Fixing the value to zero restores a fresh exact result.
  await replace('#uw-input', '0');
  await waitStatus('Converted: 0 m = 0 ft (exact).');
  await expectText('#uw-result-value', '0', 'unitwise-zero-result');
  await expectText('#uw-result-unit', 'ft', 'unitwise-zero-unit');
  await expectText('#uw-badge', 'Exact', 'unitwise-zero-badge');
  await expectText('#uw-precision', 'Exact result: the decimal terminates within 12 decimal places, so nothing was rounded. Fraction: 0/1 ft.', 'unitwise-zero-precision');
  await cleanInput('unitwise-zero-input-clean');
  await expectDisabled('#uw-copy', false, 'unitwise-zero-copy-enabled');
  await expectDisabled('#uw-download', false, 'unitwise-zero-download-enabled');
  verify(await page.$eval('#uw-export-preview', (node) => node.value.includes('Input: 0 m\nResult: 0 ft\n') && node.value.includes('Worked: 0 × 1 ÷ 0.3048 = 0 ft\n')), 'unitwise-zero-preview');

  // Clear empties the input, flags it, disables exports and moves focus to the field.
  await page.click('#uw-clear');
  await waitStatus('Cleared. Enter a value to convert.');
  await expectValue('#uw-input', '', 'unitwise-clear-input');
  verify(await page.$eval('#uw-input', (node) => node === document.activeElement && node.getAttribute('aria-invalid') === 'true' && node.getAttribute('aria-describedby') === 'uw-error uw-limits'), 'unitwise-clear-focus-and-aria');
  verify(await page.$eval('#uw-error', (node) => node.hidden === false && node.textContent === 'Enter a value to convert.'), 'unitwise-clear-error-note');
  verify(await page.$eval('#uw-status', (node) => node.dataset.state === 'invalid'), 'unitwise-clear-status-state');
  verify(await page.$eval('#uw-copy', (node) => node.disabled) && await page.$eval('#uw-download', (node) => node.disabled) && await page.$eval('#uw-export-preview', (node) => node.value === ''), 'unitwise-clear-disables-exports');
  verify(await page.$eval('#uw-result-value', (node) => node.textContent === '—'), 'unitwise-clear-result');
  // Swapping while blank still swaps the units and stays invalid.
  await page.click('#uw-swap');
  await settle(page, () => document.querySelector('#uw-from').value === 'ft' && document.querySelector('#uw-to').value === 'm');
  await expectText('#uw-status', 'Enter a value to convert.', 'unitwise-blank-swap-status');
  verify(await page.$eval('#uw-input', (node) => node.getAttribute('aria-invalid') === 'true' && node.value === '' && document.querySelector('#uw-result-value').textContent === '—'), 'unitwise-blank-swap-state');
  // Load example restores the category's canonical pair and value and clears the error.
  await page.click('#uw-example');
  await waitStatus('Example loaded: 12 in = 30.48 cm (exact).');
  await expectValue('#uw-from', 'in', 'unitwise-example-from');
  await expectValue('#uw-to', 'cm', 'unitwise-example-to');
  await expectValue('#uw-input', '12', 'unitwise-example-input');
  await cleanInput('unitwise-example-input-clean');
  await expectDisabled('#uw-copy', false, 'unitwise-example-copy-enabled');
  verify(await page.$eval('#uw-export-preview', (node, expected) => node.value === expected, TXT_DEFAULT), 'unitwise-example-preview-restored');

  // ---- Category tabs: real clicks change units, example, formula and status ----
  const clickTab = async (category, label, statusText) => {
    await page.click(`#uw-tab-${category}`);
    await waitStatus(statusText);
    verify(await page.evaluate((id) => {
      const tabs = [...document.querySelectorAll('[role="tab"]')];
      const active = document.querySelector(`#uw-tab-${id}`);
      return tabs.every((tab) => tab.getAttribute('aria-selected') === String(tab === active) && tab.tabIndex === (tab === active ? 0 : -1)) &&
        document.querySelector('#uw-panel').getAttribute('aria-labelledby') === active.id;
    }, category), `${label}-tab-state`);
  };

  await clickTab('mass', 'unitwise-mass', 'Category changed to Mass. Example loaded: 1 lb = 0.45359237 kg (exact).');
  await expectText('#uw-category-name', 'Mass', 'unitwise-mass-name');
  await expectText('#uw-category-meta', '5 units · exact factors to the kilogram (kg)', 'unitwise-mass-meta');
  await expectValue('#uw-from', 'lb', 'unitwise-mass-from');
  await expectValue('#uw-to', 'kg', 'unitwise-mass-to');
  await expectValue('#uw-input', '1', 'unitwise-mass-input');
  await expectText('#uw-result-value', '0.45359237', 'unitwise-mass-result');
  await expectText('#uw-result-unit', 'kg', 'unitwise-mass-unit');
  await expectText('#uw-badge', 'Exact', 'unitwise-mass-badge');
  await expectOptions('#uw-from', ['mg', 'g', 'kg', 'oz', 'lb'], ['Milligram (mg)', 'Gram (g)', 'Kilogram (kg)', 'Ounce (oz)', 'Pound (lb)'], 'unitwise-mass-options');
  await expectText('#uw-exp-formula', 'result (kg) = value (lb) × 0.45359237 ÷ 1', 'unitwise-mass-formula');
  await expectText('#uw-exp-worked', '1 × 0.45359237 ÷ 1 = 0.45359237 kg', 'unitwise-mass-worked');
  await expectText('#uw-exp-factor', '1 lb = 0.45359237 kg exactly.', 'unitwise-mass-factor');
  await expectText('#uw-exp-defs', '1 lb = 0.45359237 kg; 1 kg = 1 kg.', 'unitwise-mass-defs');
  verify(await page.$eval('#uw-export-preview', (node) => node.value.startsWith('Unitwise conversion\nCategory: Mass\nInput: 1 lb\nResult: 0.45359237 kg\n')), 'unitwise-mass-preview');
  await cleanInput('unitwise-mass-input-clean');

  await clickTab('area', 'unitwise-area', 'Category changed to Area. Example loaded: 1 acre = 4046.8' + '564224 m² (exact).');
  await expectText('#uw-category-name', 'Area', 'unitwise-area-name');
  await expectText('#uw-category-meta', '5 units · exact factors to the square meter (m²)', 'unitwise-area-meta');
  await expectValue('#uw-from', 'acre', 'unitwise-area-from');
  await expectValue('#uw-to', 'm2', 'unitwise-area-to');
  await expectText('#uw-result-value', '4046.8' + '564224', 'unitwise-area-result');
  await expectText('#uw-result-unit', 'm²', 'unitwise-area-unit');
  await expectOptions('#uw-to', ['m2', 'km2', 'ft2', 'acre', 'ha'], ['Square meter (m²)', 'Square kilometer (km²)', 'Square foot (ft²)', 'Acre', 'Hectare (ha)'], 'unitwise-area-options');
  await expectText('#uw-exp-formula', 'result (m²) = value (acre) × 4046.8' + '564224 ÷ 1', 'unitwise-area-formula');
  await expectText('#uw-exp-worked', '1 × 4046.8' + '564224 ÷ 1 = 4046.8' + '564224 m²', 'unitwise-area-worked');
  await expectText('#uw-exp-factor', '1 acre = 4046.8' + '564224 m² exactly.', 'unitwise-area-factor');
  await expectText('#uw-exp-defs', '1 acre = 4046.8' + '564224 m²; 1 m² = 1 m².', 'unitwise-area-defs');

  await clickTab('volume', 'unitwise-volume', 'Category changed to Volume. Example loaded: 1 US gal = 3.785' + '411784 L (exact).');
  await expectText('#uw-category-name', 'Volume', 'unitwise-volume-name');
  await expectText('#uw-category-meta', '8 units · US liquid measures, exact factors to the liter (L)', 'unitwise-volume-meta');
  await expectValue('#uw-from', 'gal', 'unitwise-volume-from');
  await expectValue('#uw-to', 'l', 'unitwise-volume-to');
  await expectText('#uw-result-value', '3.785' + '411784', 'unitwise-volume-result');
  await expectText('#uw-result-unit', 'L', 'unitwise-volume-unit');
  await expectOptions('#uw-from', ['ml', 'l', 'cm3', 'tsp', 'tbsp', 'cup', 'floz', 'gal'], ['Milliliter (mL)', 'Liter (L)', 'Cubic centimeter (cm³)', 'US teaspoon (tsp)', 'US tablespoon (tbsp)', 'US cup (cup)', 'US fluid ounce (US fl oz)', 'US gallon (US gal)'], 'unitwise-volume-options');
  await expectText('#uw-exp-formula', 'result (L) = value (US gal) × 3.785' + '411784 ÷ 1', 'unitwise-volume-formula');
  await expectText('#uw-exp-factor', '1 US gal = 3.785' + '411784 L exactly.', 'unitwise-volume-factor');
  await page.select('#uw-from', 'tsp');
  await page.select('#uw-to', 'ml');
  await replace('#uw-input', '0.01');
  await waitStatus('Converted: 0.01 tsp ≈ 0.04928' + '9215938 mL (rounded half-up to 12 decimal places).');
  await expectText('#uw-result-value', '0.04928' + '9215938', 'unitwise-tie-result');
  await expectText('#uw-result-unit', 'mL', 'unitwise-tie-unit');
  await expectText('#uw-badge', 'Rounded (12 dp)', 'unitwise-tie-badge');
  await expectText('#uw-precision', 'Rounded half-up (ties away from zero) to 12 decimal places, then trailing zeros trimmed. Exact fraction: 157725491/3200000000 mL.', 'unitwise-tie-precision');
  await expectText('#uw-exp-worked', '0.01 × 0.004928' + '92159375 ÷ 0.001 ≈ 0.04928' + '9215938 mL', 'unitwise-tie-worked');
  verify(await page.$eval('#uw-result', (node) => node.dataset.exact === 'false' && document.querySelector('#uw-badge').dataset.tone === 'rounded'), 'unitwise-tie-state');
  verify(await page.$eval('#uw-export-preview', (node) => node.value.includes('Result: 0.04928' + '9215938 mL\n') && node.value.includes('Accurate: no (rounded half-up, ties away from zero)\n')), 'unitwise-tie-preview');

  await clickTab('speed', 'unitwise-speed', 'Category changed to Speed. Example loaded: 1 kn = 1.852 km/h (exact).');
  await expectText('#uw-category-name', 'Speed', 'unitwise-speed-name');
  await expectText('#uw-category-meta', '4 units · exact factors to the meter per second (m/s)', 'unitwise-speed-meta');
  await expectValue('#uw-from', 'knot', 'unitwise-speed-from');
  await expectValue('#uw-to', 'kph', 'unitwise-speed-to');
  await expectText('#uw-result-value', '1.852', 'unitwise-speed-result');
  await expectText('#uw-result-unit', 'km/h', 'unitwise-speed-unit');
  await expectText('#uw-badge', 'Exact', 'unitwise-speed-badge');
  await expectOptions('#uw-from', ['mps', 'kph', 'mph', 'knot'], ['Meter per second (m/s)', 'Kilometer per hour (km/h)', 'Mile per hour (mph)', 'Knot (kn)'], 'unitwise-speed-options');
  await expectText('#uw-exp-formula', 'result (km/h) = value (kn) × 463/900 ÷ 5/18', 'unitwise-speed-formula');
  await expectText('#uw-exp-worked', '1 × 463/900 ÷ 5/18 = 1.852 km/h', 'unitwise-speed-worked');
  await expectText('#uw-exp-factor', '1 kn = 1.852 km/h exactly.', 'unitwise-speed-factor');
  await expectText('#uw-exp-defs', '1 kn = 463/900 m/s; 1 km/h = 5/18 m/s.', 'unitwise-speed-defs');
  await page.select('#uw-from', 'kph');
  await page.select('#uw-to', 'mph');
  await replace('#uw-input', '100');
  await waitStatus('Converted: 100 km/h ≈ 62.1371' + '19223733 mph (rounded half-up to 12 decimal places).');
  await expectText('#uw-result-value', '62.1371' + '19223733', 'unitwise-speed-rounded-result');
  await expectText('#uw-badge', 'Rounded (12 dp)', 'unitwise-speed-rounded-badge');
  await expectText('#uw-exp-factor', '1 km/h = 15625/25146 mph exactly (a repeating decimal, so the fraction is shown).', 'unitwise-speed-rounded-factor');
  await cleanInput('unitwise-speed-input-clean');

  await clickTab('temperature', 'unitwise-temperature', 'Category changed to Temperature. Example loaded: 100 °C = 212 °F (exact).');
  await expectText('#uw-category-name', 'Temperature', 'unitwise-temperature-name');
  await expectText('#uw-category-meta', '3 scales · exact affine formulas, absolute zero at 0 K', 'unitwise-temperature-meta');
  await expectValue('#uw-from', 'c', 'unitwise-temperature-from');
  await expectValue('#uw-to', 'f', 'unitwise-temperature-to');
  await expectValue('#uw-input', '100', 'unitwise-temperature-input');
  await expectText('#uw-result-value', '212', 'unitwise-temperature-result');
  await expectText('#uw-result-unit', '°F', 'unitwise-temperature-unit');
  await expectText('#uw-badge', 'Exact', 'unitwise-temperature-badge');
  await expectOptions('#uw-from', ['c', 'f', 'k'], ['Degree Celsius (°C)', 'Degree Fahrenheit (°F)', 'Kelvin (K)'], 'unitwise-temperature-options');
  await expectText('#uw-exp-formula', '°F = °C × 1.8 + 32', 'unitwise-temperature-formula');
  await expectText('#uw-exp-worked', '100 × 1.8 + 32 = 212 °F', 'unitwise-temperature-worked');
  await expectText('#uw-exp-factor-label', 'Exact scales', 'unitwise-temperature-factor-label');
  await expectText('#uw-exp-factor', 'K = °C + 273.15; K = (°F + 459.67) × 5/9. Both definitions are exact.', 'unitwise-temperature-factor');
  await expectText('#uw-exp-defs-label', 'Reference points', 'unitwise-temperature-defs-label');
  await expectText('#uw-exp-defs', '0 K = -273.15 °C = -459.67 °F (absolute zero); 0 °C = 32 °F = 273.15 K; 100 °C = 212 °F = 373.15 K.', 'unitwise-temperature-defs');
  verify(await page.$eval('#uw-export-preview', (node) => node.value.startsWith('Unitwise conversion\nCategory: Temperature\nInput: 100 °C\nResult: 212 °F\n') && node.value.includes('Exact scales: K = °C + 273.15; K = (°F + 459.67) × 5/9. Both definitions are exact.\n')), 'unitwise-temperature-preview');

  // Below absolute zero is rejected and clears the export.
  await replace('#uw-input', '-273.16');
  await waitInvalid(ABSOLUTE_ZERO_ERROR);
  await expectText('#uw-status', ABSOLUTE_ZERO_ERROR, 'unitwise-absolute-zero-status');
  verify(await page.evaluate((expected) => {
    const input = document.querySelector('#uw-input');
    return input.getAttribute('aria-invalid') === 'true' && input.getAttribute('aria-describedby') === 'uw-error uw-limits' &&
      document.querySelector('#uw-error').textContent === expected && !document.querySelector('#uw-error').hidden &&
      document.querySelector('#uw-result-value').textContent === '—' && document.querySelector('#uw-result-unit').textContent === '' &&
      document.querySelector('#uw-badge').hidden === true && document.querySelector('#uw-copy').disabled && document.querySelector('#uw-download').disabled &&
      document.querySelector('#uw-export-preview').value === '' && document.querySelector('#uw-exp-formula').textContent === '—' &&
      document.querySelector('#uw-exp-factor-label').textContent === 'Exact factor' && document.querySelector('#uw-exp-defs-label').textContent === 'Exact definitions';
  }, ABSOLUTE_ZERO_ERROR), 'unitwise-absolute-zero-cleared');

  await page.select('#uw-to', 'k');
  await replace('#uw-input', '-273.15');
  await waitStatus('Converted: -273.15 °C = 0 K (exact).');
  await expectText('#uw-result-value', '0', 'unitwise-absolute-zero-result');
  await expectText('#uw-result-unit', 'K', 'unitwise-absolute-zero-unit');
  await expectText('#uw-badge', 'Exact', 'unitwise-absolute-zero-badge');
  await expectText('#uw-precision', 'Exact result: the decimal terminates within 12 decimal places, so nothing was rounded. Fraction: 0/1 K.', 'unitwise-absolute-zero-precision');
  await cleanInput('unitwise-absolute-zero-input-clean');

  await page.select('#uw-from', 'f');
  await page.select('#uw-to', 'c');
  await replace('#uw-input', '-40');
  await waitStatus('Converted: -40 °F = -40 °C (exact).');
  await expectText('#uw-result-value', '-40', 'unitwise-minus-forty-result');
  await expectText('#uw-result-unit', '°C', 'unitwise-minus-forty-unit');
  await expectText('#uw-exp-formula', '°C = °F × 5/9 - 160/9', 'unitwise-minus-forty-formula');
  await expectText('#uw-exp-worked', '-40 × 5/9 - 160/9 = -40 °C', 'unitwise-minus-forty-worked');
  await cleanInput('unitwise-minus-forty-input-clean');

  await replace('#uw-input', '100');
  await waitStatus('Converted: 100 °F ≈ 37.7777' + '77777778 °C (rounded half-up to 12 decimal places).');
  await expectText('#uw-result-value', '37.7777' + '77777778', 'unitwise-f-to-c-rounded-result');
  await expectText('#uw-badge', 'Rounded (12 dp)', 'unitwise-f-to-c-rounded-badge');
  await expectText('#uw-precision', 'Rounded half-up (ties away from zero) to 12 decimal places, then trailing zeros trimmed. Exact fraction: 340/9 °C.', 'unitwise-f-to-c-rounded-precision');
  await expectText('#uw-exp-worked', '100 × 5/9 - 160/9 ≈ 37.7777' + '77777778 °C', 'unitwise-f-to-c-rounded-worked');
  verify(await page.$eval('#uw-result', (node) => node.dataset.exact === 'false'), 'unitwise-f-to-c-rounded-state');

  await page.select('#uw-to', 'k');
  await replace('#uw-input', '-459.67');
  await waitStatus('Converted: -459.67 °F = 0 K (exact).');
  await expectText('#uw-result-value', '0', 'unitwise-f-absolute-zero-result');
  await expectText('#uw-result-unit', 'K', 'unitwise-f-absolute-zero-unit');
  await expectText('#uw-exp-formula', 'K = °F × 5/9 + 45967/180', 'unitwise-f-to-k-formula');
  await expectText('#uw-exp-worked', '-459.67 × 5/9 + 45967/180 = 0 K', 'unitwise-f-to-k-worked');
  await cleanInput('unitwise-f-absolute-zero-input-clean');

  // ---- Keyboard: roving tabs, wrap, panel focus, Enter in the field, example via keyboard ----
  await clickTab('length', 'unitwise-back-to-length', 'Category changed to Length. Example loaded: 12 in = 30.48 cm (exact).');
  await page.focus('#uw-tab-length');
  await page.keyboard.press('ArrowRight');
  await waitStatus('Category changed to Mass. Example loaded: 1 lb = 0.45359237 kg (exact).');
  verify(await page.evaluate(() => document.activeElement?.id === 'uw-tab-mass' && document.querySelector('#uw-tab-mass').getAttribute('aria-selected') === 'true' && document.querySelector('#uw-tab-length').getAttribute('aria-selected') === 'false' && document.querySelector('#uw-tab-length').tabIndex === -1 && document.querySelector('#uw-panel').getAttribute('aria-labelledby') === 'uw-tab-mass'), 'unitwise-keyboard-arrow-right');
  await page.keyboard.press('End');
  await waitStatus('Category changed to Speed. Example loaded: 1 kn = 1.852 km/h (exact).');
  verify(await page.evaluate(() => document.activeElement?.id === 'uw-tab-speed' && document.querySelector('#uw-tab-speed').getAttribute('aria-selected') === 'true' && document.querySelector('#uw-input').value === '1'), 'unitwise-keyboard-end');
  await page.keyboard.press('Home');
  await waitStatus('Category changed to Length. Example loaded: 12 in = 30.48 cm (exact).');
  verify(await page.evaluate(() => document.activeElement?.id === 'uw-tab-length' && document.querySelector('#uw-tab-length').getAttribute('aria-selected') === 'true'), 'unitwise-keyboard-home');
  await page.keyboard.press('ArrowLeft');
  await waitStatus('Category changed to Speed. Example loaded: 1 kn = 1.852 km/h (exact).');
  verify(await page.evaluate(() => document.activeElement?.id === 'uw-tab-speed' && document.querySelector('#uw-tab-speed').getAttribute('aria-selected') === 'true'), 'unitwise-keyboard-wrap-left');
  await page.keyboard.press('ArrowRight');
  await waitStatus('Category changed to Length. Example loaded: 12 in = 30.48 cm (exact).');
  verify(await page.evaluate(() => document.activeElement?.id === 'uw-tab-length' && document.querySelector('#uw-tab-length').getAttribute('aria-selected') === 'true'), 'unitwise-keyboard-wrap-right');
  // Tab moves from the active tab to the panel and then into the value field.
  await page.keyboard.press('Tab');
  verify(await page.evaluate(() => document.activeElement?.id === 'uw-panel'), 'unitwise-keyboard-panel-focus');
  await page.keyboard.press('Tab');
  verify(await page.evaluate(() => document.activeElement?.id === 'uw-input'), 'unitwise-keyboard-input-focus');
  // Enter in the field re-runs conversion and announces a Converted status.
  await page.keyboard.press('Enter');
  await waitStatus('Converted: 12 in = 30.48 cm (exact).');
  await expectText('#uw-result-value', '30.48', 'unitwise-enter-result');
  await expectText('#uw-badge', 'Exact', 'unitwise-enter-badge');

  // Real typing of an invalid value, then a valid replacement.
  await replace('#uw-input', '-5');
  await waitStatus(NEGATIVE_ERROR);
  verify(await page.$eval('#uw-input', (node) => node.getAttribute('aria-invalid') === 'true' && node.getAttribute('aria-describedby') === 'uw-error uw-limits'), 'unitwise-typing-invalid-aria');
  await page.keyboard.press('Enter');
  await expectText('#uw-status', NEGATIVE_ERROR, 'unitwise-enter-invalid-status');
  await replace('#uw-input', '12');
  await waitStatus('Converted: 12 in = 30.48 cm (exact).');
  await cleanInput('unitwise-typing-fixed-clean');
  verify(await page.$eval('#uw-error', (node) => node.hidden === true && node.textContent === ''), 'unitwise-typing-fixed-error-hidden');

  // Example button via keyboard restores defaults and clears an edit.
  await replace('#uw-input', '3');
  await waitStatus('Converted: 3 in = 7.62 cm (exact).');
  await expectText('#uw-result-value', '7.62', 'unitwise-three-inches');
  await page.focus('#uw-example');
  await page.keyboard.press('Enter');
  await waitStatus('Example loaded: 12 in = 30.48 cm (exact).');
  await expectValue('#uw-input', '12', 'unitwise-keyboard-example-input');
  await expectText('#uw-result-value', '30.48', 'unitwise-keyboard-example-result');
  await cleanInput('unitwise-keyboard-example-clean');

  // ---- Explicit copy and download of exact text and JSON exports ----
  await page.evaluate(() => {
    window.__uwCopied = [];
    window.__uwDownloads = [];
    window.__uwDownloadNames = [];
    window.__uwDownloadHrefs = [];
    window.__uwCreatedUrls = [];
    window.__uwRevokedUrls = [];
    const clipboard = { writeText: async (value) => { window.__uwCopied.push(value); } };
    try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard }); } catch { /* prototype fallback below */ }
    if (navigator.clipboard !== clipboard) Object.defineProperty(Object.getPrototypeOf(navigator), 'clipboard', { configurable: true, get: () => clipboard });
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      window.__uwDownloads.push(blob);
      window.__uwCreatedUrls.push(url);
      return url;
    };
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url) => { window.__uwRevokedUrls.push(url); revoke(url); };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function captureDownload() {
      if (this.download) {
        window.__uwDownloadNames.push(this.download);
        window.__uwDownloadHrefs.push(this.getAttribute('href'));
        return;
      }
      return click.call(this);
    };
  });
  verify(await page.evaluate(() => !!navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.__uwCopied.length === 0 && window.__uwDownloads.length === 0), 'unitwise-export-hooks');

  // JSON is selected first: preview, button labels and enabled state follow the radio.
  await page.click('input[name="uw-export-format"][value="json"]');
  verify(await page.$eval('#uw-export-preview', (node, expected) => node.value === expected, JSON_DEFAULT), 'unitwise-preview-json');
  await expectText('#uw-copy', 'Copy JSON', 'unitwise-json-copy-label');
  await expectText('#uw-download', 'Download .json', 'unitwise-json-download-label');
  await expectDisabled('#uw-copy', false, 'unitwise-json-copy-enabled');
  await expectDisabled('#uw-download', false, 'unitwise-json-download-enabled');

  await page.click('#uw-copy');
  await waitStatus('Copied JSON export to the clipboard.');
  verify(await page.evaluate((expected) => window.__uwCopied.length === 1 && window.__uwCopied[0] === expected, JSON_DEFAULT), 'unitwise-copy-json-exact');

  await page.click('#uw-download');
  await waitStatus('Download started: unitwise-conversion.json.');
  const jsonDownload = await page.evaluate(async () => ({
    count: window.__uwDownloads.length,
    name: window.__uwDownloadNames[0],
    href: window.__uwDownloadHrefs[0],
    type: window.__uwDownloads[0].type,
    text: await window.__uwDownloads[0].text(),
    created: window.__uwCreatedUrls[0],
    anchors: document.querySelectorAll('a[download]').length,
  }));
  verify(jsonDownload.count === 1 && jsonDownload.name === 'unitwise-conversion.json' && jsonDownload.type === 'application/json;charset=utf-8' && jsonDownload.text === JSON_DEFAULT && jsonDownload.href === jsonDownload.created && jsonDownload.anchors === 0, 'unitwise-download-json-blob');
  await settle(page, (url) => window.__uwRevokedUrls.includes(url), jsonDownload.created);
  verify(await page.evaluate((url) => window.__uwRevokedUrls.length === 1 && window.__uwRevokedUrls[0] === url, jsonDownload.created), 'unitwise-download-json-revoked');

  // Switch to plain text: same buttons now carry the .txt name, MIME and exact content.
  await page.click('input[name="uw-export-format"][value="text"]');
  verify(await page.$eval('#uw-export-preview', (node, expected) => node.value === expected, TXT_DEFAULT), 'unitwise-preview-text-again');
  await expectText('#uw-copy', 'Copy text', 'unitwise-text-copy-label');
  await expectText('#uw-download', 'Download .txt', 'unitwise-text-download-label');
  await page.click('#uw-copy');
  await waitStatus('Copied plain text export to the clipboard.');
  verify(await page.evaluate((expected) => window.__uwCopied.length === 2 && window.__uwCopied[1] === expected, TXT_DEFAULT), 'unitwise-copy-text-exact');
  await page.click('#uw-download');
  await waitStatus('Download started: unitwise-conversion.txt.');
  const textDownload = await page.evaluate(async () => ({
    count: window.__uwDownloads.length,
    name: window.__uwDownloadNames[1],
    href: window.__uwDownloadHrefs[1],
    type: window.__uwDownloads[1].type,
    text: await window.__uwDownloads[1].text(),
    created: window.__uwCreatedUrls[1],
    anchors: document.querySelectorAll('a[download]').length,
  }));
  verify(textDownload.count === 2 && textDownload.name === 'unitwise-conversion.txt' && textDownload.type === 'text/plain;charset=utf-8' && textDownload.text === TXT_DEFAULT && textDownload.href === textDownload.created && textDownload.anchors === 0, 'unitwise-download-text-blob');
  await settle(page, (url) => window.__uwRevokedUrls.includes(url), textDownload.created);
  verify(await page.evaluate((first, second) => window.__uwRevokedUrls.length === 2 && window.__uwRevokedUrls[0] === first && window.__uwRevokedUrls[1] === second, jsonDownload.created, textDownload.created), 'unitwise-download-text-revoked');

  // A rejected clipboard falls back to focusing and selecting the export preview.
  await page.evaluate(() => {
    const clipboard = { writeText: () => Promise.reject(new Error('denied')) };
    try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard }); } catch { /* prototype fallback below */ }
    if (navigator.clipboard !== clipboard) Object.defineProperty(Object.getPrototypeOf(navigator), 'clipboard', { configurable: true, get: () => clipboard });
  });
  await page.click('#uw-copy');
  await waitStatus('Copy is unavailable in this browser. The export is selected for manual copying.');
  verify(await page.evaluate((expected) => {
    const preview = document.querySelector('#uw-export-preview');
    return document.activeElement === preview && preview.value === expected && preview.selectionStart === 0 && preview.selectionEnd === expected.length &&
      document.querySelector('#uw-status').dataset.state === 'info' && !document.querySelector('#uw-copy').disabled && !document.querySelector('#uw-download').disabled &&
      window.__uwCopied.length === 2;
  }, TXT_DEFAULT), 'unitwise-copy-fallback-selects-preview');

  // Concurrent or deferred clipboard outcomes cannot overwrite newer requests or state.
  await page.evaluate(() => {
    window.__uwCopied = [];
    window.__uwDeferred = [];
    const clipboard = {
      writeText: (value) => {
        window.__uwCopied.push(value);
        return new Promise((resolve, reject) => { window.__uwDeferred.push({ resolve, reject }); });
      },
    };
    try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard }); } catch { /* prototype fallback below */ }
    if (navigator.clipboard !== clipboard) Object.defineProperty(Object.getPrototypeOf(navigator), 'clipboard', { configurable: true, get: () => clipboard });
  });
  await page.click('#uw-copy');
  await page.click('#uw-copy');
  await page.evaluate(() => { window.__uwDeferred[1].resolve(); });
  await waitStatus('Copied plain text export to the clipboard.');
  verify(await page.evaluate(() => document.querySelector('#uw-status').dataset.state === 'valid'), 'unitwise-copy-overlap-latest-wins');
  await page.evaluate(async () => {
    window.__uwDeferred[0].reject(new Error('late failure'));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  verify(await page.evaluate(() => document.querySelector('#uw-status').textContent === 'Copied plain text export to the clipboard.' &&
    document.querySelector('#uw-status').dataset.state === 'valid' && document.activeElement?.id !== 'uw-export-preview'), 'unitwise-copy-overlap-late-failure-ignored');
  await page.click('#uw-copy');
  await replace('#uw-input', '13');
  await waitStatus('Converted: 13 in = 33.02 cm (exact).');
  await page.evaluate(async () => {
    window.__uwDeferred[2].resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  verify(await page.evaluate(() => document.querySelector('#uw-status').textContent === 'Converted: 13 in = 33.02 cm (exact).' && document.activeElement?.id === 'uw-input'), 'unitwise-copy-stale-edit-ignored');
  await page.click('#uw-copy');
  await page.click('input[name="uw-export-format"][value="json"]');
  await page.evaluate(async () => {
    window.__uwDeferred[3].resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  verify(await page.evaluate(() => document.querySelector('#uw-status').textContent === 'Converted: 13 in = 33.02 cm (exact).' &&
    document.querySelector('input[name="uw-export-format"][value="json"]').checked &&
    document.querySelector('#uw-copy').textContent === 'Copy JSON' && document.activeElement?.id !== 'uw-export-preview'), 'unitwise-copy-stale-format-ignored');
  await page.click('input[name="uw-export-format"][value="text"]');

  // Restore a working clipboard, then check that a rounded conversion previews and copies fresh content.
  await page.evaluate(() => {
    window.__uwCopied = [];
    const clipboard = { writeText: async (value) => { window.__uwCopied.push(value); } };
    try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard }); } catch { /* prototype fallback below */ }
    if (navigator.clipboard !== clipboard) Object.defineProperty(Object.getPrototypeOf(navigator), 'clipboard', { configurable: true, get: () => clipboard });
  });
  await page.select('#uw-from', 'm');
  await page.select('#uw-to', 'ft');
  await replace('#uw-input', '1');
  await waitStatus('Converted: 1 m ≈ 3.28083' + '9895013 ft (rounded half-up to 12 decimal places).');
  verify(await page.$eval('#uw-export-preview', (node, expected) => node.value.startsWith(expected) && node.value.includes('Accurate: no (rounded half-up, ties away from zero)\n'), ROUNDED_HEAD), 'unitwise-rounded-export-preview');
  await page.click('#uw-copy');
  await waitStatus('Copied plain text export to the clipboard.');
  verify(await page.evaluate((expected) => window.__uwCopied.length === 1 && window.__uwCopied[0].startsWith(expected) && window.__uwCopied[0].includes('Accurate: no (rounded half-up, ties away from zero)\n') && window.__uwCopied[0] !== expected, ROUNDED_HEAD), 'unitwise-copy-rounded-fresh');

  // Editing to an invalid value clears the stale result and exports; disabled buttons do nothing.
  const beforeCounts = await page.evaluate(() => ({ copied: window.__uwCopied.length, downloads: window.__uwDownloads.length }));
  await replace('#uw-input', 'abc');
  await waitInvalid(FORMAT_ERROR);
  verify(await page.evaluate((expected) => {
    const input = document.querySelector('#uw-input');
    const badge = document.querySelector('#uw-badge');
    return input.value === 'abc' && input.getAttribute('aria-invalid') === 'true' && input.getAttribute('aria-describedby') === 'uw-error uw-limits' &&
      document.querySelector('#uw-error').textContent === expected && document.querySelector('#uw-error').hidden === false &&
      document.querySelector('#uw-status').dataset.state === 'invalid' && document.querySelector('#uw-status').textContent === expected &&
      document.querySelector('#uw-result-value').textContent === '—' && document.querySelector('#uw-result-unit').textContent === '' &&
      badge.hidden === true && document.querySelector('#uw-result').dataset.state === 'invalid' &&
      document.querySelector('#uw-precision').textContent.startsWith('No current conversion') &&
      ['#uw-exp-formula', '#uw-exp-worked', '#uw-exp-factor', '#uw-exp-defs'].every((selector) => document.querySelector(selector).textContent === '—') &&
      document.querySelector('#uw-copy').disabled && document.querySelector('#uw-download').disabled && document.querySelector('#uw-export-preview').value === '';
  }, FORMAT_ERROR), 'unitwise-stale-invalid-cleared');
  await page.evaluate(() => { document.querySelector('#uw-copy').click(); document.querySelector('#uw-download').click(); });
  verify(await page.evaluate((before) => window.__uwCopied.length === before.copied && window.__uwDownloads.length === before.downloads, beforeCounts), 'unitwise-invalid-exports-no-op');

  // Format radios still relabel the disabled buttons and keep the preview empty while invalid.
  await page.click('input[name="uw-export-format"][value="json"]');
  verify(await page.evaluate(() => document.querySelector('#uw-copy').textContent === 'Copy JSON' && document.querySelector('#uw-download').textContent === 'Download .json' && document.querySelector('#uw-copy').disabled && document.querySelector('#uw-download').disabled && document.querySelector('#uw-export-preview').value === '' && document.querySelector('input[name="uw-export-format"][value="json"]').checked), 'unitwise-invalid-format-json');
  await page.click('input[name="uw-export-format"][value="text"]');
  verify(await page.evaluate(() => document.querySelector('#uw-copy').textContent === 'Copy text' && document.querySelector('#uw-download').textContent === 'Download .txt' && document.querySelector('#uw-copy').disabled && document.querySelector('#uw-download').disabled && document.querySelector('#uw-export-preview').value === ''), 'unitwise-invalid-format-text');

  // Markup typed as a value stays plain text: it is rejected and never becomes DOM.
  const MARKUP = '<img src=x onerror=alert(1)>';
  await setInput(MARKUP);
  await waitInvalid(FORMAT_ERROR);
  verify(await page.evaluate((markup, expected) => {
    const input = document.querySelector('#uw-input');
    return input.value === markup && document.querySelector('#uw-error').textContent === expected && document.querySelector('#uw-status').textContent === expected &&
      document.querySelector('#uw-error').children.length === 0 && document.querySelector('#uw-status').children.length === 0 &&
      document.querySelectorAll('main img, main script, main iframe, #uw-status img, #uw-error img').length === 0;
  }, MARKUP, FORMAT_ERROR), 'unitwise-markup-stays-text');

  // Oversized and malformed values: precise messages, only the input flagged, exports off.
  const invalidInputs = [
    ['1'.repeat(33), 'too-long', 'Input is too long: use at most 32 characters.'],
    ['1234567890123456', 'bounds', 'Value is out of bounds: use at most 15 digits before the decimal point (absolute value below 10^15).'],
    ['1.12345' + '67890123', 'bounds', 'Use at most 12 decimal places.'],
    ['Infinity', 'non-finite', 'Enter a finite decimal number; Infinity and NaN are not accepted.'],
    ['1e3', 'format', FORMAT_ERROR],
    ['', 'blank', 'Enter a value to convert.'],
  ];
  for (const [value, code, message] of invalidInputs) {
    await setInput(value);
    await waitInvalid(message);
    verify(await page.evaluate((expected, raw) => {
      const input = document.querySelector('#uw-input');
      const copy = document.querySelector('#uw-copy');
      const download = document.querySelector('#uw-download');
      return input.value === raw && input.getAttribute('aria-invalid') === 'true' && input.getAttribute('aria-describedby') === 'uw-error uw-limits' &&
        document.querySelectorAll('[aria-invalid="true"]').length === 1 && document.querySelectorAll('[aria-describedby]').length === 1 &&
        document.querySelector('#uw-error').textContent === expected && document.querySelector('#uw-error').hidden === false &&
        document.querySelector('#uw-status').textContent === expected && document.querySelector('#uw-status').dataset.state === 'invalid' &&
        document.querySelector('#uw-result-value').textContent === '—' && copy.disabled && download.disabled && document.querySelector('#uw-export-preview').value === '';
    }, message, value), `unitwise-invalid-${code}-${message.slice(0, 12)}`);
  }

  // Boundary-sized valid value: 15 whole digits and 12 decimal places convert exactly.
  await page.click('#uw-example');
  await waitStatus('Example loaded: 12 in = 30.48 cm (exact).');
  await page.select('#uw-from', 'm');
  await page.select('#uw-to', 'mm');
  await setInput('999999999999999.999999999999');
  await waitStatus('Converted: 999999999999999.999999999999 m = 999999999999999999.999999999 mm (exact).');
  await expectText('#uw-result-value', '999999999999999999.999999999', 'unitwise-max-result');
  await expectText('#uw-result-unit', 'mm', 'unitwise-max-unit');
  await expectText('#uw-badge', 'Exact', 'unitwise-max-badge');
  await cleanInput('unitwise-max-input-clean');
  await expectDisabled('#uw-copy', false, 'unitwise-max-copy-enabled');
  await expectDisabled('#uw-download', false, 'unitwise-max-download-enabled');
  verify(await page.$eval('#uw-export-preview', (node) => node.value.startsWith('Unitwise conversion\nCategory: Length\nInput: 999999999999999.999999999999 m\nResult: 999999999999999999.999999999 mm\n')), 'unitwise-max-preview');

  // Final restore: canonical example, text format, clean ARIA, valid labels, live exports.
  await page.click('#uw-example');
  await waitStatus('Example loaded: 12 in = 30.48 cm (exact).');
  await expectValue('#uw-from', 'in', 'unitwise-final-from');
  await expectValue('#uw-to', 'cm', 'unitwise-final-to');
  await expectValue('#uw-input', '12', 'unitwise-final-input');
  await expectText('#uw-result-value', '30.48', 'unitwise-final-result');
  await expectText('#uw-result-unit', 'cm', 'unitwise-final-unit');
  await expectText('#uw-badge', 'Exact', 'unitwise-final-badge');
  verify(await page.$eval('input[name="uw-export-format"][value="text"]', (node) => node.checked), 'unitwise-final-format-text');
  verify(await page.$eval('#uw-export-preview', (node, expected) => node.value === expected, TXT_DEFAULT), 'unitwise-final-preview');
  await expectDisabled('#uw-copy', false, 'unitwise-final-copy-enabled');
  await expectDisabled('#uw-download', false, 'unitwise-final-download-enabled');
  await cleanInput('unitwise-final-input-clean');
  verify(await page.evaluate(() => document.querySelectorAll('[aria-invalid]').length === 0 && document.querySelectorAll('[aria-describedby]').length === 1 && document.querySelector('#uw-input').getAttribute('aria-describedby') === 'uw-limits'), 'unitwise-final-clean-aria');
  verify(await page.$$eval('main input:not([type="radio"]), main select, main textarea', (nodes) => nodes.length === 4 && nodes.every((node) => !!node.id && !!document.querySelector(`label[for="${node.id}"]`))), 'unitwise-final-field-labels');
  verify(await page.$$eval('main input[type="radio"]', (radios) => radios.length === 2 && radios.every((radio) => !!radio.closest('label') && !!radio.closest('fieldset') && !!radio.closest('fieldset').querySelector('legend'))), 'unitwise-final-radio-labels');
}
