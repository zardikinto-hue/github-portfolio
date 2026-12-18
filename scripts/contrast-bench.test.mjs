import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { parseHex, relativeLuminance, contrastRatio, contrastLevels, buildCss } = require('../contrast-bench.js');

test('parses short and long sRGB hex without alpha', () => {
  assert.deepEqual(parseHex('#AbC'), { r: 170, g: 187, b: 204, hex: '#AABBCC' });
  assert.deepEqual(parseHex('123456'), { r: 18, g: 52, b: 86, hex: '#123456' });
  assert.equal(parseHex(' #fff ')?.hex, '#FFFFFF');
  for (const value of ['', '#', '#12', '#1234', '#12345', '#1234567', '#GGG', null, 123]) assert.equal(parseHex(value), null);
});

test('uses exact sRGB transfer and WCAG relative luminance', () => {
  assert.equal(relativeLuminance('#000000'), 0);
  assert.equal(relativeLuminance('#FFFFFF'), 1);
  assert.equal(relativeLuminance('#777777'), 0.184474994500441);
  assert.equal(relativeLuminance('#GGG'), null);
});

test('returns the known 21:1 black and white ratio and 1:1 for equal colors', () => {
  assert.equal(contrastRatio('#000', '#fff'), 21);
  assert.equal(contrastRatio('#336699', '#336699'), 1);
  assert.equal(contrastRatio('#12GG00', '#FFFFFF'), null);
});

test('is symmetric and keeps the gamma-corrected gray boundary examples', () => {
  const first = contrastRatio('#767676', '#FFFFFF');
  const reverse = contrastRatio('#FFFFFF', '#767676');
  assert.equal(first, reverse);
  assert.ok(first > 4.5);
  assert.ok(contrastRatio('#777777', '#FFFFFF') < 4.5);
});

test('applies WCAG AA and AAA thresholds to the unrounded ratio', () => {
  assert.deepEqual(contrastLevels(4.5), { normalAA: true, normalAAA: false, largeAA: true, largeAAA: true });
  assert.deepEqual(contrastLevels(3), { normalAA: false, normalAAA: false, largeAA: true, largeAAA: false });
  assert.deepEqual(contrastLevels(7), { normalAA: true, normalAAA: true, largeAA: true, largeAAA: true });
  assert.equal(contrastLevels(4.499999).normalAA, false);
  assert.equal(contrastLevels(2.999999).largeAA, false);
  assert.equal(contrastLevels(6.999999).normalAAA, false);
});

test('builds export CSS from normalized valid colors and rejects invalid input', () => {
  assert.equal(buildCss('#abc', '#123456'), ':root {\n  --contrast-foreground: #AABBCC;\n  --contrast-background: #123456;\n}\n\n.contrast-sample {\n  color: var(--contrast-foreground);\n  background-color: var(--contrast-background);\n}');
  assert.equal(buildCss('#1234', '#FFFFFF'), null);
});
