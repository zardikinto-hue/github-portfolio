import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const api = require('../subshift.js');
const { LIMITS, EXAMPLE, decodeUtf8, parseOffset, parseTimestamp, formatTimestamp, parseSubtitles, shiftSubtitles } = api;
const srt = (start = '00:00:02,000', end = '00:00:04,500', text = 'A synthetic subtitle.') => `${start} --> ${end}\n${text}`;
const vtt = (body = '00:02.000 --> 00:04.500\nA synthetic subtitle.', header = '') => `WEBVTT${header}\n\n${body}`;
const reject = (source, code) => {
  for (const action of [parseSubtitles, shiftSubtitles]) {
    const result = action(source);
    assert.equal(result.ok, false, String(source).slice(0, 80));
    if (code) assert.equal(result.code, code);
    assert.equal('output' in result, false);
    assert.equal('cues' in result, false);
    assert.ok(result.error.length < 350);
  }
};

test('frozen CommonJS pure API loads without a DOM', () => {
  assert.ok(Object.isFrozen(api));
  assert.ok(Object.isFrozen(LIMITS));
  assert.equal(typeof decodeUtf8, 'function');
  assert.equal(typeof api.initialize, 'function');
  assert.doesNotThrow(() => api.initialize({ getElementById: () => null }));
});

test('fatal UTF-8 decoding preserves Unicode, an intentional replacement glyph and the leading BOM', () => {
  const source = '\uFEFF1\n' + srt(undefined, undefined, 'Café — Привет 😀 �\n<b>Bold</b> <i>Italic</i>');
  const encoded = new TextEncoder().encode(source);
  for (const bytes of [encoded, encoded.buffer, new DataView(encoded.buffer)]) assert.deepEqual(decodeUtf8(bytes), { ok: true, text: source });
  const padded = new Uint8Array(encoded.length + 2);
  padded.set(encoded, 1); padded[0] = padded[padded.length - 1] = 0xff;
  assert.deepEqual(decodeUtf8(padded.subarray(1, -1)), { ok: true, text: source });
  assert.deepEqual(decodeUtf8(new DataView(padded.buffer, 1, encoded.length)), { ok: true, text: source });
  const parsed = parseSubtitles(decodeUtf8(encoded).text);
  assert.equal(parsed.ok, true); assert.equal(parsed.bom, true);
  assert.equal(parsed.cues[0].text, 'Café — Привет 😀 �\n<b>Bold</b> <i>Italic</i>');
});

test('invalid UTF-8, Windows-1252 and BOM-marked UTF-16 imports fail without decoded text', () => {
  const prefix = new TextEncoder().encode('1\n' + srt(undefined, undefined, 'caf'));
  const windows1252 = new Uint8Array([...prefix, 0xe9]);
  for (const bytes of [windows1252, Uint8Array.of(0xc3), Uint8Array.of(0x80), Uint8Array.of(0xc0, 0xaf), Uint8Array.of(0xed, 0xa0, 0x80), Uint8Array.of(0xf4, 0x90, 0x80, 0x80), Uint8Array.of(0xff, 0xfe, 0x31, 0), Uint8Array.of(0xfe, 0xff, 0, 0x31)]) {
    const result = decodeUtf8(bytes);
    assert.equal(result.ok, false); assert.equal(result.code, 'encoding');
    assert.match(result.error, /UTF-8/); assert.match(result.error, /Re-save.*paste converted text/);
    assert.equal('text' in result, false); assert.equal('output' in result, false);
  }
  for (const bytes of [null, undefined, 1, 'UTF-8', {}, []]) assert.equal(decodeUtf8(bytes).code, 'type');
});

