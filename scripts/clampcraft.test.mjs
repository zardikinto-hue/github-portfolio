import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { LIMITS, MIN_VIEWPORT_SPAN, formatCssNumber, calculateClamp, evaluateClamp, buildCss } = require('../clampcraft.js');

const defaults = { minSize: 16, maxSize: 24, minViewport: 360, maxViewport: 1440 };

test('calculates the requested endpoints and clamps outside the fluid range', () => {
  const result = calculateClamp(defaults);
  assert.equal(result.valid, true);
  assert.equal(evaluateClamp(result, 360), 16);
  assert.equal(evaluateClamp(result, 1440), 24);
  assert.equal(evaluateClamp(result, 768), 19.022222222222222);
  assert.equal(evaluateClamp(result, 200), 16);
  assert.equal(evaluateClamp(result, 2000), 24);
  assert.match(result.css, /^clamp\(16px, calc\(13\.33333333px \+ 0\.74074074vw\), 24px\)$/);
});

test('keeps fractional endpoints and serializes readable coefficient precision', () => {
  const result = calculateClamp({ minSize: 12.25, maxSize: 28.75, minViewport: 390, maxViewport: 1440 });
  assert.equal(result.valid, true);
  assert.equal(result.css, 'clamp(12.25px, calc(6.12142857px + 1.57142857vw), 28.75px)');
  assert.equal(formatCssNumber(2.5), '2.5');
  assert.equal(formatCssNumber(2.1234_56789), '2.12345679');
  assert.equal(formatCssNumber(-0), '0');
});

test('writes a negative intercept with valid CSS calc signs', () => {
  const result = calculateClamp({ minSize: 0, maxSize: 8, minViewport: 100, maxViewport: 200 });
  assert.equal(result.valid, true);
  assert.equal(result.css, 'clamp(0px, calc(-8px + 8vw), 8px)');
  assert.equal(evaluateClamp(result, 100), 0);
  assert.equal(evaluateClamp(result, 200), 8);
});

test('allows equal size endpoints as a constant fluid value', () => {
  const result = calculateClamp({ minSize: 18, maxSize: 18, minViewport: 320, maxViewport: 1280 });
  assert.equal(result.valid, true);
  assert.equal(result.slope, 0);
  assert.equal(result.css, 'clamp(18px, calc(18px + 0vw), 18px)');
  assert.equal(evaluateClamp(result, 800), 18);
});

test('rejects missing, malformed, and non-finite numbers with field details', () => {
  for (const value of ['', '   ', 'twelve', 'Infinity', '1px', null, Number.NaN, Number.POSITIVE_INFINITY]) {
    const result = calculateClamp({ ...defaults, minSize: value });
    assert.equal(result.valid, false, `expected ${String(value)} to fail`);
    assert.equal(result.css, null);
    assert.ok(result.errors.some((error) => error.fields.includes('minSize')));
  }
  assert.equal(evaluateClamp(calculateClamp(defaults), 'wide'), null);
});

test('rejects descending sizes and degenerate or descending viewport ranges', () => {
  const descendingSize = calculateClamp({ ...defaults, minSize: 30, maxSize: 20 });
  assert.equal(descendingSize.valid, false);
  assert.match(descendingSize.errors[0].message, /Maximum size/);
  assert.ok(descendingSize.errors[0].fields.includes('minSize'));

  for (const maxViewport of [360, 300]) {
    const result = calculateClamp({ ...defaults, maxViewport });
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((error) => error.fields.includes('minViewport') && error.fields.includes('maxViewport')));
  }
  assert.equal(MIN_VIEWPORT_SPAN, 1);
  const narrow = calculateClamp({ minSize: 0, maxSize: 100, minViewport: 9999.5, maxViewport: 10000 });
  assert.equal(narrow.valid, false);
  assert.ok(narrow.errors.some((error) => error.fields.includes('minViewport') && error.fields.includes('maxViewport')));
  assert.equal(calculateClamp({ minSize: 0, maxSize: 100, minViewport: 9999, maxViewport: 10000 }).valid, true);
});

test('enforces documented finite numeric bounds for every field', () => {
  assert.deepEqual(LIMITS.minSize, { min: 0, max: 1000, unit: 'px' });
  const invalidCases = [
    ['minSize', -0.01], ['minSize', 1000.01],
    ['maxSize', -0.01], ['maxSize', 1000.01],
    ['minViewport', 0], ['minViewport', 10000.01],
    ['maxViewport', 0], ['maxViewport', 10000.01],
  ];
  for (const [field, value] of invalidCases) {
    const result = calculateClamp({ ...defaults, [field]: value });
    assert.equal(result.valid, false, `${field}=${value} should be outside its bounds`);
    assert.ok(result.errors.some((error) => error.fields.includes(field)));
  }
});

test('builds a complete rule for supported size properties and refuses invalid exports', () => {
  assert.equal(buildCss(defaults), `.fluid-value {\n  font-size: ${calculateClamp(defaults).css};\n}`);
  assert.equal(buildCss(defaults, 'padding'), buildCss(defaults).replace('font-size:', 'padding:'));
  assert.equal(buildCss(defaults, 'color'), null);
  assert.equal(buildCss({ ...defaults, maxViewport: defaults.minViewport }), null);
});
