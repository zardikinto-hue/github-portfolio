import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
const require = createRequire(import.meta.url);
const { PRESETS, LIMITS, validateDecimal, getPaperSize, validateInputs, calculateLayout, calculateFitScale, generateCss, formatNumber } = require('../paperdesk.js');
const base = Object.freeze({ preset: 'a4', orientation: 'portrait', marginTop: 10, marginRight: 10, marginBottom: 10, marginLeft: 10, contentWidth: 180, contentHeight: 250, scale: 100 });
const input = (overrides = {}) => ({ ...base, ...overrides });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`);

for (const [preset, width, height] of [['a0', 841, 1189], ['a1', 594, 841], ['a2', 420, 594], ['a3', 297, 420], ['a4', 210, 297], ['a5', 148, 210], ['a6', 105, 148], ['letter', 215.9, 279.4], ['legal', 215.9, 355.6], ['tabloid', 279.4, 431.8]]) {
  test(`${preset}: exact portrait and landscape dimensions in mm`, () => {
    assert.deepEqual([getPaperSize(preset).width, getPaperSize(preset).height], [width, height]);
    assert.deepEqual([getPaperSize(preset, 'landscape').width, getPaperSize(preset, 'landscape').height], [height, width]);
    const result = calculateLayout(input({ preset, orientation: 'landscape' }));
    near(result.usableMm.width, height - 20);
    near(result.usableMm.height, width - 20);
    assert.match(generateCss(input({ preset, orientation: 'landscape' })), new RegExp(`size: ${height}mm ${width}mm;`, 'u'));
  });
}

test('default geometry reports all remaining space and uncovered area', () => {
  const result = calculateLayout(base);
  assert.deepEqual(result.usableMm, { width: 190, height: 277 });
  assert.deepEqual(result.scaledMm, { width: 180, height: 250 });
  assert.deepEqual(result.freeMm, { width: 10, height: 27 });
  assert.deepEqual(result.extraMarginMm, { horizontal: 5, vertical: 13.5 });
  assert.deepEqual(result.remainingMarginsMm, { top: 23.5, right: 15, bottom: 23.5, left: 15 });
  assert.equal(result.usableAreaText, '52630');
  assert.equal(result.unusedAreaText, '7630');
  assert.equal(result.fits, true);
});
test('zero margins and exact edge contact are valid', () => {
  const result = calculateLayout(input({ marginTop: 0, marginRight: 0, marginBottom: 0, marginLeft: 0, contentWidth: 210, contentHeight: 297 }));
  assert.equal(result.fits, true);
  assert.deepEqual(result.remainingMarginsMm, { top: 0, right: 0, bottom: 0, left: 0 });
  assert.equal(result.unusedAreaText, '0');
  assert.equal(result.fitScale, 100);
});
test('asymmetric margins center content within the usable rectangle', () => {
  const result = calculateLayout(input({ marginLeft: 5, marginRight: 25, marginTop: 20, marginBottom: 7, contentWidth: 100, contentHeight: 100 }));
  assert.deepEqual(result.usableMm, { width: 180, height: 270 });
  assert.deepEqual(result.remainingMarginsMm, { left: 45, right: 65, top: 105, bottom: 92 });
});
test('margins that consume or exceed a dimension are invalid on both fields', () => {
  for (const pair of [{ marginLeft: 105, marginRight: 105 }, { marginLeft: 210 }, { marginTop: 297, marginBottom: 0 }, { marginTop: 2000 }]) {
    const state = input(pair);
    assert.equal(validateInputs(state).valid, false);
    assert.throws(() => calculateLayout(state), RangeError);
    assert.throws(() => generateCss(state), RangeError);
  }
  assert.ok(validateInputs(input({ marginLeft: 200, marginRight: 10 })).errors.marginLeft);
  assert.ok(validateInputs(input({ marginLeft: 200, marginRight: 10 })).errors.marginRight);
});
test('a hundredth of a millimeter of usable width remains valid', () => {
  const result = calculateLayout(input({ marginLeft: 200, marginRight: 9.99, contentWidth: 0.01 }));
  assert.equal(result.usableMm.width, 0.01);
  assert.equal(result.fits, true);
});
test('scale percent changes both dimensions, not paper or margins', () => {
  const result = calculateLayout(input({ scale: 50 }));
  assert.equal(result.scaleFactor, 0.5);
  assert.deepEqual(result.scaledMm, { width: 90, height: 125 });
  assert.deepEqual(result.usableMm, { width: 190, height: 277 });
  assert.equal(calculateLayout(input({ scale: 400 })).scaleFactor, 4);
  assert.equal(calculateLayout(input({ scale: 10 })).scaleFactor, 0.1);
});
test('overflow reports both axes and signed paper-edge clearance', () => {
  const result = calculateLayout(input({ scale: 200 }));
  assert.equal(result.fits, false);
  assert.deepEqual(result.overflowMm, { width: 170, height: 223 });
  assert.deepEqual(result.freeMm, { width: -170, height: -223 });
  assert.deepEqual(result.remainingMarginsMm, { top: -101.5, right: -75, bottom: -101.5, left: -75 });
  assert.equal(result.unusedAreaText, '0');
});
test('one-axis overflow leaves a precisely measured uncovered strip', () => {
  const result = calculateLayout(input({ contentWidth: 200, contentHeight: 100 }));
  assert.deepEqual(result.overflowMm, { width: 10, height: 0 });
  assert.equal(result.unusedAreaMm2, 33630);
  assert.equal(result.unusedAreaText, '33630');
});
test('fit uses the limiting ratio and never mutates scale or input', () => {
  const state = Object.freeze(input({ contentWidth: 400, contentHeight: 100, scale: 100 }));
  assert.equal(calculateFitScale(state), 47.5);
  assert.equal(calculateLayout(state).applicableFitScale, 47.5);
  assert.equal(state.scale, 100);
  assert.equal(calculateFitScale(input({ contentWidth: 100, contentHeight: 400 })), 69.25);
});
test('applicable fit floors to two places and cannot introduce overflow', () => {
  const result = calculateLayout(input({ contentWidth: 300, contentHeight: 100 }));
  near(result.fitScale, 63.333333333333336);
  assert.equal(result.applicableFitScale, 63.33);
  assert.equal(calculateLayout(input({ contentWidth: 300, contentHeight: 100, scale: result.applicableFitScale })).fits, true);
});
test('fit reports limits honestly without clamping the theoretical ratio', () => {
  const small = calculateLayout(input({ contentWidth: 1, contentHeight: 1 }));
  assert.equal(small.fitScale, 19000);
  assert.equal(small.applicableFitScale, 400);
  const large = calculateLayout(input({ contentWidth: LIMITS.contentMax, contentHeight: LIMITS.contentMax }));
  assert.equal(large.fitScale, 0.95);
  assert.equal(large.applicableFitScale, null);
  assert.equal(calculateLayout(input({ contentWidth: 1900, contentHeight: 2770 })).applicableFitScale, 10);
});
test('fixed decimal arithmetic preserves scaled dimensions and half-micro margins', () => {
  const result = calculateLayout(input({ contentWidth: 10.01, contentHeight: 20.01, scale: 33.33 }));
  assert.equal(result.scaledMm.width, 3.336333);
  assert.equal(result.scaledMm.height, 6.669333);
  assert.equal(result.remainingMarginsMm.left, 103.331_833_5);
  assert.equal(formatNumber(result.remainingMarginsMm.left), '103.331' + '8335');
  assert.equal(result.unusedAreaText, '52607.748884224111');
});
test('decimal validation accepts only finite bounded ordinary decimals', () => {
  for (const value of [0.01, 10.5, '10.50', '.25', ' 12.25 ', 20000]) assert.equal(validateDecimal(value, 0.01, 20000).valid, true, String(value));
  for (const value of ['', ' ', '1e2', '0x10', '1,5', '1.001', '1.', '+1', '-1', 'Infinity', NaN, Infinity, -Infinity, null, undefined, {}, [], true, 0.001, 20000.01, '0'.repeat(33)]) assert.equal(validateDecimal(value, 0.01, 20000).valid, false, String(value));
});
test('all numeric fields reject empty, nonfinite, excess precision and out-of-bound values', () => {
  for (const field of ['marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'contentWidth', 'contentHeight', 'scale']) {
    for (const value of ['', NaN, Infinity, -Infinity, 'NaN', '1e2', '10.001', -1]) {
      assert.equal(validateInputs(input({ [field]: value })).valid, false, `${field}: ${String(value)}`);
    }
  }
  for (const change of [{ scale: 9.99 }, { scale: 400.01 }, { contentWidth: 0 }, { contentHeight: 20000.01 }, { marginTop: 2000.01 }]) assert.equal(validateInputs(input(change)).valid, false);
});
test('unknown presets, prototype keys and invalid orientation modes reject', () => {
  for (const preset of ['A4', 'a7', '__proto__', 'toString', null, {}]) {
    assert.equal(validateInputs(input({ preset })).valid, false);
    assert.throws(() => getPaperSize(preset), RangeError);
  }
  for (const orientation of ['', 'auto', 'Portrait', 'cover', 0, null]) {
    assert.equal(validateInputs(input({ orientation })).valid, false);
    assert.throws(() => getPaperSize('a4', orientation), RangeError);
    assert.throws(() => generateCss(input({ orientation })), RangeError);
  }
  for (const value of [null, undefined, [], '', 100]) assert.equal(validateInputs(value).valid, false);
});
test('CSS exports explicit page mm, ordered margins and centered scaled content', () => {
  const css = generateCss(input({ preset: 'letter', orientation: 'landscape', marginTop: 1.25, marginRight: 2.5, marginBottom: 3.75, marginLeft: 4, scale: 125 }));
  assert.match(css, /@page \{\n  size: 279\.4mm 215\.9mm;\n  margin: 1\.25mm 2\.5mm 3\.75mm 4mm;/u);
  assert.match(css, /@media print/u);
  assert.match(css, /width: 272\.9mm;\n    height: 210\.9mm;/u);
  assert.match(css, /left: 23\.95mm;/u);
  assert.match(css, /top: -50\.8mm;/u);
  assert.match(css, /transform: scale\(1\.25\)/u);
  assert.match(css, /width: 180mm;\n    height: 250mm;/u);
  assert.doesNotMatch(css, /undefined|NaN|Infinity|https?:|@import/u);
});
test('pure API leaves mutable callers and immutable presets unchanged', () => {
  const state = input();
  const before = structuredClone(state);
  generateCss(state); calculateLayout(state); validateInputs(state);
  assert.deepEqual(state, before);
  assert.equal(Object.isFrozen(PRESETS), true);
  assert.equal(Object.isFrozen(PRESETS.a4), true);
  assert.throws(() => { PRESETS.a4.width = 0; }, TypeError);
});