test('UTF-8 decoding enforces the raw byte limit and decoded UTF-16 input cap', () => {
  const exact = '😀'.repeat(LIMITS.inputUnits / 2);
  assert.deepEqual(decodeUtf8(new TextEncoder().encode(exact)), { ok: true, text: exact });
  const decodedOver = decodeUtf8(new TextEncoder().encode(exact + 'x'));
  assert.equal(decodedOver.code, 'size'); assert.match(decodedOver.error, /500,000 UTF-16/);
  assert.equal('text' in decodedOver, false);
  const rawOver = decodeUtf8(new Uint8Array(LIMITS.fileBytes + 1));
  assert.equal(rawOver.code, 'size'); assert.match(rawOver.error, /2,000,000 bytes/);
  assert.equal('text' in rawOver, false);
});

test('offsets use exact decimal-to-integer milliseconds, including negative one ms', () => {
  for (const [value, ms] of [['0', 0], ['-0', 0], ['+0.000', 0], ['-0.001', -1], ['+0.001', 1], ['1.2', 1200], ['-1.250', -1250], ['2.01', 2010], ['0002.009', 2009], ['359999.999', LIMITS.maxTime], ['-359999.999', -LIMITS.maxTime]]) {
    assert.deepEqual(parseOffset(value), { ok: true, milliseconds: ms });
    assert.ok(Number.isInteger(parseOffset(value).milliseconds));
  }
  assert.equal(Object.is(parseOffset('-0').milliseconds, -0), false);
  assert.equal(shiftSubtitles(srt(), { offsetSeconds: '-0.001' }).cues[0].start, 1999);
});

test('offset grammar rejects precision loss, exponents, spaces and out-of-range values', () => {
  for (const value of ['', ' ', ' 1', '1 ', '.5', '-.5', '1.', '+', '--1', '−1', '1,25', '1e3', 'Infinity', 'NaN', '0.0001', '359999.' + '9999', '360000', '9'.repeat(100), 1, null, undefined, {}]) {
    assert.equal(parseOffset(value).ok, false, String(value));
    if (value !== undefined) {
      const result = shiftSubtitles(srt(), { offsetSeconds: value });
      assert.equal(result.code, 'offset');
      assert.equal('output' in result, false);
    }
  }
});

test('strict timestamp grammar and full supported range', () => {
  for (const format of ['srt', 'vtt']) {
    const separator = format === 'srt' ? ',' : '.';
    for (const value of [0, 1, 999, 1000, 59_999, 60_000, 3_600_000, LIMITS.maxTime]) {
      assert.equal(parseTimestamp(formatTimestamp(value, format), format).milliseconds, value);
    }
    assert.equal(parseTimestamp(`99:59:59${separator}999`, format).milliseconds, LIMITS.maxTime);
    for (const clock of ['1:00:00', '100:00:00', '00:60:00', '00:00:60', '-1:00:00', '00:0:00']) assert.equal(parseTimestamp(`${clock}${separator}000`, format).ok, false);
    for (const frac of ['', '0', '00', '0000', '-01']) assert.equal(parseTimestamp(`00:00:00${separator}${frac}`, format).ok, false);
  }
  assert.equal(parseTimestamp('01:02.003', 'vtt').milliseconds, 62_003);
  assert.equal(parseTimestamp('59:59.999', 'vtt').milliseconds, 3_599_999);
  assert.equal(parseTimestamp('60:00.000', 'vtt').ok, false);
  assert.equal(parseTimestamp('01:02,003', 'srt').ok, false);
  assert.equal(parseTimestamp('00:01:02.003', 'srt').ok, false);
  assert.equal(parseTimestamp('00:01:02,003', 'vtt').ok, false);
  assert.equal(parseTimestamp(null, 'srt').ok, false);
  for (const value of [-1, LIMITS.maxTime + 1, 0.1, NaN, Infinity, '1']) assert.throws(() => formatTimestamp(value), RangeError);
  assert.throws(() => formatTimestamp(0, 'other'), RangeError);
});

