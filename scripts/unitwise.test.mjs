import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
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
} = require('../unitwise.js');

// ---- Independent BigInt rational engine used to derive expected values ----
// Definitions are written from scratch here (decimal strings or integer fractions), not read from unitwise.js.
const DEFS = {
  length: { mm: '0.001', cm: '0.01', m: '1', km: '1000', in: '0.0254', ft: '0.3048', yd: '0.9144', mi: '1609.344' },
  mass: { mg: '0.000001', g: '0.001', kg: '1', oz: '0.02834' + '9523125', lb: '0.45359237' },
  area: { m2: '1', km2: '1000000', ft2: '0.09290304', acre: '4046.8' + '564224', ha: '10000' },
  volume: {
    ml: '0.001', l: '1', cm3: '0.001', tsp: '0.004928' + '92159375', tbsp: '0.014786' + '76478125',
    cup: '0.2365' + '882365', floz: '0.02957' + '35295625', gal: '3.785' + '411784',
  },
  speed: { mps: '1', kph: '5/18', mph: '0.44704', knot: '463/900' },
  temperature: { c: ['1', '273.15'], f: ['5/9', '45967/180'], k: ['1', '0'] },
};
const NONNEG_VALUES = ['0', '0.5', '1', '12.5', '100', '2.25', '0.000001'];
const TEMP_VALUES = {
  c: ['-273.15', '-40', '0', '32', '100', '0.1', '0.00000' + '0000001', '98.6'],
  f: ['-459.67', '-40', '0', '32', '212', '98.6', '0.01'],
  k: ['0', '32', '273.15', '373.15', '0.1', '0.00000' + '0000001'],
};

function ownReduce(n, d) {
  assert.ok(d !== 0n);
  if (d < 0n) { n = -n; d = -d; }
  let a = n < 0n ? -n : n;
  let b = d;
  while (b) { const t = a % b; a = b; b = t; }
  return a === 0n ? [0n, 1n] : [n / a, d / a];
}
function ownFrac(text) {
  if (text.includes('/')) {
    const [n, d] = text.split('/');
    return ownReduce(BigInt(n), BigInt(d));
  }
  const [whole, frac = ''] = text.split('.');
  return ownReduce(BigInt(whole + frac), 10n ** BigInt(frac.length));
}
function ownMul([a, b], [c, d]) { return ownReduce(a * c, b * d); }
function ownDiv([a, b], [c, d]) { return ownReduce(a * d, b * c); }
function ownAdd([a, b], [c, d]) { return ownReduce(a * d + c * b, b * d); }
function ownSub([a, b], [c, d]) { return ownReduce(a * d - c * b, b * d); }

// Independent decimal formatter: exact when the fraction terminates within 12 places, else round half-up at 12 places.
function ownFormat(n, d, places = 12) {
  assert.ok(d > 0n);
  const scale = 10n ** BigInt(places);
  let scaled;
  let exact = false;
  if ((n * scale) % d === 0n) {
    scaled = (n * scale) / d;
    exact = true;
  } else {
    const negative = n < 0n;
    const abs = negative ? -n : n;
    const product = abs * scale;
    let q = product / d;
    if ((product % d) * 2n >= d) q += 1n;
    scaled = negative ? -q : q;
  }
  const negative = scaled < 0n;
  const mag = negative ? -scaled : scaled;
  const frac = (mag % scale).toString().padStart(places, '0').replace(/0+$/, '');
  return { text: `${negative ? '-' : ''}${mag / scale}${frac ? `.${frac}` : ''}`, exact };
}

// Independent expected conversion. Returns { n, d } in the target unit and whether it is valid.
function ownConvert(category, from, to, value) {
  const [vn, vd] = ownFrac(value);
  if (category === 'temperature') {
    const [fa, fb] = DEFS.temperature[from].map(ownFrac);
    const [ta, tb] = DEFS.temperature[to].map(ownFrac);
    const kelvin = ownAdd(ownMul([vn, vd], fa), fb);
    if (kelvin[0] < 0n) return { valid: false };
    return { valid: true, ...(() => { const [n, d] = ownDiv(ownSub(kelvin, tb), ta); return { n, d }; })() };
  }
  if (vn < 0n && vn !== 0n) return { valid: false };
  const fa = ownFrac(DEFS[category][from]);
  const ta = ownFrac(DEFS[category][to]);
  const [n, d] = ownDiv(ownMul([vn, vd], fa), ta);
  return { valid: true, n, d };
}

function expectConversion(category, from, to, value, expectedText, expectedExact) {
  const result = convertValue(value, category, from, to);
  assert.equal(result.ok, true, `${category} ${from}->${to} ${value}: ${result.error}`);
  assert.equal(result.resultText, expectedText, `${category} ${from}->${to} ${value}`);
  if (expectedExact !== undefined) assert.equal(result.exact, expectedExact, `${category} ${from}->${to} ${value} exact flag`);
  return result;
}

test('catalogue exposes six separate categories with exact unit sets', () => {
  assert.deepEqual(CATEGORY_ORDER, ['length', 'mass', 'temperature', 'area', 'volume', 'speed']);
  assert.deepEqual(Object.keys(CATEGORIES), CATEGORY_ORDER);
  const expectedUnits = {
    length: ['mm', 'cm', 'm', 'km', 'in', 'ft', 'yd', 'mi'],
    mass: ['mg', 'g', 'kg', 'oz', 'lb'],
    temperature: ['c', 'f', 'k'],
    area: ['m2', 'km2', 'ft2', 'acre', 'ha'],
    volume: ['ml', 'l', 'cm3', 'tsp', 'tbsp', 'cup', 'floz', 'gal'],
    speed: ['mps', 'kph', 'mph', 'knot'],
  };
  for (const id of CATEGORY_ORDER) {
    const category = CATEGORIES[id];
    assert.equal(category.id, id);
    assert.deepEqual(category.units.map((unit) => unit.id), expectedUnits[id]);
    assert.equal(new Set(category.units.map((unit) => unit.id)).size, category.units.length);
    assert.equal(new Set(category.units.map((unit) => unit.symbol)).size, category.units.length);
    assert.ok(category.meta.startsWith(id === 'temperature' ? '3 scales' : `${category.units.length} unit`));
    assert.ok(category.units.some((unit) => unit.id === category.example.from));
    assert.ok(category.units.some((unit) => unit.id === category.example.to));
    assert.equal(convertValue(category.example.value, id, category.example.from, category.example.to).ok, true);
    for (const unit of category.units) assert.ok(optionLabel(unit).toLowerCase().includes(unit.symbol.toLowerCase()));
    assert.equal(optionLabel(CATEGORIES.area.units.find((unit) => unit.id === 'acre')), 'Acre');
    assert.equal(optionLabel(CATEGORIES.volume.units.find((unit) => unit.id === 'floz')), 'US fluid ounce (US fl oz)');
  }
  assert.equal(CATEGORIES.temperature.affine, true);
  for (const id of ['length', 'mass', 'area', 'volume', 'speed']) assert.equal(CATEGORIES[id].affine, false);
});

