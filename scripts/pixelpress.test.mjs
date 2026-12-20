import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
const require = createRequire(import.meta.url);
const { LIMITS, TYPES, parseDimension, validateInputDimensions, planResize, validateFile, detectMime, inspectImage, outputFilename, formatBytes, initialize } = require('../pixelpress.js');
const plan = (overrides = {}) => planResize({ width: 1600, height: 900, maxWidth: 800, maxHeight: 800, ...overrides });

function png(width, height) {
  const bytes = new Uint8Array(45), v = new DataView(bytes.buffer);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  v.setUint32(8, 13); bytes.set(Buffer.from('IHDR'), 12);
  v.setUint32(16, width); v.setUint32(20, height); bytes[24] = 8; bytes[25] = 6;
  bytes.set(Buffer.from('IEND'), 37);
  return bytes;
}
function exif(orientation, little = true) {
  const bytes = new Uint8Array(32), v = new DataView(bytes.buffer);
  bytes.set(Buffer.from('Exif\0\0')); bytes.set(Buffer.from(little ? 'II' : 'MM'), 6);
  v.setUint16(8, 42, little); v.setUint32(10, 8, little); v.setUint16(14, 1, little);
  v.setUint16(16, 274, little); v.setUint16(18, 3, little); v.setUint32(20, 1, little); v.setUint16(24, orientation, little);
  return bytes;
}
function jpeg(width, height, orientation = 1, little = true) {
  const metadata = exif(orientation, little), bytes = new Uint8Array(2 + 4 + metadata.length + 13 + 2), v = new DataView(bytes.buffer);
  bytes.set([255, 216, 255, 225]); v.setUint16(4, metadata.length + 2); bytes.set(metadata, 6);
  const offset = 6 + metadata.length;
  bytes.set([255, 192, 0, 11, 8], offset); v.setUint16(offset + 5, height); v.setUint16(offset + 7, width); bytes[offset + 9] = 1;
  bytes.set([255, 217], bytes.length - 2);
  return bytes;
}
function webp(width, height, kind = 'VP8X', metadata = null) {
  const body = new Uint8Array(kind === 'VP8L' ? 6 : 10), v = new DataView(body.buffer);
  if (kind === 'VP8X') {
    body.set([(width - 1) & 255, ((width - 1) >>> 8) & 255, ((width - 1) >>> 16) & 255], 4);
    body.set([(height - 1) & 255, ((height - 1) >>> 8) & 255, ((height - 1) >>> 16) & 255], 7);
  } else if (kind === 'VP8L') { body[0] = 47; v.setUint32(1, ((width - 1) | ((height - 1) << 14)) >>> 0, true); }
  else { body.set([157, 1, 42], 3); v.setUint16(6, width, true); v.setUint16(8, height, true); }
  const bytes = new Uint8Array(20 + body.length + (metadata ? 8 + metadata.length : 0)), view = new DataView(bytes.buffer);
  bytes.set(Buffer.from('RIFF')); view.setUint32(4, bytes.length - 8, true); bytes.set(Buffer.from('WEBP'), 8);
  bytes.set(Buffer.from(kind), 12); view.setUint32(16, kind === 'VP8L' ? 5 : 10, true); bytes.set(body, 20);
  if (metadata) { const start = 20 + body.length; bytes.set(Buffer.from('EXIF'), start); view.setUint32(start + 4, metadata.length, true); bytes.set(metadata, start + 8); }
  return bytes;
}