test('SRT optional positive cue numbers are discarded and output renumbers from one', () => {
  const source = `0042\n${srt()}\n\n${srt('00:00:08,000', '00:00:09,000', 'Second.')}\n\n${'9'.repeat(300)}\n${srt('00:00:10,000', '00:00:11,000', 'Third.')}`;
  const result = shiftSubtitles(source);
  assert.equal(result.ok, true);
  assert.equal(result.cues.length, 3);
  assert.match(result.output, /^1\n/);
  assert.ok(result.output.includes('\n\n2\n'));
  assert.ok(result.output.includes('\n\n3\n'));
  for (const index of ['0', '000', '-1', '1.0', 'name', ' 1', '1 ']) reject(`${index}\n${srt()}`, 'index');
});

test('one leading BOM and CRLF, LF or CR line endings normalize without changing cue text', () => {
  const text = '  First line  \n \n\tSecond 😀 <b>literal</b>\n\uFEFFinside';
  const canonical = `1\n${srt(undefined, undefined, text)}`;
  for (const ending of ['\n', '\r\n', '\r']) {
    const parsed = parseSubtitles('\uFEFF' + canonical.replace(/\n/g, ending));
    assert.equal(parsed.ok, true);
    assert.equal(parsed.bom, true);
    assert.equal(parsed.cues[0].text, text);
    const shifted = shiftSubtitles('\uFEFF' + canonical.replace(/\n/g, ending));
    assert.equal(shifted.output, canonical + '\n');
  }
  reject('\uFEFF\uFEFF' + canonical);
  assert.equal(parseSubtitles('\uFEFF' + vtt()).ok, true);
});

test('exactly empty lines separate cues, while spaces-only lines are literal payload', () => {
  assert.equal(parseSubtitles(`\n\n${srt()}\n\n\n${srt()}\n\n`).cues.length, 2);
  assert.equal(parseSubtitles(srt(undefined, undefined, '   ')).cues[0].text, '   ');
  reject('00:00:00,000 --> 00:00:01,000\n\n', 'text');
  reject(`${srt()}\n\nStray text`, 'index');
  reject(vtt('00:00.000 --> 00:01.000\n\n'), 'text');
});

test('VTT header text, identifiers, short and long clocks survive VTT output', () => {
  const source = vtt('opening cue\n00:02.000 --> 00:04.500\nHello\nworld\n\nsecond\n01:00:00.001 --> 01:00:01.005\n  Spaces  ', ' Synthetic header');
  const parsed = parseSubtitles(source);
  assert.equal(parsed.format, 'vtt');
  assert.equal(parsed.header, ' Synthetic header');
  assert.deepEqual(parsed.cues.map((cue) => cue.identifier), ['opening cue', 'second']);
  const result = shiftSubtitles(source, { format: 'vtt', offsetSeconds: '+0.001' });
  assert.ok(result.output.startsWith('WEBVTT Synthetic header\n\nopening cue\n00:00:02.001'));
  assert.equal(parseSubtitles(result.output).cues[1].identifier, 'second');
  assert.equal(result.cues[0].text, 'Hello\nworld');
});

test('reserved-looking VTT cue identifiers are distinguished from unsupported blocks', () => {
  for (const identifier of ['NOTE', 'NOTE a name', 'STYLE', 'REGION', 'STYLE ', 'NOTES', 'note', '00:01.000']) {
    const source = vtt(`${identifier}\n00:01.000 --> 00:02.000\nLiteral text`);
    assert.equal(parseSubtitles(source).cues[0].identifier, identifier);
    assert.equal(parseSubtitles(shiftSubtitles(source, { format: 'vtt' }).output).cues[0].identifier, identifier);
  }
  for (const block of ['NOTE', 'NOTE A comment\nmore comment', 'NOTE\tcomment', 'STYLE\n::cue { color: red; }', 'STYLE \n::cue {}', 'REGION\nid:region']) reject(vtt(block + '\n\n00:01.000 --> 00:02.000\nText'), 'unsupported');
});

test('all VTT timing settings are explicitly rejected instead of silently removed', () => {
  for (const setting of ['line:20%', 'position:50%', 'align:start', 'size:60%', 'vertical:rl', 'region:main', 'unknown:value']) {
    const source = vtt(`00:01.000 --> 00:02.000 ${setting}\nText`);
    reject(source, 'settings');
    assert.match(parseSubtitles(source).error, /not supported/);
  }
  reject(srt().replace('04,500', '04,500 line:2'), 'settings');
  assert.equal(parseSubtitles(vtt('00:01.000\t-->\t00:02.000 \t\nText')).ok, true);
});

