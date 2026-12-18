import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  CODEPOINT_MAX_UNITS, CODEPOINT_TABLE_LIMIT, CODEPOINT_UNPAIRED_LISTED, CODEPOINT_EXAMPLE, CODEPOINT_FORMATS,
  inspectText, encodeUtf8, utf8BytesForCodePoint, bytesToBase64, bytesToHex, tablePreview, formatNumber,
} = require('../codepoint.js');

const header = '#\tCode point\tGlyph\tUTF-8 hex\tUTF-16 units';

test('publishes the 5,000 code-unit cap, 200-row table limit and format metadata', () => {
  assert.equal(CODEPOINT_MAX_UNITS, 5000);
  assert.equal(CODEPOINT_TABLE_LIMIT, 200);
  assert.equal(CODEPOINT_UNPAIRED_LISTED, 5);
  assert.equal(typeof CODEPOINT_EXAMPLE, 'string');
  assert.deepEqual(Object.keys(CODEPOINT_FORMATS), ['utf8', 'base64', 'url', 'json', 'points']);
  for (const info of Object.values(CODEPOINT_FORMATS)) {
    assert.ok(info.label.length > 0 && info.hint.length > 0 && info.file.length > 0 && info.mime.length > 0);
  }
  assert.equal(formatNumber(0), '0');
  assert.equal(formatNumber(5000), '5,000');
  assert.equal(formatNumber(1234567), '1,234,567');
});

test('inspects ASCII with exact hex bytes, Base64, URL, JSON and TSV output', () => {
  const result = inspectText('Hello');
  assert.equal(result.ok, true);
  assert.equal(result.valid, true);
  assert.equal(result.error, null);
  assert.deepEqual(result.counts, { codePoints: 5, utf16Units: 5, utf8Bytes: 5 });
  assert.deepEqual(result.unpaired, []);
  assert.equal(result.encodings.utf8, '48 65 6c 6c 6f');
  assert.equal(result.encodings.base64, 'SGVsbG8=');
  assert.equal(result.encodings.url, 'Hello');
  assert.equal(result.encodings.json, '"Hello"');
  assert.equal(result.encodings.points, [header, '0\tU+0048\tH\t48\t0048', '1\tU+0065\te\t65\t0065', '2\tU+006C\tl\t6c\t006C', '3\tU+006C\tl\t6c\t006C', '4\tU+006F\to\t6f\t006F'].join('\n'));

  const a = inspectText('A');
  assert.equal(a.rows.length, 1);
  assert.deepEqual(
    { index: a.rows[0].index, unitIndex: a.rows[0].unitIndex, kind: a.rows[0].kind, valid: a.rows[0].valid, codePoint: a.rows[0].codePoint, display: a.rows[0].display, glyph: a.rows[0].glyph, glyphDisplay: a.rows[0].glyphDisplay, utf16Hex: a.rows[0].utf16Hex, utf8Hex: a.rows[0].utf8Hex, utf8Bytes: a.rows[0].utf8Bytes },
    { index: 0, unitIndex: 0, kind: 'scalar', valid: true, codePoint: 0x41, display: 'U+0041', glyph: 'A', glyphDisplay: 'A', utf16Hex: ['0041'], utf8Hex: '41', utf8Bytes: [0x41] },
  );
  assert.equal(a.encodings.json, '"A"');
  assert.equal(a.encodings.url, 'A');
  assert.equal(a.encodings.points, [header, '0\tU+0041\tA\t41\t0041'].join('\n'));
});