test('categories never convert into each other', () => {
  const cross = [
    ['length', 'in', 'kg'], ['mass', 'lb', 'l'], ['area', 'acre', 'gal'], ['volume', 'cup', 'g'],
    ['speed', 'knot', 'm'], ['temperature', 'c', 'm2'], ['length', 'm', 'ft2'], ['speed', 'mph', 'km'],
  ];
  for (const [category, from, to] of cross) {
    const result = convertValue('1', category, from, to);
    assert.equal(result.ok, false);
    assert.equal(result.code, 'unknown-unit');
    assert.equal(result.error, `Choose both units from the ${CATEGORIES[category].label} category.`);
  }
  assert.equal(convertValue('1', 'time', 's', 'min').code, 'unknown-category');
  for (const inherited of ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf']) {
    const result = convertValue('1', inherited, 'm', 'ft');
    assert.equal(result.ok, false);
    assert.equal(result.code, 'unknown-category');
  }
  assert.equal(convertValue('1', 'length', 'in', 'kg').fromId, 'in');
  assert.equal(convertValue('1', 'length', 'in', 'kg').toId, 'kg');
});

test('length conversions use exact imperial definitions', () => {
  expectConversion('length', 'mm', 'm', '2500', '2.5', true);
  expectConversion('length', 'cm', 'mm', '1', '10', true);
  expectConversion('length', 'm', 'cm', '1.5', '150', true);
  expectConversion('length', 'km', 'm', '2.5', '2500', true);
  expectConversion('length', 'in', 'mm', '1', '25.4', true);
  expectConversion('length', 'in', 'cm', '12', '30.48', true);
  expectConversion('length', 'ft', 'in', '1', '12', true);
  expectConversion('length', 'ft', 'm', '1', '0.3048', true);
  expectConversion('length', 'yd', 'ft', '1', '3', true);
  expectConversion('length', 'yd', 'in', '1', '36', true);
  expectConversion('length', 'mi', 'ft', '1', '5280', true);
  expectConversion('length', 'mi', 'yd', '1', '1760', true);
  expectConversion('length', 'mi', 'km', '1', '1.609344', true);
  expectConversion('length', 'mm', 'in', '25.4', '1', true);
  expectConversion('length', 'km', 'mi', '1', '0.62137' + '1192237', false);
  // 0.3 m is exactly 30 cm; no binary drift such as 30.000000000000004.
  expectConversion('length', 'm', 'cm', '0.3', '30', true);
  expectConversion('length', 'cm', 'm', '0.1', '0.001', true);
  assert.equal(convertValue('0.1', 'length', 'm', 'mm').resultText, '100');
  assert.equal(convertValue('0.2', 'length', 'm', 'mm').resultText, '200');
});

test('mass conversions use 1 lb = 0.45359237 kg and 1 oz = 1/16 lb', () => {
  expectConversion('mass', 'mg', 'g', '1000', '1', true);
  expectConversion('mass', 'g', 'mg', '1.5', '1500', true);
  expectConversion('mass', 'kg', 'g', '2', '2000', true);
  expectConversion('mass', 'oz', 'g', '1', '28.349' + '523125', true);
  expectConversion('mass', 'oz', 'mg', '1', '28349.' + '523125', true);
  expectConversion('mass', 'lb', 'kg', '1', '0.45359237', true);
  expectConversion('mass', 'lb', 'g', '1', '453.59237', true);
  expectConversion('mass', 'lb', 'oz', '1', '16', true);
  expectConversion('mass', 'oz', 'lb', '16', '1', true);
  expectConversion('mass', 'kg', 'lb', '1', '2.20462' + '2621849', false);
  expectConversion('mass', 'lb', 'kg', '1.1', '0.498' + '951607', true);
  expectConversion('mass', 'g', 'lb', '453.59237', '1', true);
});

