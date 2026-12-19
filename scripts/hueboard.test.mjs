import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { parseHex, hslToRgb, relativeLuminance, contrastRatio, generatePalette, buildCss } = require('../hueboard.js');

test('accepts only strict three or six digit sRGB hex with a required hash', () => {
  assert.deepEqual(parseHex('#AbC'), { r: 170, g: 187, b: 204, hex: '#AABBCC' });
  assert.deepEqual(parseHex('#123456'), { r: 18, g: 52, b: 86, hex: '#123456' });
  for (const value of ['', '#', '123456', ' #fff', '#fff ', '#fff\n', '#fff\r', '#fff\u2028', '#12', '#1234', '#12345', '#1234567', '#GGG', '#12GG00', null, 123]) {
    assert.equal(parseHex(value), null, `reject ${String(value)}`);
  }
});

test('converts bounded HSL to deterministically rounded RGB and uppercase hex', () => {
  assert.deepEqual(hslToRgb(0, 1, 0.5), { r: 255, g: 0, b: 0, hex: '#FF0000' });
  assert.deepEqual(hslToRgb(360, 1, 0.5), { r: 255, g: 0, b: 0, hex: '#FF0000' });
  assert.deepEqual(hslToRgb(180, 1, 0.5), { r: 0, g: 255, b: 255, hex: '#00FFFF' });
  assert.deepEqual(hslToRgb(220, 0, 0.5), { r: 128, g: 128, b: 128, hex: '#808080' });
  for (const args of [[-1, 0, 0], [361, 0, 0], [0, -0.01, 0.5], [0, 1.01, 0.5], [0, 0.5, -0.1], [0, 0.5, 1.1], [NaN, 0, 0]]) {
    assert.equal(hslToRgb(...args), null);
  }
});

test('uses WCAG sRGB linearization and luminance weights', () => {
  assert.equal(relativeLuminance('#000000'), 0);
  assert.equal(relativeLuminance('#FFFFFF'), 1);
  assert.equal(relativeLuminance('#777777'), 0.184474994500441);
  assert.equal(relativeLuminance('#GGG'), null);
  assert.equal(relativeLuminance({ r: 256, g: 0, b: 0 }), null);
});

test('computes the known 21:1 black and white ratio and symmetric pair ratios', () => {
  assert.equal(contrastRatio('#000000', '#FFFFFF'), 21);
  assert.equal(contrastRatio('#336699', '#336699'), 1);
  assert.equal(contrastRatio('#12GG00', '#FFFFFF'), null);
  assert.equal(contrastRatio('#767676', '#FFFFFF'), contrastRatio('#FFFFFF', '#767676'));
});

test('creates eleven equal HSL lightness steps with stable achromatic behavior', () => {
  const palette = generatePalette('#0D0F10');
  assert.equal(palette.length, 11);
  assert.equal(palette[0].lightness, 0.04);
  assert.equal(palette[10].lightness, 0.96);
  assert.deepEqual(palette.map((token) => token.lightness), [0.04, 0.132, 0.224, 0.316, 0.408, 0.5, 0.592, 0.684, 0.776, 0.868, 0.96]);
  assert.match(palette[0].hex, /^#0[789A-F][\dA-F]{4}$/);
  assert.ok(palette[10].hex.startsWith('#F'));
  assert.equal(generatePalette('#FFFFFF').every((token) => token.hex.slice(1, 3) === token.hex.slice(3, 5) && token.hex.slice(3, 5) === token.hex.slice(5, 7)), true);
  assert.equal(generatePalette('FFFFFF'), null);
  assert.equal(generatePalette('#1234'), null);
});

test('calculates both WCAG foreground contrasts and recommends the stronger one', () => {
  for (const token of generatePalette('#167B73')) {
    assert.equal(token.contrastOnBlack, contrastRatio(token.hex, '#000000'));
    assert.equal(token.contrastOnWhite, contrastRatio(token.hex, '#FFFFFF'));
    assert.equal(token.recommendedForeground, token.contrastOnBlack >= token.contrastOnWhite ? 'black' : 'white');
    assert.equal(token.recommendedContrast, Math.max(token.contrastOnBlack, token.contrastOnWhite));
    assert.ok(token.recommendedContrast >= 4.5);
  }
});

test('exports only validated palette tokens as CSS custom properties', () => {
  const palette = generatePalette('#0D0F10');
  const css = buildCss(palette);
  assert.match(css, /^:root \{/);
  assert.match(css, /--hueboard-01: #[\dA-F]{6};/);
  assert.match(css, /--hueboard-01-foreground: #(?:000000|FFFFFF);/);
  assert.match(css, /--hueboard-11: #[\dA-F]{6};/);
  assert.equal((css.match(/--hueboard-\d{2}:/g) ?? []).length, 11);
  assert.equal((css.match(/-foreground:/g) ?? []).length, 11);
  assert.equal(buildCss([]), null);
  assert.equal(buildCss(palette.slice(1)), null);
  const malformed = palette.map((token) => ({ ...token }));
  malformed[4].hex = '#12GG00';
  assert.equal(buildCss(malformed), null);
});