test('malformed headers, timing lines and reversed or zero durations fail atomically', () => {
  for (const source of ['WEBVTT\n00:01.000 --> 00:02.000\nText', 'WEBVTT\n \n00:01.000 --> 00:02.000\nText', 'WEBVTT header --> invalid\n\n00:01.000 --> 00:02.000\nText']) reject(source, 'header');
  for (const source of ['webvtt\n\n00:01.000 --> 00:02.000\nText', 'WEBVTTwrong\n\n00:01.000 --> 00:02.000\nText', srt().replace(' --> ', '-->'), '1\nmissing timing\nText', vtt('an identifier\nno timing\nText')]) reject(source);
  for (const source of [srt('00:00:02,000', '00:00:02,000'), srt('00:00:03,000', '00:00:02,000'), vtt('00:03.000 --> 00:02.000\nText')]) reject(source, 'duration');
});

test('empty input, unsupported types and invalid options never produce output', () => {
  for (const source of ['', '\n\n', '\uFEFF', 'WEBVTT\n\n']) reject(source, 'empty');
  for (const source of [null, undefined, 1, {}, [], false]) reject(source, 'type');
  for (const options of [null, false, 'vtt']) assert.equal(shiftSubtitles(srt(), options).ok, false);
  for (const format of ['VTT', 'txt', '', null, '__proto__']) assert.equal(shiftSubtitles(srt(), { format }).code, 'format');
});

test('negative and overflowing shifts identify the actual cue and return no partial output', () => {
  const negative = shiftSubtitles(`${srt()}\n\n${srt('00:00:00,000', '00:00:01,000')}`, { offsetSeconds: '-0.001' });
  assert.equal(negative.code, 'negative'); assert.equal(negative.cueIndex, 2);
  assert.match(negative.error, /Cue 2.*before/);
  assert.equal('output' in negative, false); assert.equal('cues' in negative, false);
  const high = `${srt()}\n\n${srt('99:59:59,000', '99:59:59,999')}`;
  const overflow = shiftSubtitles(high, { offsetSeconds: '0.001' });
  assert.equal(overflow.code, 'overflow'); assert.equal(overflow.cueIndex, 2);
  assert.equal('output' in overflow, false);
  assert.equal(shiftSubtitles(srt('00:00:00,001', '00:00:01,000'), { offsetSeconds: '-0.001' }).cues[0].start, 0);
  assert.equal(shiftSubtitles(srt('99:59:58,000', '99:59:59,998'), { offsetSeconds: '+0.001' }).cues[0].end, LIMITS.maxTime);
});

test('out-of-order and overlapping cues remain in original order with original text', () => {
  const source = [srt('00:00:05,000', '00:00:08,000', 'First'), srt('00:00:04,000', '00:00:06,000', 'Second'), srt('00:00:09,000', '00:00:10,000', 'Third')].join('\n\n');
  const result = shiftSubtitles(source, { offsetSeconds: '1', format: 'vtt' });
  assert.deepEqual(result.cues.map((cue) => cue.start), [6000, 5000, 10000]);
  assert.deepEqual(result.cues.map((cue) => cue.text), ['First', 'Second', 'Third']);
  assert.equal(result.stats.outOfOrder, true); assert.equal(result.stats.adjacentOverlaps, 1);
});

test('SRT and VTT conversion roundtrips text and times; only SRT drops VTT identifiers', () => {
  const converted = shiftSubtitles(EXAMPLE, { format: 'vtt' });
  const back = shiftSubtitles(converted.output, { format: 'srt' });
  assert.equal(back.output, EXAMPLE);
  const identified = shiftSubtitles(vtt('named\n00:01.000 --> 00:02.000\nHi'), { format: 'srt' });
  assert.equal(identified.stats.identifiersDropped, 1);
  assert.equal(identified.output, '1\n00:00:01,000 --> 00:00:02,000\nHi\n');
  assert.equal(identified.cues[0].identifier, null);
});