test('pure API loads without a DOM and has immutable format and allocation limits', () => {
  assert.equal(typeof initialize, 'function');
  assert.ok(Object.isFrozen(LIMITS) && Object.isFrozen(TYPES));
  assert.equal(LIMITS.maxInputBytes, 20 * 1024 * 1024);
  assert.equal(LIMITS.maxInputPixels, 32_000_000);
  assert.equal(LIMITS.maxOutputPixels, 16_000_000);
  assert.equal(TYPES['image/jpeg'].extension, 'jpg');
});
test('resize fits both orientations, rounds deterministically and never crops', () => {
  assert.deepEqual(plan(), { width: 800, height: 450, scale: .5, upscaled: false });
  assert.deepEqual(plan({ width: 900, height: 1600 }), { width: 450, height: 800, scale: .5, upscaled: false });
  assert.deepEqual(plan({ width: 3, height: 2, maxWidth: 2, maxHeight: 2 }), { width: 2, height: 1, scale: 2 / 3, upscaled: false });
  assert.deepEqual(plan({ width: 2, height: 3, maxWidth: 1, maxHeight: 1 }), { width: 1, height: 1, scale: 1 / 3, upscaled: false });
  assert.equal(plan({ width: 16384, height: 1, maxWidth: 1, maxHeight: 1 }).height, 1);
});
test('no enlargement by default; explicit enlargement is still bounded', () => {
  assert.equal(plan({ width: 32, height: 16 }).width, 32);
  assert.deepEqual(plan({ width: 32, height: 16, allowUpscale: true }), { width: 800, height: 400, scale: 25, upscaled: true });
  assert.deepEqual(plan({ width: '32', height: '16', maxWidth: ' 800 ', maxHeight: '400' }), { width: 32, height: 16, scale: 1, upscaled: false });
});
test('resize geometry properties hold across deterministic wide, tall and tiny cases', () => {
  for (const width of [1, 2, 3, 37, 901, 4096, 8192, 16384]) {
    for (const height of [1, 2, 5, 83, 997, 4096]) {
      if (width * height > LIMITS.maxInputPixels) continue;
      for (const [maxWidth, maxHeight] of [[1, 1], [19, 31], [800, 600], [2048, 2048]]) {
        for (const allowUpscale of [false, true]) {
          const result = planResize({ width, height, maxWidth, maxHeight, allowUpscale });
          const scale = Math.min(maxWidth / width, maxHeight / height, allowUpscale ? Infinity : 1);
          assert.ok(Number.isInteger(result.width) && Number.isInteger(result.height));
          assert.ok(result.width >= 1 && result.width <= maxWidth && result.height >= 1 && result.height <= maxHeight);
          assert.ok(Math.abs(result.width - width * scale) <= 1 && Math.abs(result.height - height * scale) <= 1);
          assert.ok(allowUpscale || (result.width <= width && result.height <= height));
          assert.deepEqual(result, planResize({ width, height, maxWidth, maxHeight, allowUpscale }));
        }
      }
    }
  }
});
test('dimension parsing rejects empty, nonfinite, fractional, coerced and invalid dimensions', () => {
  for (const value of ['', ' ', '1.5', '1e3', '0x10', '+12', '1px', NaN, Infinity, -Infinity, 0, -1, 1.1, null, undefined, true, [], {}]) {
    assert.throws(() => parseDimension(value), RangeError, String(value));
    for (const key of ['width', 'height', 'maxWidth', 'maxHeight']) assert.throws(() => plan({ [key]: value }), RangeError, `${key}: ${String(value)}`);
  }
  assert.throws(() => plan({ maxWidth: '8193' }), RangeError);
  assert.throws(() => planResize(), RangeError);
  assert.throws(() => plan({ allowUpscale: 'false' }), RangeError);
});
test('input and output caps are enforced at exact boundaries, not just bounding box area', () => {
  assert.deepEqual(validateInputDimensions(8000, 4000), { width: 8000, height: 4000 });
  assert.throws(() => validateInputDimensions(8000, 4001), /32 million/);
  assert.throws(() => validateInputDimensions(16385, 1), RangeError);
  assert.equal(plan({ width: 4000, height: 4000, maxWidth: 4000, maxHeight: 4000 }).width, 4000);
  assert.throws(() => plan({ width: 4001, height: 4000, maxWidth: 4001, maxHeight: 4000 }), /16 million/);
  assert.equal(plan({ width: 100, height: 1, maxWidth: 8192, maxHeight: 8192, allowUpscale: true }).width, 8192);
  assert.throws(() => plan({ maxWidth: 8193 }), RangeError);
  assert.throws(() => plan({ width: 6000, height: 5000, maxWidth: 8192, maxHeight: 8192, allowUpscale: true }), /16 million/);
});
test('file preflight accepts only bounded image files and permits a missing MIME for signature sniffing', () => {
  for (const type of Object.keys(TYPES)) assert.equal(validateFile({ size: LIMITS.maxInputBytes, type }), type);
  assert.equal(validateFile({ size: 1, type: '' }), '');
  for (const file of [null, {}, { size: 0 }, { size: Infinity }, { size: -1 }, { size: LIMITS.maxInputBytes + 1, type: 'image/png' }, { size: 1, type: 'image/svg+xml' }, { size: 1, type: 'text/html' }, { size: 1, type: 'image/gif' }, { size: 1, type: 'constructor' }]) assert.throws(() => validateFile(file), RangeError);
});
test('magic sniffing recognizes PNG, JPEG and WebP, never names, SVG or lookalikes', () => {
  assert.equal(detectMime(png(10, 20)), 'image/png');
  assert.equal(detectMime(jpeg(10, 20).buffer), 'image/jpeg');
  assert.equal(detectMime(webp(10, 20)), 'image/webp');
  for (const input of [null, 'image.png', new Uint8Array(), Buffer.from('<svg></svg>'), Buffer.from('GIF89a'), new Uint8Array([255, 216]), Buffer.from('RIFF    NOPE')]) assert.equal(detectMime(input), null);
});
test('header inspection reads PNG and all common WebP dimension headers', () => {
  const image = inspectImage(png(800, 600), 'image/png');
  assert.deepEqual(image, { mime: 'image/png', width: 800, height: 600, encodedWidth: 800, encodedHeight: 600, orientation: 1 });
  for (const kind of ['VP8X', 'VP8 ', 'VP8L']) assert.deepEqual([inspectImage(webp(123, 456, kind)).width, inspectImage(webp(123, 456, kind)).height], [123, 456]);
  const padded = new Uint8Array(100); padded.set(png(10, 20), 11);
  assert.equal(inspectImage(padded.subarray(11, 56)).height, 20);
});
test('EXIF orientation swaps axes only for orientations 5 through 8, both byte orders', () => {
  for (const little of [true, false]) for (let orientation = 1; orientation <= 8; orientation++) {
    const info = inspectImage(jpeg(640, 480, orientation, little));
    assert.equal(info.orientation, orientation);
    assert.deepEqual([info.width, info.height], orientation >= 5 ? [480, 640] : [640, 480]);
  }
  const info = inspectImage(webp(640, 480, 'VP8X', exif(6)));
  assert.deepEqual([info.width, info.height, info.orientation], [480, 640, 6]);
});
test('PNG eXIf orientation is checked before decoding', () => {
  const base = png(120, 80), metadata = exif(8).subarray(6), bytes = new Uint8Array(base.length + metadata.length + 12), v = new DataView(bytes.buffer);
  bytes.set(base.subarray(0, 33)); v.setUint32(33, metadata.length); bytes.set(Buffer.from('eXIf'), 37); bytes.set(metadata, 41); bytes.set(base.subarray(33), 45 + metadata.length);
  const info = inspectImage(bytes);
  assert.deepEqual([info.width, info.height, info.orientation], [80, 120, 8]);
});
test('mismatched, truncated, oversized and malformed image headers are rejected before decode', () => {
  assert.throws(() => inspectImage(png(12, 13), 'image/jpeg'), /do not match/);
  assert.throws(() => inspectImage(png(16385, 1)), RangeError);
  assert.throws(() => inspectImage(png(8000, 4001)), /32 million/);
  assert.throws(() => inspectImage(jpeg(16385, 1)), RangeError);
  assert.throws(() => inspectImage(webp(16385, 1)), RangeError);
  for (const input of [png(0, 20), png(10, 20).slice(0, 20), jpeg(10, 20).slice(0, 12), webp(10, 20).slice(0, 24), Buffer.from('<svg onload="alert(1)">')]) assert.throws(() => inspectImage(input), RangeError);
  const invalid = png(10, 20); new DataView(invalid.buffer).setUint32(8, 12);
  assert.throws(() => inspectImage(invalid), RangeError);
});
test('malformed EXIF offsets do not escape their segment or crash with DataView errors', () => {
  const bytes = jpeg(32, 16); new DataView(bytes.buffer).setUint32(16, 0xffff_ffff, true);
  assert.deepEqual([inspectImage(bytes).width, inspectImage(bytes).height], [32, 16]);
  for (let length = 1; length < 45; length++) assert.throws(() => inspectImage(jpeg(32, 16).slice(0, length)), RangeError);
});
test('download names are bounded plain filenames with the actual selected format extension', () => {
  assert.equal(outputFilename('Holiday.photo.PNG', 'image/jpeg'), 'Holiday-photo-pixelpress.jpg');
  assert.equal(outputFilename('folder/image.webp', 'image/png'), 'image-pixelpress.png');
  assert.equal(outputFilename('folder\\image.jpg', 'image/webp'), 'image-pixelpress.webp');
  assert.equal(outputFilename('<script>".png', 'image/png'), 'script-pixelpress.png');
  assert.equal(outputFilename('🌿.png', 'image/png'), 'image-pixelpress.png');
  assert.equal(outputFilename('', 'image/png'), 'image-pixelpress.png');
  assert.equal(outputFilename(null, 'image/png'), 'image-pixelpress.png');
  assert.ok(outputFilename('x'.repeat(300) + '.png', 'image/png').length <= 95);
  assert.throws(() => outputFilename('image', 'image/svg+xml'), RangeError);
});
test('file size labels describe actual byte counts', () => {
  assert.equal(formatBytes(0), '0 B'); assert.equal(formatBytes(512), '512 B'); assert.equal(formatBytes(1024), '1.0 KiB');
  assert.equal(formatBytes(1024 * 1024), '1.00 MiB'); assert.equal(formatBytes(NaN), '—'); assert.equal(formatBytes(-1), '—');
});
