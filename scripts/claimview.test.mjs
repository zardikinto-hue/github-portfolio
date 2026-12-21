import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { LIMITS, decodeCompact } = require('../claimview.js');

function encodeText(text) {
  return Buffer.from(text, 'utf8').toString('base64url');
}

function encodeJson(value) {
  return encodeText(JSON.stringify(value));
}

function compact(header = { alg: 'none' }, payload = {}, signaturePart = 'SS') {
  return `${encodeJson(header)}.${encodeJson(payload)}.${signaturePart}`;
}

test('exports frozen limits and decodes a synthetic compact input without verification', () => {
  assert.deepEqual(LIMITS, { inputUnits: 64_000, maxSegmentUnits: 48_000 });
  assert.equal(Object.isFrozen(LIMITS), true);
  const source = compact({ alg: 'none', typ: 'JWT' }, { iss: 'issuer', sub: 'subject', aud: ['client'] }, 'SSS');
  const result = decodeCompact(source);
  assert.equal(result.ok, true);
  assert.equal(result.status, 'decode-only');
  assert.equal(result.verified, false);
  assert.deepEqual(result.header, { alg: 'none', typ: 'JWT' });
  assert.deepEqual(result.payload, { iss: 'issuer', sub: 'subject', aud: ['client'] });
  assert.equal(result.formattedJson.header, JSON.stringify(result.header, null, 2));
  assert.equal(result.formattedJson.payload, JSON.stringify(result.payload, null, 2));
  assert.deepEqual(result.claims, {
    iss: 'issuer', sub: 'subject', aud: ['client'],
    iat: { present: false, value: null, utc: null, note: 'Not present.' },
    nbf: { present: false, value: null, utc: null, note: 'Not present.' },
    exp: { present: false, value: null, utc: null, note: 'Not present.' },
  });
  assert.equal(result.signatureEncodedCharacterCount, 3);
});

test('rejects non-string input and compact forms with missing, empty or extra segments', () => {
  assert.equal(decodeCompact(null).code, 'invalid-input-type');
  for (const source of ['', 'a.b', 'a.b.c.d']) assert.equal(decodeCompact(source).code, 'segment-count');
  for (const [source, segment] of [['.b.c', 'header'], ['a..c', 'payload'], ['a.b.', 'signature']]) {
    const result = decodeCompact(source);
    assert.equal(result.code, 'empty-segment');
    assert.equal(result.segment, segment);
  }
});

test('rejects invalid base64url alphabets, padding, whitespace and remainder lengths in any segment', () => {
  for (const part of ['a=', 'a b', 'a+', 'a/', 'é', 'a']) {
    const result = decodeCompact(`${part}.${encodeJson({})}.SS`);
    assert.equal(result.code, 'invalid-base64url');
  }
  assert.equal(decodeCompact(`${encodeJson({ alg: 'none' })}.${encodeJson({})}.a=`).code, 'invalid-base64url');
});

test('reports malformed UTF-8 and malformed JSON without returning decoded content', () => {
  const invalidUtf8 = Buffer.from([0xff]).toString('base64url');
  const utf8Result = decodeCompact(`${invalidUtf8}.${encodeJson({})}.SS`);
  assert.deepEqual(utf8Result, {
    ok: false, code: 'invalid-utf8', error: 'The segment does not contain valid UTF-8.', segment: 'header',
  });
  const rawJson = encodeText('{"alg":');
  const jsonResult = decodeCompact(`${rawJson}.${encodeJson({})}.SS`);
  assert.equal(jsonResult.code, 'invalid-json');
  assert.equal(jsonResult.error.includes('{"alg":'), false);
});

test('returns a safe display error for JSON nesting that exceeds formatting depth', () => {
  const deeplyNested = `{"value":${'['.repeat(6_000)}0${']'.repeat(6_000)}}`;
  const result = decodeCompact(`${encodeJson({ alg: 'HS256' })}.${encodeText(deeplyNested)}.SS`);
  assert.deepEqual(result, {
    ok: false,
    code: 'json-depth',
    error: 'Decoded payload nesting exceeds the display limit.',
    segment: 'payload',
  });
});

test('requires header and payload JSON objects and a non-empty string alg', () => {
  for (const value of [null, [], 'value', 7]) {
    const result = decodeCompact(`${encodeJson({ alg: 'none' })}.${encodeJson(value)}.SS`);
    assert.equal(result.code, 'invalid-object');
    assert.equal(result.segment, 'payload');
  }
  for (const header of [{}, { alg: '' }, { alg: 7 }]) {
    const result = decodeCompact(compact(header, {}));
    assert.equal(result.code, 'invalid-alg');
    assert.equal(result.segment, 'header');
  }
  for (const value of [null, [], 'value', 7]) {
    const result = decodeCompact(`${encodeJson(value)}.${encodeJson({})}.SS`);
    assert.equal(result.code, 'invalid-object');
    assert.equal(result.segment, 'header');
  }
});