test('encodes the bundled fictional example exactly across ASCII, Cyrillic, emoji, newline and punctuation', () => {
  assert.equal(CODEPOINT_EXAMPLE, 'Hello, мир! 🌍\nCafé — 42 €');
  const result = inspectText(CODEPOINT_EXAMPLE);
  assert.equal(result.ok, true);
  assert.deepEqual(result.counts, { codePoints: 25, utf16Units: 26, utf8Bytes: 36 });
  const expectedHex = '48656c6c6f2c20d0bcd0b8d1802120f09f8c8d0a436166c3a920e2809420343220e282ac'.match(/../g).join(' ');
  assert.equal(result.encodings.utf8, expectedHex);
  assert.equal(result.encodings.base64, 'SGVsbG8sINC80LjRgCEg8J+MjQpDYWbDqSDigJQgNDIg4oKs');
  assert.equal(result.encodings.url, 'Hello%2C%20%D0%BC%D0%B8%D1%80!%20%F0%9F%8C%8D%0ACaf%C3%A9%20%E2%80%94%2042%20%E2%82%AC');
  assert.equal(result.encodings.json, JSON.stringify(CODEPOINT_EXAMPLE));

  assert.deepEqual(
    [result.rows[6].display, result.rows[6].glyphDisplay, result.rows[12].display, result.rows[12].kind, result.rows[12].utf16Hex, result.rows[12].utf8Hex, result.rows[13].display, result.rows[13].glyphDisplay],
    ['U+0020', '\u2420', 'U+1F30D', 'pair', ['D83C', 'DF0D'], 'f0 9f 8c 8d', 'U+000A', '\u240A'],
  );
  assert.equal(result.rows[12].glyph, '🌍');
  assert.equal(result.rows[19].display, 'U+2014');
  assert.equal(result.rows[24].display, 'U+20AC');
  assert.equal(result.encodings.utf8.split(' ').length, result.counts.utf8Bytes);
  assert.match(result.encodings.points, /^#\tCode point\tGlyph\tUTF-8 hex\tUTF-16 units\n0\tU\+0048\tH\t48\t0048\n/);
  assert.match(result.encodings.points, /\n12\tU\+1F30D\t🌍\tf0 9f 8c 8d\tD83C DF0D\n/);
  assert.equal(result.encodings.points.split('\n').length, 26);
});

test('handles Cyrillic and astral emoji as single code points with multiple UTF-16 units', () => {
  const cyrillic = inspectText('привет');
  assert.deepEqual(cyrillic.counts, { codePoints: 6, utf16Units: 6, utf8Bytes: 12 });
  assert.equal(cyrillic.encodings.utf8, 'd0 bf d1 80 d0 b8 d0 b2 d0 b5 d1 82');
  assert.equal(cyrillic.encodings.base64, '0L/RgNC40LLQtdGC');
  assert.equal(cyrillic.encodings.url, '%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82');
  assert.equal(cyrillic.encodings.url, encodeURIComponent('привет'));
  assert.equal(cyrillic.rows[0].display, 'U+043F');

  const earth = inspectText('🌍');
  assert.deepEqual(earth.counts, { codePoints: 1, utf16Units: 2, utf8Bytes: 4 });
  assert.equal(earth.encodings.utf8, 'f0 9f 8c 8d');
  assert.equal(earth.encodings.base64, '8J+MjQ==');
  assert.equal(earth.encodings.url, '%F0%9F%8C%8D');
  assert.equal(earth.encodings.json, '"🌍"');
  assert.equal(earth.rows.length, 1);
  assert.deepEqual(
    { width: earth.rows[0].width, kind: earth.rows[0].kind, codePoint: earth.rows[0].codePoint, display: earth.rows[0].display, utf16Hex: earth.rows[0].utf16Hex, utf8Hex: earth.rows[0].utf8Hex },
    { width: 2, kind: 'pair', codePoint: 0x1f30d, display: 'U+1F30D', utf16Hex: ['D83C', 'DF0D'], utf8Hex: 'f0 9f 8c 8d' },
  );

  const grin = inspectText('\uD83D\uDE00');
  assert.equal(grin.ok, true);
  assert.deepEqual(grin.counts, { codePoints: 1, utf16Units: 2, utf8Bytes: 4 });
  assert.equal(grin.encodings.utf8, 'f0 9f 98 80');
});

test('computes UTF-8 bytes for every scalar boundary and rejects non-scalars', () => {
  const cases = [
    [0x00, [0x00]], [0x7f, [0x7f]], [0x80, [0xc2, 0x80]], [0x7ff, [0xdf, 0xbf]], [0x800, [0xe0, 0xa0, 0x80]],
    [0xd7ff, [0xed, 0x9f, 0xbf]], [0xe000, [0xee, 0x80, 0x80]], [0xffff, [0xef, 0xbf, 0xbf]],
    [0x10000, [0xf0, 0x90, 0x80, 0x80]], [0x10ffff, [0xf4, 0x8f, 0xbf, 0xbf]],
  ];
  for (const [codePoint, expected] of cases) assert.deepEqual(utf8BytesForCodePoint(codePoint), expected);
  for (const bad of [0xd800, 0xdfff, 0x110000, -1, 1.5, NaN, 'A']) assert.throws(() => utf8BytesForCodePoint(bad), RangeError);
  for (const text of ['', 'A', 'é', 'привет', '🌍', CODEPOINT_EXAMPLE, 'e\u0301']) {
    assert.deepEqual(Uint8Array.from(encodeUtf8(text)), Uint8Array.from(Buffer.from(text, 'utf8')));
  }
  assert.throws(() => encodeUtf8('a\uD800b'), /Unpaired surrogate U\+D800 at UTF-16 index 1/);
  assert.throws(() => encodeUtf8('a\uDC00b'), /Unpaired surrogate U\+DC00 at UTF-16 index 1/);
  assert.throws(() => encodeUtf8(42), TypeError);
  assert.equal(bytesToHex([0, 15, 255]), '00 0f ff');
});

test('treats empty text as valid with zero counts and empty outputs', () => {
  const empty = inspectText('');
  assert.equal(empty.ok, true);
  assert.equal(empty.valid, true);
  assert.equal(empty.reason, null);
  assert.deepEqual(empty.counts, { codePoints: 0, utf16Units: 0, utf8Bytes: 0 });
  assert.deepEqual(empty.unpaired, []);
  assert.deepEqual(empty.rows, []);
  assert.deepEqual(empty.encodings, { utf8: '', base64: '', url: '', json: '""', points: '' });
  assert.deepEqual(encodeUtf8(''), []);
  assert.equal(bytesToBase64([]), '');
});

test('rejects lone high and low surrogates, reports every affected index and never silently replaces them', () => {
  const high = inspectText('\uD800');
  assert.equal(high.ok, false);
  assert.equal(high.valid, false);
  assert.equal(high.reason, 'unpaired-surrogate');
  assert.equal(high.encodings, null);
  assert.deepEqual(high.counts, { codePoints: 1, utf16Units: 1, utf8Bytes: null });
  assert.deepEqual(high.unpaired, [{ codePointIndex: 0, unitIndex: 0, hex: 'U+D800', kind: 'lone-high' }]);
  assert.equal(high.rows.length, 1);
  assert.deepEqual(
    { display: high.rows[0].display, valid: high.rows[0].valid, kind: high.rows[0].kind, glyph: high.rows[0].glyph, glyphDisplay: high.rows[0].glyphDisplay, utf8Hex: high.rows[0].utf8Hex, utf8Bytes: high.rows[0].utf8Bytes, utf16Hex: high.rows[0].utf16Hex },
    { display: 'U+D800', valid: false, kind: 'lone-high', glyph: null, glyphDisplay: '\uFFFD', utf8Hex: null, utf8Bytes: null, utf16Hex: ['D800'] },
  );
  assert.match(high.error, /1 unpaired surrogate at code point #0 \(UTF-16 index 0, U\+D800\)/);
  assert.match(high.error, /TextEncoder/);
  assert.match(high.error, /U\+FFFD/);

  const low = inspectText('\uDC00');
  assert.equal(low.ok, false);
  assert.deepEqual(low.unpaired, [{ codePointIndex: 0, unitIndex: 0, hex: 'U+DC00', kind: 'lone-low' }]);
  assert.equal(low.rows[0].display, 'U+DC00');
  assert.equal(low.rows[0].utf16Hex[0], 'DC00');

  const mixed = inspectText('A\uD800B\uDC00');
  assert.equal(mixed.ok, false);
  assert.equal(mixed.reason, 'unpaired-surrogate');
  assert.equal(mixed.encodings, null);
  assert.deepEqual(mixed.counts, { codePoints: 4, utf16Units: 4, utf8Bytes: null });
  assert.deepEqual(mixed.unpaired, [
    { codePointIndex: 1, unitIndex: 1, hex: 'U+D800', kind: 'lone-high' },
    { codePointIndex: 3, unitIndex: 3, hex: 'U+DC00', kind: 'lone-low' },
  ]);
  assert.deepEqual(mixed.rows.map((row) => [row.index, row.display, row.valid]), [[0, 'U+0041', true], [1, 'U+D800', false], [2, 'U+0042', true], [3, 'U+DC00', false]]);
  assert.match(mixed.error, /2 unpaired surrogates at code point #1 \(UTF-16 index 1, U\+D800\); code point #3 \(UTF-16 index 3, U\+DC00\)\./);
  assert.equal(mixed.rows[0].utf8Hex, '41');
  assert.equal(mixed.rows[2].utf8Hex, '42');
});

test('pairs surrogates precisely when reversed or adjacent to another surrogate', () => {
  const reversed = inspectText('\uDC00\uD800');
  assert.equal(reversed.ok, false);
  assert.equal(reversed.rows.length, 2);
  assert.deepEqual(reversed.unpaired.map((item) => [item.codePointIndex, item.unitIndex, item.kind]), [[0, 0, 'lone-low'], [1, 1, 'lone-high']]);
  assert.deepEqual(reversed.counts, { codePoints: 2, utf16Units: 2, utf8Bytes: null });

  const doubledHigh = inspectText('\uD800\uD800\uDC00');
  assert.equal(doubledHigh.ok, false);
  assert.equal(doubledHigh.rows.length, 2);
  assert.deepEqual(doubledHigh.rows.map((row) => [row.index, row.unitIndex, row.display, row.kind, row.valid, row.width]), [
    [0, 0, 'U+D800', 'lone-high', false, 1], [1, 1, 'U+10000', 'pair', true, 2],
  ]);
  assert.deepEqual(doubledHigh.unpaired, [{ codePointIndex: 0, unitIndex: 0, hex: 'U+D800', kind: 'lone-high' }]);
  assert.deepEqual(doubledHigh.counts, { codePoints: 2, utf16Units: 3, utf8Bytes: null });

  const trailingLow = inspectText('\uD83D\uDE00\uDC00');
  assert.equal(trailingLow.ok, false);
  assert.deepEqual(trailingLow.rows.map((row) => [row.index, row.unitIndex, row.display, row.valid]), [
    [0, 0, 'U+1F600', true], [1, 2, 'U+DC00', false],
  ]);
  assert.deepEqual(trailingLow.unpaired, [{ codePointIndex: 1, unitIndex: 2, hex: 'U+DC00', kind: 'lone-low' }]);
  assert.deepEqual(trailingLow.counts, { codePoints: 2, utf16Units: 3, utf8Bytes: null });
});

test('bounds the alert text while keeping every unpaired index in diagnostics', () => {
  const text = `x${'\uD800'.repeat(7)}y`;
  const result = inspectText(text);
  assert.equal(result.ok, false);
  assert.equal(result.unpaired.length, 7);
  assert.deepEqual(result.unpaired.map((item) => item.codePointIndex), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(result.unpaired.map((item) => item.unitIndex), [1, 2, 3, 4, 5, 6, 7]);
  assert.match(result.error, /^Invalid Unicode: 7 unpaired surrogates at code point #1 /);
  assert.match(result.error, /code point #5 \(UTF-16 index 5, U\+D800\) and 2 more\. UTF-8 has no encoding/);
  assert.doesNotMatch(result.error, /code point #6/);
  assert.match(result.error, /encoded outputs are disabled/);
  assert.equal(result.counts.codePoints, 9);
  assert.equal(result.counts.utf16Units, 9);
  assert.equal(result.rows.filter((row) => !row.valid).length, 7);
});

test('counts combining sequences as separate code points and does not normalize', () => {
  const decomposed = inspectText('e\u0301');
  assert.deepEqual(decomposed.counts, { codePoints: 2, utf16Units: 2, utf8Bytes: 3 });
  assert.equal(decomposed.encodings.utf8, '65 cc 81');
  assert.equal(decomposed.encodings.base64, 'ZcyB');
  assert.deepEqual(decomposed.rows.map((row) => row.display), ['U+0065', 'U+0301']);
  assert.equal(decomposed.rows[1].glyph, '\u0301');
  assert.equal(decomposed.rows[1].glyphDisplay, '\u25CC\u0301');
  assert.equal(decomposed.rows[1].kind, 'scalar');

  const precomposed = inspectText('\u00E9');
  assert.deepEqual(precomposed.counts, { codePoints: 1, utf16Units: 1, utf8Bytes: 2 });
  assert.equal(precomposed.encodings.utf8, 'c3 a9');
  assert.equal(precomposed.encodings.base64, 'w6k=');
  assert.notEqual(precomposed.encodings.utf8, decomposed.encodings.utf8);
  assert.equal(precomposed.rows[0].display, 'U+00E9');

  const family = '👨\u200D👩\u200D👧\u200D👦';
  const joined = inspectText(family);
  assert.deepEqual(joined.counts, { codePoints: 7, utf16Units: 11, utf8Bytes: 25 });
  assert.equal(joined.rows.length, 7);
  assert.equal(joined.rows[1].display, 'U+200D');
  assert.equal(joined.rows[1].glyphDisplay, '\\u{200D}');
  assert.equal(joined.encodings.base64, '8J+RqOKAjfCfkanigI3wn5Gn4oCN8J+Rpg==');
  assert.equal(joined.encodings.base64, Buffer.from(family, 'utf8').toString('base64'));
  assert.equal(joined.encodings.utf8, [...Buffer.from(family, 'utf8')].map((byte) => byte.toString(16).padStart(2, '0')).join(' '));
});

test('percent-encodes spaces, controls and reserved characters like encodeURIComponent', () => {
  assert.equal(inspectText('a b&c=d/e?f').encodings.url, 'a%20b%26c%3Dd%2Fe%3Ff');
  assert.equal(inspectText('x=1&y=2 + 3/4?z=#5').encodings.url, 'x%3D1%26y%3D2%20%2B%203%2F4%3Fz%3D%235');
  assert.equal(inspectText("A-Z_a-z.0-9!~*'()").encodings.url, "A-Z_a-z.0-9!~*'()");
  assert.equal(inspectText('\r\n\t').encodings.url, '%0D%0A%09');
  assert.equal(inspectText('100%').encodings.url, '100%25');
  assert.equal(inspectText('café').encodings.url, 'caf%C3%A9');
  for (const sample of ['a b', 'a+b', '100%', 'café', CODEPOINT_EXAMPLE, '🌍', "!*'()~"]) {
    assert.equal(inspectText(sample).encodings.url, encodeURIComponent(sample));
  }
});

test('produces JSON-escaped strings that parse back to the original text', () => {
  const sample = 'he said "да"\n\t\\\u0001🌍';
  const result = inspectText(sample);
  assert.equal(result.encodings.json, JSON.stringify(sample));
  assert.equal(JSON.parse(result.encodings.json), sample);
  assert.ok(result.encodings.json.startsWith('"he said \\"'));
  assert.ok(result.encodings.json.includes('\\"да\\"'));
  assert.ok(result.encodings.json.includes('\\n\\t\\\\\\u0001'));
  assert.ok(result.encodings.json.includes('🌍'));
  assert.equal(inspectText('a"b\\c').encodings.json, '"a\\"b\\\\c"');
  assert.equal(inspectText('\r\n').encodings.json, '"\\r\\n"');
  assert.equal(inspectText('\u0000\u001f').encodings.json, '"\\u0000\\u001f"');
  assert.equal(inspectText('\u007f').encodings.json, '"\u007f"');
});

test('enforces the 5,000 UTF-16 code-unit cap and rejects non-string input', () => {
  const atLimit = inspectText('a'.repeat(5000));
  assert.equal(atLimit.ok, true);
  assert.deepEqual(atLimit.counts, { codePoints: 5000, utf16Units: 5000, utf8Bytes: 5000 });
  assert.equal(atLimit.encodings.utf8.split(' ').length, 5000);
  assert.equal(atLimit.encodings.utf8.length, 5000 * 3 - 1);
  assert.equal(atLimit.encodings.base64.length, 6668);

  const over = inspectText('a'.repeat(5001));
  assert.equal(over.ok, false);
  assert.equal(over.valid, false);
  assert.equal(over.reason, 'too-long');
  assert.equal(over.encodings, null);
  assert.equal(over.error, 'Text has 5,001 UTF-16 code units; the limit is 5,000. Shorten the text to inspect it.');
  assert.deepEqual(over.counts, { codePoints: null, utf16Units: 5001, utf8Bytes: null });
  assert.deepEqual(over.rows, []);
  assert.deepEqual(over.unpaired, []);

  const astralLimit = inspectText('🌍'.repeat(2500));
  assert.equal(astralLimit.ok, true);
  assert.deepEqual(astralLimit.counts, { codePoints: 2500, utf16Units: 5000, utf8Bytes: 10000 });
  const astralOver = inspectText('🌍'.repeat(2501));
  assert.equal(astralOver.reason, 'too-long');
  assert.equal(astralOver.counts.utf16Units, 5002);
  assert.match(astralOver.error, /5,002 UTF-16 code units; the limit is 5,000/);

  for (const bad of [null, undefined, 42, {}, ['a']]) {
    const result = inspectText(bad);
    assert.equal(result.ok, false);
    assert.equal(result.valid, false);
    assert.equal(result.reason, 'type');
    assert.equal(result.encodings, null);
    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.unpaired, []);
    assert.deepEqual(result.counts, { codePoints: null, utf16Units: null, utf8Bytes: null });
  }
});

test('bounds the table to the first 200 rows and reports omitted entries', () => {
  const many = inspectText('ab'.repeat(130));
  assert.equal(many.rows.length, 260);
  const preview = tablePreview(many);
  assert.equal(preview.rows.length, 200);
  assert.equal(preview.total, 260);
  assert.equal(preview.omitted, 60);
  assert.equal(preview.rows[0].index, 0);
  assert.equal(preview.rows[199].index, 199);
  assert.equal(preview.rows[199].display, 'U+0062');
  assert.equal(many.rows[200].index, 200);
  assert.deepEqual({ rows: tablePreview(many, 5).rows.length, total: tablePreview(many, 5).total, omitted: tablePreview(many, 5).omitted }, { rows: 5, total: 260, omitted: 255 });
  assert.deepEqual({ rows: tablePreview(many, 0).rows.length, total: 260, omitted: 260 }, { rows: 0, total: 260, omitted: 260 });
  assert.equal(tablePreview(many, 1000).rows.length, 260);
  assert.equal(tablePreview(many, 1000).omitted, 0);
  assert.equal(tablePreview(many, -3).rows.length, 200);
  assert.deepEqual(tablePreview(inspectText('')), { rows: [], total: 0, omitted: 0 });
  assert.deepEqual(tablePreview(inspectText('a'.repeat(5001))), { rows: [], total: 0, omitted: 0 });
  assert.deepEqual(tablePreview(null), { rows: [], total: 0, omitted: 0 });
  const exact = inspectText('a'.repeat(200));
  assert.deepEqual({ rows: tablePreview(exact).rows.length, total: 200, omitted: 0 }, { rows: 200, total: 200, omitted: 0 });
});

test('shows visible glyphs for spaces, controls and format characters in the TSV output', () => {
  const result = inspectText('A \n\t\u00A0\u200D\u007F');
  assert.equal(result.ok, true);
  const lines = result.encodings.points.split('\n');
  assert.equal(lines[0], header);
  assert.equal(lines[1], '0\tU+0041\tA\t41\t0041');
  assert.equal(lines[2], '1\tU+0020\t\u2420\t20\t0020');
  assert.equal(lines[3], '2\tU+000A\t\u240A\t0a\t000A');
  assert.equal(lines[4], '3\tU+0009\t\u2409\t09\t0009');
  assert.equal(lines[5], '4\tU+00A0\t\\u{A0}\tc2 a0\t00A0');
  assert.equal(lines[6], '5\tU+200D\t\\u{200D}\te2 80 8d\t200D');
  assert.equal(lines[7], '6\tU+007F\t\u2421\t7f\t007F');
  assert.equal(lines.length, 8);
});

test('matches Buffer and known vectors for Base64 padding and byte boundaries', () => {
  assert.equal(bytesToBase64(Buffer.from('Man')), 'TWFu');
  assert.equal(bytesToBase64(Buffer.from('Ma')), 'TWE=');
  assert.equal(bytesToBase64(Buffer.from('M')), 'TQ==');
  assert.equal(bytesToBase64(Buffer.from('foo')), 'Zm9v');
  assert.equal(bytesToBase64(Buffer.from('foobar')), 'Zm9vYmFy');
  assert.equal(bytesToBase64(Uint8Array.from([0])), 'AA==');
  assert.equal(bytesToBase64(Uint8Array.from([255, 254, 253])), '//79');
  for (let length = 0; length <= 32; length += 1) {
    const bytes = Uint8Array.from({ length }, (_, index) => (index * 37 + 11) & 255);
    assert.equal(bytesToBase64(bytes), Buffer.from(bytes).toString('base64'));
  }
});