test('temperature is affine with exact fractions and a 0 K lower bound', () => {
  expectConversion('temperature', 'c', 'f', '0', '32', true);
  expectConversion('temperature', 'c', 'f', '100', '212', true);
  expectConversion('temperature', 'c', 'f', '-40', '-40', true);
  expectConversion('temperature', 'c', 'f', '0.5', '32.9', true);
  expectConversion('temperature', 'c', 'f', '0.1', '32.18', true);
  expectConversion('temperature', 'f', 'c', '32', '0', true);
  expectConversion('temperature', 'f', 'c', '212', '100', true);
  expectConversion('temperature', 'f', 'c', '-40', '-40', true);
  expectConversion('temperature', 'f', 'c', '98.6', '37', true);
  expectConversion('temperature', 'f', 'c', '100', '37.7777' + '77777778', false);
  expectConversion('temperature', 'f', 'c', '0', '-17.7777' + '77777778', false);
  expectConversion('temperature', 'c', 'k', '0', '273.15', true);
  expectConversion('temperature', 'c', 'k', '-273.15', '0', true);
  expectConversion('temperature', 'k', 'c', '0', '-273.15', true);
  expectConversion('temperature', 'k', 'c', '273.15', '0', true);
  expectConversion('temperature', 'k', 'c', '1', '-272.15', true);
  expectConversion('temperature', 'f', 'k', '32', '273.15', true);
  expectConversion('temperature', 'f', 'k', '212', '373.15', true);
  expectConversion('temperature', 'k', 'f', '0', '-459.67', true);
  expectConversion('temperature', 'k', 'f', '273.15', '32', true);
  expectConversion('temperature', 'k', 'f', '373.15', '212', true);
  expectConversion('temperature', 'c', 'k', '100.25', '373.4', true);
  expectConversion('temperature', 'k', 'c', '1.25', '-271.9', true);

  // Exact boundary: 0 K is accepted in every scale; anything below it is rejected.
  for (const [from, value] of [['c', '-273.15'], ['f', '-459.67'], ['k', '0'], ['k', '-0'], ['k', '-0.0'], ['c', '-273.15'], ['f', '-459.670']]) {
    const ok = convertValue(value, 'temperature', from, 'k');
    assert.equal(ok.ok, true, `${from} ${value} at absolute zero`);
    assert.equal(ok.resultText, '0');
  }
  for (const [from, value] of [['c', '-273.16'], ['c', '-273.1500' + '00000001'], ['c', '-300'], ['f', '-459.68'], ['f', '-459.6700' + '00000001'], ['f', '-460'], ['k', '-0.01'], ['k', '-1']]) {
    const result = convertValue(value, 'temperature', from, 'k');
    assert.equal(result.ok, false, `${from} ${value} below absolute zero`);
    assert.equal(result.code, 'below-absolute-zero');
    assert.match(result.error, /absolute zero/);
    assert.match(result.error, /0 K = -273\.15 °C = -459\.67 °F/);
  }
  // Negative Celsius and Fahrenheit are fine on their own scales; only negative Kelvin is below absolute zero.
  assert.equal(convertValue('-5', 'temperature', 'k', 'k').code, 'below-absolute-zero');
  assert.equal(convertValue('-5', 'temperature', 'c', 'c').ok, true);
  assert.equal(convertValue('-5', 'temperature', 'f', 'f').ok, true);
});

test('area conversions use exact square definitions', () => {
  expectConversion('area', 'm2', 'km2', '1000000', '1', true);
  expectConversion('area', 'km2', 'm2', '1', '1000000', true);
  expectConversion('area', 'km2', 'ha', '1', '100', true);
  expectConversion('area', 'ha', 'm2', '1', '10000', true);
  expectConversion('area', 'ft2', 'm2', '1', '0.09290304', true);
  expectConversion('area', 'm2', 'ft2', '1', '10.7639' + '1041671', false);
  expectConversion('area', 'acre', 'm2', '1', '4046.8' + '564224', true);
  expectConversion('area', 'acre', 'ft2', '1', '43560', true);
  expectConversion('area', 'acre', 'ha', '1', '0.4046' + '8564224', true);
  expectConversion('area', 'ha', 'acre', '1', '2.47105' + '3814672', false);
  expectConversion('area', 'ft2', 'acre', '43560', '1', true);
});

test('volume conversions use exact US liquid measures', () => {
  expectConversion('volume', 'gal', 'l', '1', '3.785' + '411784', true);
  expectConversion('volume', 'l', 'ml', '1', '1000', true);
  expectConversion('volume', 'cm3', 'ml', '1', '1', true);
  expectConversion('volume', 'l', 'cm3', '1', '1000', true);
  expectConversion('volume', 'gal', 'floz', '1', '128', true);
  expectConversion('volume', 'gal', 'cup', '1', '16', true);
  expectConversion('volume', 'gal', 'tbsp', '1', '256', true);
  expectConversion('volume', 'gal', 'tsp', '1', '768', true);
  expectConversion('volume', 'cup', 'floz', '1', '8', true);
  expectConversion('volume', 'cup', 'tsp', '1', '48', true);
  expectConversion('volume', 'tbsp', 'tsp', '1', '3', true);
  expectConversion('volume', 'floz', 'tbsp', '1', '2', true);
  expectConversion('volume', 'tsp', 'ml', '1', '4.9289' + '2159375', true);
  expectConversion('volume', 'tbsp', 'ml', '1', '14.7867' + '6478125', true);
  expectConversion('volume', 'cup', 'ml', '1', '236.5' + '882365', true);
  expectConversion('volume', 'floz', 'ml', '1', '29.573' + '5295625', true);
  expectConversion('volume', 'gal', 'cm3', '1', '3785.' + '411784', true);
  expectConversion('volume', 'gal', 'ml', '1', '3785.' + '411784', true);
  // 1 US gallon is 231 in³: 231 × 16.387064 cm³.
  expectConversion('volume', 'gal', 'cm3', '1', '3785.' + '411784', true);
  expectConversion('volume', 'l', 'gal', '1', '0.26417' + '2052358', false);
  // Rounded half-up beyond 12 decimal places: a quarter US teaspoon in milliliters is an exact half at the 13th decimal.
  expectConversion('volume', 'tsp', 'ml', '0.25', '1.23223' + '0398438', false);
  expectConversion('volume', 'tsp', 'ml', '0.75', '3.69669' + '1195313', false);
  expectConversion('volume', 'tsp', 'ml', '0.01', '0.04928' + '9215938', false);
  expectConversion('volume', 'tsp', 'ml', '0.1', '0.49289' + '2159375', true);
  expectConversion('volume', 'ml', 'tsp', '4.9289' + '2159375', '1', true);
});

test('speed conversions use 1 mph = 1.609344 km/h and 1 kn = 1.852 km/h', () => {
  expectConversion('speed', 'knot', 'kph', '1', '1.852', true);
  expectConversion('speed', 'knot', 'mps', '1', '0.51444' + '4444444', false);
  expectConversion('speed', 'kph', 'mps', '3.6', '1', true);
  expectConversion('speed', 'mps', 'kph', '1', '3.6', true);
  expectConversion('speed', 'mph', 'kph', '1', '1.609344', true);
  expectConversion('speed', 'mph', 'mps', '1', '0.44704', true);
  expectConversion('speed', 'kph', 'mph', '1', '0.62137' + '1192237', false);
  expectConversion('speed', 'mps', 'mph', '1', '2.23693' + '6292054', false);
  expectConversion('speed', 'knot', 'mph', '1', '1.15077' + '9448024', false);
  expectConversion('speed', 'mph', 'knot', '1', '0.86897' + '6241901', false);
  expectConversion('speed', 'kph', 'knot', '1.852', '1', true);
  expectConversion('speed', 'mps', 'knot', '1', '1.94384' + '4492441', false);
  expectConversion('speed', 'kph', 'mph', '100', '62.1371' + '19223733', false);
});