test('arrow payloads cannot silently generate invalid VTT; HTML-like text is never interpreted', () => {
  const text = '<img src=x onerror=alert(1)>\n<b>Literal & text</b>';
  assert.equal(shiftSubtitles(vtt(`00:01.000 --> 00:02.000\n${text}`), { format: 'vtt' }).cues[0].text, text);
  reject(vtt('00:01.000 --> 00:02.000\nAn --> arrow'), 'text');
  const source = srt(undefined, undefined, 'An --> arrow');
  assert.equal(shiftSubtitles(source).ok, true);
  assert.equal(shiftSubtitles(source, { format: 'vtt' }).code, 'text');
});

test('inline timestamp tags are unsupported in either source format and every output format', () => {
  for (const tag of ['<00:01.500>', '<00:00:01.500>', '<100:00:01.500>', '<123456:59:59.999>']) {
    for (const source of [srt(undefined, undefined, `First line\nA ${tag}B`), vtt(`00:01.000 --> 00:03.000\nA ${tag}B`)]) {
      reject(source, 'timed-tag');
      for (const format of ['srt', 'vtt']) {
        const result = shiftSubtitles(source, { offsetSeconds: '1', format });
        assert.equal(result.code, 'timed-tag'); assert.equal(result.field, 'source');
        assert.match(result.error, /Timed cue tags.*not supported.*internal timing cannot be preserved/);
        assert.equal('output' in result, false); assert.equal('cues' in result, false);
      }
    }
  }
});

test('ordinary bold and italic markup remains literal text with original cue order', () => {
  const source = [srt('00:00:05,000', '00:00:07,000', '<b>Bold</b> <i>Italic</i>'), srt('00:00:01,000', '00:00:02,000', 'Second written cue')].join('\n\n');
  const converted = shiftSubtitles(source, { offsetSeconds: '1', format: 'vtt' });
  assert.equal(converted.ok, true); assert.equal(converted.stats.outOfOrder, true);
  assert.deepEqual(converted.cues.map((cue) => cue.text), ['<b>Bold</b> <i>Italic</i>', 'Second written cue']);
  assert.deepEqual(converted.cues.map((cue) => cue.start), [6000, 2000]);
  assert.equal(shiftSubtitles(converted.output, { offsetSeconds: '-1', format: 'srt' }).output, `1\n${source.replace('\n\n', '\n\n2\n')}\n`);
});

test('input and cue limits accept the exact boundary and reject one over', () => {
  const prefix = srt(undefined, undefined, '');
  const exact = prefix + 'x'.repeat(LIMITS.inputUnits - prefix.length);
  assert.equal(parseSubtitles(exact).ok, true);
  reject(exact + 'x', 'size');
  const many = Array.from({ length: LIMITS.cues }, () => srt()).join('\n\n');
  assert.equal(parseSubtitles(many).cues.length, LIMITS.cues);
  assert.equal(shiftSubtitles(many, { format: 'vtt' }).cues.length, LIMITS.cues);
  reject(many + '\n\n' + srt(), 'cues');
});

test('deterministic millisecond roundtrips cover fractional boundaries without float rounding', () => {
  let seed = 12345;
  for (let i = 0; i < 300; i += 1) {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    const time = seed % (LIMITS.maxTime - 1000);
    const source = srt(formatTimestamp(time, 'srt'), formatTimestamp(time + 999, 'srt'), `Synthetic cue ${i}`);
    const result = shiftSubtitles(source, { offsetSeconds: '+0.001', format: 'vtt' });
    assert.equal(result.cues[0].start, time + 1);
    assert.equal(result.cues[0].end, time + 1000);
    assert.equal(shiftSubtitles(result.output, { offsetSeconds: '-0.001', format: 'srt' }).output, `1\n${source}\n`);
  }
});