test('enforces the exact total input boundary before decoding', () => {
  let head;
  let body;
  let signatureLength;
  for (let padding = 12_000; padding < 12_020; padding += 1) {
    head = encodeJson({ alg: 'none', pad: 'x'.repeat(padding) });
    body = encodeJson({ pad: 'y'.repeat(12_000) });
    signatureLength = LIMITS.inputUnits - head.length - body.length - 2;
    if (signatureLength <= LIMITS.maxSegmentUnits && signatureLength % 4 !== 1) break;
  }
  assert.ok(signatureLength > 0 && signatureLength <= LIMITS.maxSegmentUnits && signatureLength % 4 !== 1);
  const boundary = `${head}.${body}.${'A'.repeat(signatureLength)}`;
  assert.equal(boundary.length, LIMITS.inputUnits);
  assert.equal(decodeCompact(boundary).ok, true);
  assert.equal(decodeCompact(`${boundary}A`).code, 'input-too-large');
});

test('enforces the exact per-segment boundary and checks it before base64url decoding', () => {
  const boundary = compact({ alg: 'none' }, {}, 'A'.repeat(LIMITS.maxSegmentUnits));
  assert.equal(decodeCompact(boundary).ok, true);
  const tooLong = compact({ alg: 'none' }, {}, `${'A'.repeat(LIMITS.maxSegmentUnits)}!`);
  const result = decodeCompact(tooLong);
  assert.equal(result.code, 'segment-too-large');
  assert.equal(result.segment, 'signature');
});

test('formats finite safe NumericDate values as UTC and preserves out-of-range values', () => {
  const result = decodeCompact(compact({ alg: 'none' }, {
    iat: 1_700_000_000,
    nbf: -1,
    exp: 8_640_000_000_001,
  }));
  assert.equal(result.ok, true);
  assert.deepEqual(result.claims.iat, { present: true, value: 1_700_000_000, utc: '2023-11-14T22:13:20.000Z', note: null });
  assert.deepEqual(result.claims.nbf, { present: true, value: -1, utc: '1969-12-31T23:59:59.000Z', note: null });
  assert.deepEqual(result.claims.exp, { present: true, value: 8_640_000_000_001, utc: null, note: 'Out of display range.' });

  const dateLimit = 8.64e12;
  const edge = decodeCompact(compact({ alg: 'none' }, { exp: dateLimit }));
  assert.deepEqual(edge.claims.exp, { present: true, value: dateLimit, utc: new Date(dateLimit * 1000).toISOString(), note: null });
});

test('keeps non-safe or non-integer NumericDate values without displaying a date', () => {
  const result = decodeCompact(compact({ alg: 'none' }, { iat: 1.5, nbf: '42', exp: 9_007_199_254_740_992 }));
  for (const key of ['iat', 'nbf', 'exp']) {
    assert.equal(result.claims[key].present, true);
    assert.equal(result.claims[key].utc, null);
    assert.equal(result.claims[key].note, 'Not a finite safe integer.');
  }
  assert.equal(result.claims.iat.value, 1.5);
  assert.equal(result.claims.nbf.value, '42');
});

test('handles prototype-looking claim keys as data and does not pollute prototypes', () => {
  const protoKey = ['__', 'proto', '__'].join('');
  const payloadText = `{"iss":"safe","${protoKey}":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}`;
  const result = decodeCompact(`${encodeJson({ alg: 'none' })}.${encodeText(payloadText)}.SS`);
  assert.equal(result.ok, true);
  assert.equal(Object.hasOwn(result.payload, protoKey), true);
  assert.equal(result.payload[protoKey].polluted, true);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(result.claims.iss, 'safe');
  assert.equal(JSON.parse(result.formattedJson.payload)[protoKey].polluted, true);
});

test('returns only signature length and never returns compact or signature text', () => {
  const signaturePart = ['z', '9', 'Q', 'x'].join('');
  const source = compact({ alg: 'none' }, { iss: 'public issuer' }, signaturePart);
  const result = decodeCompact(source);
  assert.equal(result.ok, true);
  assert.equal(result.signatureEncodedCharacterCount, signaturePart.length);
  assert.equal(Object.hasOwn(result, 'source'), false);
  assert.equal(Object.hasOwn(result, 'compact'), false);
  assert.equal(Object.hasOwn(result, 'signature'), false);
  assert.equal(JSON.stringify(result).includes(source), false);
  assert.equal(JSON.stringify(result).includes(signaturePart), false);
});

test('uses a browser UMD global without touching storage or network APIs', () => {
  const scriptText = readFileSync(new URL('../claimview.js', import.meta.url), 'utf8');
  let accessed = 0;
  const sandbox = { TextDecoder, atob };
  for (const name of ['localStorage', 'sessionStorage', 'fetch', 'XMLHttpRequest', 'indexedDB']) {
    Object.defineProperty(sandbox, name, { get() { accessed += 1; throw new Error('unexpected browser side effect'); } });
  }
  vm.runInNewContext(scriptText, sandbox);
  assert.equal(typeof sandbox.ClaimView.decodeCompact, 'function');
  assert.equal(sandbox.ClaimView.decodeCompact(compact({ alg: 'none' }, {})).ok, true);
  assert.equal(accessed, 0);
});