test('every unit pair matches an independently computed rational result (all categories)', () => {
  let checked = 0;
  for (const category of ['length', 'mass', 'area', 'volume', 'speed', 'temperature']) {
    const units = Object.keys(DEFS[category]);
    assert.deepEqual(CATEGORIES[category].units.map((unit) => unit.id), units);
    for (const from of units) {
      for (const to of units) {
        const values = category === 'temperature' ? TEMP_VALUES[from] : NONNEG_VALUES;
        for (const value of values) {
          const expected = ownConvert(category, from, to, value);
          const result = convertValue(value, category, from, to);
          if (!expected.valid) {
            assert.equal(result.ok, false, `${category} ${from}->${to} ${value} should be rejected`);
            continue;
          }
          const formatted = ownFormat(expected.n, expected.d);
          assert.equal(result.ok, true, `${category} ${from}->${to} ${value}: ${result.error}`);
          assert.equal(result.resultText, formatted.text, `${category} ${from}->${to} ${value}`);
          assert.equal(result.exact, formatted.exact, `${category} ${from}->${to} ${value} exact`);
          assert.equal(result.exactFraction, `${expected.n}/${expected.d}`, `${category} ${from}->${to} ${value} fraction`);
          assert.equal(result.resultRational.n, expected.n);
          assert.equal(result.resultRational.d, expected.d);
          assert.equal(result.badge, formatted.exact ? 'Exact' : 'Rounded (12 dp)');
          assert.equal(result.eq, formatted.exact ? '=' : '≈');
          checked += 1;
        }
      }
    }
  }
  assert.ok(checked > 900, `grid covered ${checked} conversions`);
});

test('round half-up formatting at 12 decimal places, including ties and negative values', () => {
  assert.deepEqual(formatRational(rat(5n, 10n ** 13n)), { text: '0.00000' + '0000001', exact: false, decimals: 12 });
  assert.deepEqual(formatRational(rat(-5n, 10n ** 13n)), { text: '-0.00000' + '0000001', exact: false, decimals: 12 });
  assert.deepEqual(formatRational(rat(4n, 10n ** 13n)), { text: '0', exact: false, decimals: 0 });
  assert.deepEqual(formatRational(rat(-4n, 10n ** 13n)), { text: '0', exact: false, decimals: 0 });
  assert.deepEqual(formatRational(rat(4999n, 10n ** 16n)), { text: '0', exact: false, decimals: 0 });
  assert.deepEqual(formatRational(rat(5001n, 10n ** 16n)), { text: '0.00000' + '0000001', exact: false, decimals: 12 });
  assert.deepEqual(formatRational(rat(1n, 10n ** 12n)), { text: '0.00000' + '0000001', exact: true, decimals: 12 });
  assert.deepEqual(formatRational(rat(1n, 10n ** 11n)), { text: '0.0000' + '0000001', exact: true, decimals: 11 });
  assert.deepEqual(formatRational(rat(1n, 10n ** 13n)), { text: '0', exact: false, decimals: 0 });
  assert.deepEqual(formatRational(rat(25n, 10n)), { text: '2.5', exact: true, decimals: 1 });
  assert.deepEqual(formatRational(rat(-25n, 10n)), { text: '-2.5', exact: true, decimals: 1 });
  assert.deepEqual(formatRational(rat(-1n, 3n)), { text: '-0.33333' + '3333333', exact: false, decimals: 12 });
  assert.deepEqual(formatRational(rat(2n, 3n)), { text: '0.66666' + '6666667', exact: false, decimals: 12 });
  assert.deepEqual(formatRational(rat(1n, 3n), 3), { text: '0.333', exact: false, decimals: 3 });
  assert.deepEqual(formatRational(rat(5n, 10n), 0), { text: '1', exact: false, decimals: 0 });
  assert.deepEqual(formatRational(rat(15n, 10n), 0), { text: '2', exact: false, decimals: 0 });
  assert.deepEqual(formatRational(rat(-15n, 10n), 0), { text: '-2', exact: false, decimals: 0 });
  assert.deepEqual(formatRational(rat(123456789012345678901234567890n, 1n)), { text: '123456789012345678901234567890', exact: true, decimals: 0 });
  assert.deepEqual(formatRatio(rat(127n, 5000n)), { text: '0.0254', isDecimal: true });
  assert.deepEqual(formatRatio(rat(1n, 3n)), { text: '1/3', isDecimal: false });
  assert.deepEqual(formatRatio(rat(-7n, 2n)), { text: '-3.5', isDecimal: true });
  assert.equal(formatRational(rat(5n, 2n), 30).text, '2.5');
  // Tie seen through the converter: one hundredth of a US teaspoon in milliliters lands exactly on a half at the 13th decimal.
  const tie = convertValue('0.01', 'volume', 'tsp', 'ml');
  assert.equal(tie.resultText, '0.04928' + '9215938');
  assert.equal(tie.exact, false);
  assert.equal(tie.exactFraction, '157725491/3200000000');
  assert.equal(tie.eq, '≈');
  const below = convertValue('0.04928' + '9215937', 'volume', 'tsp', 'tsp');
  assert.equal(below.resultText, '0.04928' + '9215937');
  assert.equal(below.exact, true);
  assert.equal(below.eq, '=');
});

