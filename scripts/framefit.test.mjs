import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  MIN_DIMENSION,
  MAX_DIMENSION,
  validateDimension,
  validatePosition,
  validateInputs,
  getAspectRatio,
  formatAspectRatio,
  calculateLayout,
  generateCss,
} = require('../framefit.js');

const base = Object.freeze({
  sourceWidth: 1600,
  sourceHeight: 900,
  boxWidth: 640,
  boxHeight: 480,
  positionX: 50,
  positionY: 50,
  mode: 'cover',
});

test('dimension validation accepts bounded positive finite numbers and decimal strings', () => {
  assert.deepEqual(validateDimension(1), { valid: true, value: 1, error: '' });
  assert.equal(validateDimension(String(MIN_DIMENSION)).valid, true);
  assert.equal(validateDimension(MAX_DIMENSION).valid, true);
  assert.equal(validateDimension(' 12.5 ').value, 12.5);
});

test('dimension validation rejects zero, negative, blank, non-finite, and out-of-range values', () => {
  for (const value of [0, -1, '', '   ', NaN, Infinity, -Infinity, null, true, '1px', '0x10', '0b10', MIN_DIMENSION / 2, MAX_DIMENSION + 1]) {
    assert.equal(validateDimension(value).valid, false, `expected ${String(value)} to be rejected`);
  }
});

test('position validation includes both endpoints and rejects values outside 0..100', () => {
  assert.equal(validatePosition(0).valid, true);
  assert.equal(validatePosition(100).valid, true);
  assert.equal(validatePosition('37.5').value, 37.5);
  for (const value of [-0.01, 100.01, '', NaN, Infinity, null]) assert.equal(validatePosition(value).valid, false);
});

test('input validation reports each invalid field and unsupported fit modes', () => {
  const result = validateInputs({ ...base, sourceWidth: 0, boxHeight: Infinity, positionX: 101, mode: 'stretch' });
  assert.equal(result.valid, false);
  assert.deepEqual(Object.keys(result.errors).sort(), ['boxHeight', 'mode', 'positionX', 'sourceWidth']);
  assert.equal(validateInputs(base).valid, true);
});

test('aspect ratios retain non-square geometry and emit reduced stable CSS terms', () => {
  assert.equal(getAspectRatio(1600, 900), 16 / 9);
  assert.equal(formatAspectRatio(640, 480), '4 / 3');
  assert.equal(formatAspectRatio(105, 60), '7 / 4');
  assert.equal(formatAspectRatio(0.3, 0.2), '3 / 2');
  assert.throws(() => getAspectRatio(0, 10), RangeError);
});

test('contain scales the image inside the box without cropping', () => {
  const result = calculateLayout({ ...base, mode: 'contain' });
  assert.equal(result.valid, true);
  assert.equal(result.renderedWidth, 640);
  assert.equal(result.renderedHeight, 360);
  assert.equal(result.overflowX, 0);
  assert.equal(result.overflowY, 0);
  assert.equal(result.visibleSourceArea, 1);
});

test('cover fills the box, reports crop overflow, and estimates the visible source area', () => {
  const result = calculateLayout({ ...base, mode: 'cover' });
  assert.equal(result.renderedWidth, 480 * 16 / 9);
  assert.equal(result.renderedHeight, 480);
  assert.equal(result.overflowX, 480 * 16 / 9 - 640);
  assert.equal(result.overflowY, 0);
  assert.equal(result.visibleSourceArea, 0.75);
  assert.equal(result.visibleSourceAreaPercent, 75);
});

test('fill stretches to the box and keeps all source area visible', () => {
  const result = calculateLayout({ ...base, mode: 'fill' });
  assert.equal(result.renderedWidth, 640);
  assert.equal(result.renderedHeight, 480);
  assert.equal(result.overflowX, 0);
  assert.equal(result.visibleSourceArea, 1);
});