test('zero and signed inputs follow the documented physical rules', () => {
  for (const category of ['length', 'mass', 'area', 'volume', 'speed']) {
    const from = CATEGORIES[category].units[0].id;
    const to = CATEGORIES[category].units[CATEGORIES[category].units.length - 1].id;
    for (const zero of ['0', '-0', '+0', '0.0', '-0.000', '.0']) {
      const result = convertValue(zero, category, from, to);
      assert.equal(result.ok, true, `${category} ${zero}`);
      assert.equal(result.resultText, '0');
      assert.equal(result.inputValue, '0');
      assert.equal(result.exact, true);
      assert.equal(result.eq, '=');
    }
    for (const negative of ['-1', '-0.00000' + '0000001', '-1.5', '-100000000000000']) {
      const result = convertValue(negative, category, from, to);
      assert.equal(result.ok, false, `${category} ${negative}`);
      assert.equal(result.code, 'negative');
      assert.match(result.error, new RegExp(`^${CATEGORIES[category].label} cannot be negative`));
      assert.match(result.error, /absolute zero/);
    }
    assert.equal(convertValue('0.00000' + '0000001', category, from, to).ok, true);
  }
  // Temperature accepts negative magnitudes but never negative Kelvin.
  assert.equal(convertValue('-1', 'temperature', 'c', 'f').resultText, '30.2');
  assert.equal(convertValue('-1', 'temperature', 'c', 'f').ok, true);
  assert.equal(convertValue('-300', 'temperature', 'c', 'k').code, 'below-absolute-zero');
  assert.equal(convertValue('-1', 'temperature', 'k', 'c').code, 'below-absolute-zero');
});