test('none preserves intrinsic dimensions and positions crop on both axes', () => {
  const result = calculateLayout({ ...base, mode: 'none', positionX: 0, positionY: 100 });
  assert.equal(result.renderedWidth, 1600);
  assert.equal(result.renderedHeight, 900);
  assert.equal(result.overflowX, 960);
  assert.equal(result.overflowY, 420);
  assert.equal(result.visibleSourceArea, (640 / 1600) * (480 / 900));
  assert.equal(result.offsetX, 0);
  assert.equal(result.offsetY, -420);
});

test('scale-down picks the smaller of intrinsic size and contain size', () => {
  const scaled = calculateLayout({ ...base, mode: 'scale-down' });
  assert.equal(scaled.renderedWidth, 640);
  assert.equal(scaled.renderedHeight, 360);
  const intrinsic = calculateLayout({ ...base, sourceWidth: 320, sourceHeight: 180, mode: 'scale-down' });
  assert.equal(intrinsic.renderedWidth, 320);
  assert.equal(intrinsic.renderedHeight, 180);
});

test('contain, cover, and fill handle matching and inverse non-square ratios', () => {
  const matching = calculateLayout({ ...base, sourceWidth: 4, sourceHeight: 3, boxWidth: 800, boxHeight: 600, mode: 'cover' });
  assert.equal(matching.renderedWidth, 800);
  assert.equal(matching.renderedHeight, 600);
  const inverseContain = calculateLayout({ ...base, sourceWidth: 3, sourceHeight: 4, boxWidth: 800, boxHeight: 600, mode: 'contain' });
  const inverseCover = calculateLayout({ ...base, sourceWidth: 3, sourceHeight: 4, boxWidth: 800, boxHeight: 600, mode: 'cover' });
  assert.deepEqual([inverseContain.renderedWidth, inverseContain.renderedHeight], [450, 600]);
  assert.deepEqual([inverseCover.renderedWidth, inverseCover.renderedHeight], [800, 1066.6666666666667]);
});

test('object position controls calculated offsets for cropped and letterboxed images', () => {
  const cover = calculateLayout({ ...base, mode: 'cover', positionX: 0, positionY: 100 });
  assert.equal(cover.offsetX, 0);
  assert.equal(cover.offsetY, 0);
  const contain = calculateLayout({ ...base, mode: 'contain', positionX: 0, positionY: 100 });
  assert.equal(contain.offsetX, 0);
  assert.equal(contain.offsetY, 120);
});

test('extreme valid bounds keep all geometry finite', () => {
  const result = calculateLayout({
    sourceWidth: MIN_DIMENSION,
    sourceHeight: MAX_DIMENSION,
    boxWidth: MAX_DIMENSION,
    boxHeight: MIN_DIMENSION,
    positionX: 100,
    positionY: 0,
    mode: 'cover',
  });
  assert.equal(result.valid, true);
  for (const key of ['aspectRatio', 'renderedWidth', 'renderedHeight', 'overflowX', 'overflowY', 'visibleSourceArea', 'offsetX', 'offsetY']) {
    assert.equal(Number.isFinite(result[key]), true, key);
  }
  assert.ok(result.renderedHeight > MAX_DIMENSION);
  assert.ok(result.visibleSourceArea >= 0 && result.visibleSourceArea <= 1);
});

test('invalid geometry returns errors instead of calculating or emitting CSS', () => {
  const result = calculateLayout({ ...base, boxWidth: 0 });
  assert.equal(result.valid, false);
  assert.throws(() => generateCss({ ...base, boxWidth: 0 }), RangeError);
});

test('CSS uses target ratio, fit mode, object position, and stable decimal formatting', () => {
  assert.equal(generateCss({ ...base, boxWidth: 640, boxHeight: 480, positionX: 12.5, positionY: 100 }), [
    '.framefit-image {',
    '  aspect-ratio: 4 / 3;',
    '  object-fit: cover;',
    '  object-position: 12.5% 100%;',
    '}',
  ].join('\n'));
  const precise = generateCss({ ...base, boxWidth: 0.3, boxHeight: 0.2, mode: 'fill', positionX: 0.1, positionY: 99.9 });
  assert.match(precise, /aspect-ratio: 3 \/ 2;/);
  assert.match(precise, /object-position: 0\.1% 99\.9%;/);
  assert.doesNotMatch(precise, /0\.30000000000000004/);
});