test('input validation rejects blanks, non-finite, malformed and out-of-bounds values with useful messages', () => {
  const cases = [
    ['', 'blank', 'Enter a value to convert.'],
    ['   ', 'blank', 'Enter a value to convert.'],
    ['\t\n', 'blank', 'Enter a value to convert.'],
    ['Infinity', 'non-finite', 'Enter a finite decimal number; Infinity and NaN are not accepted.'],
    ['-Infinity', 'non-finite', 'Enter a finite decimal number; Infinity and NaN are not accepted.'],
    ['+inf', 'non-finite', 'Enter a finite decimal number; Infinity and NaN are not accepted.'],
    ['INFINITY', 'non-finite', 'Enter a finite decimal number; Infinity and NaN are not accepted.'],
    ['NaN', 'non-finite', 'Enter a finite decimal number; Infinity and NaN are not accepted.'],
    ['-nan', 'non-finite', 'Enter a finite decimal number; Infinity and NaN are not accepted.'],
    ['abc', 'format', 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.'],
    ['1,5', 'format', 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.'],
    ['1 000', 'format', 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.'],
    ['1e3', 'format', 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.'],
    ['3/4', 'format', 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.'],
    ['--1', 'format', 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.'],
    ['1.2.3', 'format', 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.'],
    ['.', 'format', 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.'],
    ['+', 'format', 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.'],
    ['0x10', 'format', 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.'],
    ['\u221240', 'format', 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.'],
    ['1_000', 'format', 'Use a decimal number such as 12, 0.5, -40 or +3.25; fractions, commas, exponents and spaces inside the number are not accepted.'],
    ['1000000000000000', 'bounds', 'Value is out of bounds: use at most 15 digits before the decimal point (absolute value below 10^15).'],
    ['-1000000000000000', 'bounds', 'Value is out of bounds: use at most 15 digits before the decimal point (absolute value below 10^15).'],
    ['9999999999999999', 'bounds', 'Value is out of bounds: use at most 15 digits before the decimal point (absolute value below 10^15).'],
    ['1000000000000000.0', 'bounds', 'Value is out of bounds: use at most 15 digits before the decimal point (absolute value below 10^15).'],
    ['0.12345' + '67890123', 'bounds', 'Use at most 12 decimal places.'],
    ['1.00000' + '00000000', 'bounds', 'Use at most 12 decimal places.'],
    ['123456789012345.1234567890123', 'bounds', 'Use at most 12 decimal places.'],
    ['1'.repeat(33), 'too-long', 'Input is too long: use at most 32 characters.'],
    ['0.' + '0'.repeat(30) + '1', 'too-long', 'Input is too long: use at most 32 characters.'],
    ['  ' + '1'.repeat(33) + '  ', 'too-long', 'Input is too long: use at most 32 characters.'],
  ];
  for (const [value, code, message] of cases) {
    const result = convertValue(value, 'length', 'm', 'cm');
    assert.equal(result.ok, false, JSON.stringify(value));
    assert.equal(result.code, code, JSON.stringify(value));
    assert.equal(result.error, message, JSON.stringify(value));
    assert.equal(result.category, 'length');
    assert.equal(result.fromId, 'm');
    assert.equal(result.toId, 'cm');
  }
});

test('input accepts signed decimals, flexible leading and trailing forms, and boundary lengths', () => {
  const accepted = [
    ['12', '12', '1200'],
    ['+12', '12', '1200'],
    ['0012', '12', '1200'],
    ['12.', '12', '1200'],
    ['00012.', '12', '1200'],
    ['.5', '0.5', '50'],
    ['+.5', '0.5', '50'],
    ['-0', '0', '0'],
    ['-0.000', '0', '0'],
    ['000.500', '0.5', '50'],
    ['  2.5  ', '2.5', '250'],
    ['0.1', '0.1', '10'],
    ['999999999999999', '999999999999999', '99999999999999900'],
    ['999999999999999.999999999999', '999999999999999.999999999999', '99999999999999999.9999999999'],
    ['0.00000' + '0000001', '0.00000' + '0000001', '0.0000' + '000001'],
    ['00000000000000000000000000012', '12', '1200'],
  ];
  for (const [value, inputValue, expected] of accepted) {
    const result = convertValue(value, 'length', 'm', 'cm');
    assert.equal(result.ok, true, JSON.stringify(value));
    assert.equal(result.inputValue, inputValue, JSON.stringify(value));
    assert.equal(result.resultText, expected, JSON.stringify(value));
  }
  // Exactly 32 characters made only of zeros and a 12: valid.
  const padded = `${'0'.repeat(30)}12`;
  assert.equal(padded.length, 32);
  const paddedResult = convertValue(padded, 'length', 'm', 'cm');
  assert.equal(paddedResult.ok, true);
  assert.equal(paddedResult.resultText, '1200');
  assert.equal(convertValue(`${padded}0`, 'length', 'm', 'cm').code, 'too-long');
  // The longest bounded numeric literal: sign, 15 whole digits, point and 12 decimals (29 characters).
  const maxNumeric = '-123456789012345.123456789012';
  assert.equal(maxNumeric.length, 29);
  assert.equal(convertValue(maxNumeric, 'temperature', 'c', 'c').code, 'below-absolute-zero');
  assert.equal(convertValue('+123456789012345.123456789012', 'length', 'm', 'm').resultText, '123456789012345.123456789012');
  // Leading zeros spend the 32-character limit without changing the bounded value.
  const paddedMax = `+000123456789012345.123456789012`;
  assert.equal(paddedMax.length, 32);
  assert.equal(convertValue(paddedMax, 'length', 'm', 'm').resultText, '123456789012345.123456789012');
  assert.equal(convertValue(`0${paddedMax}`, 'length', 'm', 'm').code, 'too-long');
  // A 15-digit whole part with 12 decimals in another unit is still bounded by characters.
  assert.equal(MAX_INPUT_CHARS, 32);
  assert.equal(MAX_WHOLE_DIGITS, 15);
  assert.equal(MAX_INPUT_DECIMALS, 12);
  assert.equal(MAX_OUTPUT_DECIMALS, 12);
  // Non-string inputs stringify; null and undefined behave as blank.
  assert.equal(convertValue(12, 'length', 'm', 'cm').resultText, '1200');
  assert.equal(convertValue(null, 'length', 'm', 'cm').code, 'blank');
  assert.equal(convertValue(undefined, 'length', 'm', 'cm').code, 'blank');
  assert.equal(convertValue(0, 'length', 'm', 'cm').resultText, '0');
});

test('precision notes, badges and sentences never claim exactness for rounded values', () => {
  const exact = convertValue('12', 'length', 'in', 'cm');
  assert.equal(exact.exact, true);
  assert.equal(exact.badge, 'Exact');
  assert.equal(exact.precisionLabel, 'Exact');
  assert.equal(exact.precisionNote, 'Exact result: the decimal terminates within 12 decimal places, so nothing was rounded. Fraction: 762/25 cm.');
  assert.equal(exact.eq, '=');
  assert.equal(exact.sentence, '12 in = 30.48 cm (exact).');

  const rounded = convertValue('1', 'length', 'm', 'ft');
  assert.equal(rounded.exact, false);
  assert.equal(rounded.badge, 'Rounded (12 dp)');
  assert.equal(rounded.precisionLabel, 'Rounded');
  assert.equal(rounded.resultText, '3.28083' + '9895013');
  assert.equal(rounded.eq, '≈');
  assert.equal(rounded.precisionNote, 'Rounded half-up (ties away from zero) to 12 decimal places, then trailing zeros trimmed. Exact fraction: 1250/381 ft.');
  assert.equal(rounded.sentence, '1 m ≈ 3.28083' + '9895013 ft (rounded half-up to 12 decimal places).');
  assert.match(rounded.precisionNote, /half-up/);
  assert.match(rounded.precisionNote, /1250\/381/);

  // A value that rounds to zero is still reported as rounded, not exact.
  const tiny = convertValue('0.00000' + '0000001', 'length', 'mm', 'km');
  assert.equal(tiny.resultText, '0');
  assert.equal(tiny.exact, false);
  assert.equal(tiny.eq, '≈');
  assert.match(tiny.precisionNote, /^Rounded half-up/);
  assert.match(tiny.precisionNote, /1\/1000000000000000/);

  // Exact values with trailing zeros are trimmed, and the fraction is reduced.
  const trimmed = convertValue('1.50', 'length', 'm', 'cm');
  assert.equal(trimmed.resultText, '150');
  assert.equal(trimmed.exactFraction, '150/1');
  assert.equal(trimmed.exact, true);

  // No shorter binary artifacts in any category.
  const artifacts = [
    ['0.1', 'length', 'm', 'cm', '10'],
    ['0.2', 'mass', 'kg', 'g', '200'],
    ['0.3', 'length', 'm', 'mm', '300'],
    ['1.1', 'mass', 'lb', 'kg', '0.498' + '951607'],
    ['0.1', 'temperature', 'c', 'f', '32.18'],
    ['0.2', 'temperature', 'c', 'f', '32.36'],
    ['0.3', 'speed', 'knot', 'kph', '0.5556'],
    ['0.7', 'volume', 'gal', 'l', '2.6497' + '882488'],
  ];
  for (const [value, category, from, to, expected] of artifacts) {
    const result = convertValue(value, category, from, to);
    assert.equal(result.resultText, expected, `${value} ${category} ${from}->${to}`);
    assert.equal(result.exact, true, `${value} ${category} ${from}->${to}`);
  }
});

test('explanations show the formula, worked substitution, exact factor and definitions', () => {
  const inToCm = convertValue('12', 'length', 'in', 'cm');
  assert.equal(inToCm.formula, 'result (cm) = value (in) × 0.0254 ÷ 0.01');
  assert.equal(inToCm.worked, '12 × 0.0254 ÷ 0.01 = 30.48 cm');
  assert.equal(inToCm.factorLabel, 'Exact factor');
  assert.equal(inToCm.factorText, '1 in = 2.54 cm exactly.');
  assert.equal(inToCm.definitionsLabel, 'Exact definitions');
  assert.equal(inToCm.definitionsText, '1 in = 0.0254 m; 1 cm = 0.01 m.');

  const mToFt = convertValue('1', 'length', 'm', 'ft');
  assert.equal(mToFt.formula, 'result (ft) = value (m) × 1 ÷ 0.3048');
  assert.equal(mToFt.worked, '1 × 1 ÷ 0.3048 ≈ 3.28083' + '9895013 ft');
  assert.equal(mToFt.factorText, '1 m = 1250/381 ft exactly (a repeating decimal, so the fraction is shown).');
  assert.equal(mToFt.definitionsText, '1 m = 1 m; 1 ft = 0.3048 m.');

  const kphToMph = convertValue('100', 'speed', 'kph', 'mph');
  assert.equal(kphToMph.formula, 'result (mph) = value (km/h) × 5/18 ÷ 0.44704');
  assert.equal(kphToMph.worked, '100 × 5/18 ÷ 0.44704 ≈ 62.1371' + '19223733 mph');
  assert.equal(kphToMph.factorText, '1 km/h = 15625/25146 mph exactly (a repeating decimal, so the fraction is shown).');
  assert.equal(kphToMph.definitionsText, '1 km/h = 5/18 m/s; 1 mph = 0.44704 m/s.');

  const knotToKph = convertValue('1', 'speed', 'knot', 'kph');
  assert.equal(knotToKph.formula, 'result (km/h) = value (kn) × 463/900 ÷ 5/18');
  assert.equal(knotToKph.worked, '1 × 463/900 ÷ 5/18 = 1.852 km/h');
  assert.equal(knotToKph.factorText, '1 kn = 1.852 km/h exactly.');
  assert.equal(knotToKph.definitionsText, '1 kn = 463/900 m/s; 1 km/h = 5/18 m/s.');

  const lbToKg = convertValue('1', 'mass', 'lb', 'kg');
  assert.equal(lbToKg.formula, 'result (kg) = value (lb) × 0.45359237 ÷ 1');
  assert.equal(lbToKg.factorText, '1 lb = 0.45359237 kg exactly.');
  assert.equal(lbToKg.definitionsText, '1 lb = 0.45359237 kg; 1 kg = 1 kg.');

  const acreToHa = convertValue('1', 'area', 'acre', 'ha');
  assert.equal(acreToHa.factorText, '1 acre = 0.4046' + '8564224 ha exactly.');
  assert.equal(acreToHa.definitionsText, '1 acre = 4046.8' + '564224 m²; 1 ha = 10000 m².');

  const galToTsp = convertValue('1', 'volume', 'gal', 'tsp');
  assert.equal(galToTsp.factorText, '1 US gal = 768 tsp exactly.');
  assert.equal(galToTsp.definitionsText, '1 US gal = 3.785' + '411784 L; 1 tsp = 0.004928' + '92159375 L.');

  const scales = 'K = °C + 273.15; K = (°F + 459.67) × 5/9. Both definitions are exact.';
  const points = '0 K = -273.15 °C = -459.67 °F (absolute zero); 0 °C = 32 °F = 273.15 K; 100 °C = 212 °F = 373.15 K.';
  const cToF = convertValue('100', 'temperature', 'c', 'f');
  assert.equal(cToF.formula, '°F = °C × 1.8 + 32');
  assert.equal(cToF.worked, '100 × 1.8 + 32 = 212 °F');
  assert.equal(cToF.factorLabel, 'Exact scales');
  assert.equal(cToF.factorText, scales);
  assert.equal(cToF.definitionsLabel, 'Reference points');
  assert.equal(cToF.definitionsText, points);

  const fToC = convertValue('32', 'temperature', 'f', 'c');
  assert.equal(fToC.formula, '°C = °F × 5/9 - 160/9');
  assert.equal(fToC.worked, '32 × 5/9 - 160/9 = 0 °C');
  const fToCRounded = convertValue('100', 'temperature', 'f', 'c');
  assert.equal(fToCRounded.worked, '100 × 5/9 - 160/9 ≈ 37.7777' + '77777778 °C');

  const fToK = convertValue('32', 'temperature', 'f', 'k');
  assert.equal(fToK.formula, 'K = °F × 5/9 + 45967/180');
  assert.equal(fToK.worked, '32 × 5/9 + 45967/180 = 273.15 K');

  const kToC = convertValue('0', 'temperature', 'k', 'c');
  assert.equal(kToC.formula, '°C = K - 273.15');
  assert.equal(kToC.worked, '0 - 273.15 = -273.15 °C');
  assert.equal(kToC.factorLabel, 'Exact scales');
  assert.equal(kToC.definitionsLabel, 'Reference points');

  const kToF = convertValue('0', 'temperature', 'k', 'f');
  assert.equal(kToF.formula, '°F = K × 1.8 - 459.67');
  assert.equal(kToF.worked, '0 × 1.8 - 459.67 = -459.67 °F');

  const cToK = convertValue('-273.15', 'temperature', 'c', 'k');
  assert.equal(cToK.formula, 'K = °C + 273.15');
  assert.equal(cToK.worked, '-273.15 + 273.15 = 0 K');

  // A tiny Celsius value maps to a Fahrenheit value that needs 13 decimal places, so it rounds half-up.
  const cToCRounded = convertValue('0.00000' + '0000001', 'temperature', 'c', 'f');
  assert.equal(cToCRounded.exact, false);
  assert.equal(cToCRounded.resultText, '32.0000' + '00000002');
  assert.equal(cToCRounded.worked, '0.00000' + '0000001 × 1.8 + 32 ≈ 32.0000' + '00000002 °F');
});

test('text and JSON exports carry the value, precision, assumptions and exact formats', () => {
  assert.deepEqual(EXPORT_NAMES, { text: 'unitwise-conversion.txt', json: 'unitwise-conversion.json' });
  assert.deepEqual(EXPORT_MIME, { text: 'text/plain;charset=utf-8', json: 'application/json;charset=utf-8' });
  assert.equal(ASSUMPTIONS.length, 10);
  assert.ok(ASSUMPTIONS.every((line) => typeof line === 'string' && line.length > 20 && !line.includes('\n')));

  const exact = convertValue('12', 'length', 'in', 'cm');
  const exports = buildExports(exact);
  assert.deepEqual(Object.keys(exports), ['text', 'json']);
  const expectedLines = [
    'Unitwise conversion',
    'Category: Length',
    'Input: 12 in',
    'Result: 30.48 cm',
    'Precision: Exact result: the decimal terminates within 12 decimal places, so nothing was rounded. Fraction: 762/25 cm.',
    'Accurate: yes (exact)',
    'Formula: result (cm) = value (in) × 0.0254 ÷ 0.01',
    'Worked: 12 × 0.0254 ÷ 0.01 = 30.48 cm',
    'Exact factor: 1 in = 2.54 cm exactly.',
    'Exact definitions: 1 in = 0.0254 m; 1 cm = 0.01 m.',
    '',
    'Assumptions:',
    ...ASSUMPTIONS.map((line) => `- ${line}`),
    '',
  ];
  assert.equal(exports.text, expectedLines.join('\n'));
  assert.equal(exports.text.endsWith('\n'), true);
  assert.equal(exports.text.includes('\r'), false);
  assert.equal(exports.text, buildTextExport(exact));

  const json = JSON.parse(exports.json);
  assert.equal(exports.json, `${JSON.stringify(json, null, 2)}\n`);
  assert.deepEqual(json, {
    tool: 'Unitwise',
    schemaVersion: 1,
    category: 'length',
    categoryLabel: 'Length',
    input: { value: '12', unitId: 'in', unit: 'in', unitName: 'Inch' },
    output: { value: '30.48', unitId: 'cm', unit: 'cm', unitName: 'Centimeter' },
    accurate: true,
    exactFraction: { numerator: '762', denominator: '25', unit: 'cm' },
    precision: exact.precisionNote,
    rounding: { mode: 'half-up, ties away from zero', maxDecimalPlaces: 12, applied: false },
    explanation: {
      formula: 'result (cm) = value (in) × 0.0254 ÷ 0.01',
      worked: '12 × 0.0254 ÷ 0.01 = 30.48 cm',
      factorLabel: 'Exact factor',
      factor: '1 in = 2.54 cm exactly.',
      definitionsLabel: 'Exact definitions',
      definitions: '1 in = 0.0254 m; 1 cm = 0.01 m.',
    },
    assumptions: [...ASSUMPTIONS],
  });
  assert.equal(exports.json.endsWith('\n'), true);

  // Rounded conversion: text uses ≈, JSON marks rounding as applied and keeps the exact fraction.
  const rounded = convertValue('1', 'length', 'm', 'ft');
  const roundedText = buildTextExport(rounded);
  assert.ok(roundedText.includes('Result: 3.28083' + '9895013 ft\n'));
  assert.ok(roundedText.includes('Accurate: no (rounded half-up, ties away from zero)\n'));
  assert.ok(roundedText.includes('Worked: 1 × 1 ÷ 0.3048 ≈ 3.28083' + '9895013 ft\n'));
  assert.ok(roundedText.includes('Exact fraction: 1250/381 ft.'));
  const roundedJson = JSON.parse(buildJsonExport(rounded));
  assert.equal(roundedJson.accurate, false);
  assert.deepEqual(roundedJson.rounding, { mode: 'half-up, ties away from zero', maxDecimalPlaces: 12, applied: true });
  assert.deepEqual(roundedJson.exactFraction, { numerator: '1250', denominator: '381', unit: 'ft' });
  assert.equal(roundedJson.output.value, '3.28083' + '9895013');

  // Negative temperature exports keep the sign in JSON numbers-as-strings and fractions.
  const absoluteZero = convertValue('0', 'temperature', 'k', 'f');
  const tempText = buildTextExport(absoluteZero);
  assert.ok(tempText.includes('Category: Temperature\nInput: 0 K\nResult: -459.67 °F\n'));
  assert.ok(tempText.includes('Exact scales: K = °C + 273.15; K = (°F + 459.67) × 5/9. Both definitions are exact.\n'));
  assert.ok(tempText.includes('Reference points: 0 K = -273.15 °C = -459.67 °F (absolute zero);'));
  const tempJson = JSON.parse(buildJsonExport(absoluteZero));
  assert.deepEqual(tempJson.input, { value: '0', unitId: 'k', unit: 'K', unitName: 'Kelvin' });
  assert.deepEqual(tempJson.output, { value: '-459.67', unitId: 'f', unit: '°F', unitName: 'Degree Fahrenheit' });
  assert.deepEqual(tempJson.exactFraction, { numerator: '-45967', denominator: '100', unit: '°F' });
  assert.equal(tempJson.category, 'temperature');
  assert.equal(tempJson.rounding.applied, false);

  // Volume export keeps "US fl oz" intact as JSON strings.
  const volume = buildJsonExport(convertValue('1', 'volume', 'gal', 'floz'));
  assert.equal(JSON.parse(volume).output.unit, 'US fl oz');
  assert.equal(JSON.parse(volume).output.value, '128');
  assert.equal(JSON.parse(volume).input.unit, 'US gal');

  // Assumptions mention the exact standards and physical rules.
  const joined = ASSUMPTIONS.join('\n');
  for (const fragment of ['BigInt', 'half-up', 'ties away from zero', '12 decimal places', '0 K = -273.15 °C = -459.67 °F', '1 in = 25.4 mm', '1 lb = 0.45359237 kg', '1 US gallon = 231 in³ = 473176473/125000000 L', '1 knot (kn) = 1.852 km/h', 'no network, storage, accounts or automatic saving']) {
    assert.ok(joined.includes(fragment), `assumptions include ${fragment}`);
  }

  // Invalid or missing conversions cannot be exported.
  for (const bad of [null, undefined, {}, { ok: false, error: 'x' }, convertValue('', 'length', 'm', 'ft')]) {
    assert.throws(() => buildTextExport(bad), TypeError);
    assert.throws(() => buildJsonExport(bad), TypeError);
    assert.throws(() => buildExports(bad), TypeError);
  }
});

test('assumption text matches the exported behaviour for every category', () => {
  const category = convertValue('1', 'mass', 'lb', 'kg');
  const text = buildTextExport(category);
  const json = buildJsonExport(category);
  for (const line of ASSUMPTIONS) {
    assert.ok(text.includes(`- ${line}\n`), 'text includes assumption');
    assert.ok(json.includes(JSON.stringify(line)), 'json includes assumption');
  }
  // Every category converts its own example and can be exported.
  for (const id of CATEGORY_ORDER) {
    const { from, to, value } = CATEGORIES[id].example;
    const result = convertValue(value, id, from, to);
    assert.equal(result.ok, true);
    assert.equal(result.categoryLabel, CATEGORIES[id].label);
    const out = buildExports(result);
    assert.equal(JSON.parse(out.json).category, id);
    assert.ok(out.text.includes(`Category: ${CATEGORIES[id].label}\n`));
  }
});
