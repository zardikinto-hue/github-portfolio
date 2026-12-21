(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else if (root) root.ClaimView = api;
})(typeof globalThis === 'object' ? globalThis : typeof self === 'object' ? self : this, function () {
  'use strict';

  const LIMITS = Object.freeze({ inputUnits: 64_000, maxSegmentUnits: 48_000 });
  const MAX_DATE_MILLISECONDS = 8_640_000_000_000_000;

  function failure(code, error, segment) {
    const result = { ok: false, code, error };
    if (segment) result.segment = segment;
    return result;
  }

  function decodeBytes(encoded) {
    const standard = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padded = standard + '='.repeat((4 - (standard.length % 4)) % 4);
    if (typeof atob === 'function') {
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      return bytes;
    }
    if (typeof Buffer !== 'undefined' && Buffer && typeof Buffer.from === 'function') return new Uint8Array(Buffer.from(padded, 'base64'));
    return null;
  }

  function decodeJsonSegment(encoded, label) {
    if (typeof TextDecoder !== 'function') return { error: failure('decoder-unavailable', 'Strict UTF-8 decoding is unavailable.', label) };
    let bytes;
    try {
      bytes = decodeBytes(encoded);
    } catch {
      return { error: failure('invalid-base64url', 'The segment is not valid base64url.', label) };
    }
    if (!bytes) return { error: failure('decoder-unavailable', 'Base64 decoding is unavailable.', label) };
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return { error: failure('invalid-utf8', 'The segment does not contain valid UTF-8.', label) };
    }
    try {
      const value = JSON.parse(text);
      if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        return { error: failure('invalid-object', 'The decoded JSON value must be an object.', label) };
      }
      return { value };
    } catch {
      return { error: failure('invalid-json', 'The segment does not contain valid JSON.', label) };
    }
  }

  function ownValue(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key) ? object[key] : null;
  }

  function summarizeDate(payload, key) {
    if (!Object.prototype.hasOwnProperty.call(payload, key)) return { present: false, value: null, utc: null, note: 'Not present.' };
    const value = payload[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isSafeInteger(value)) {
      return { present: true, value, utc: null, note: 'Not a finite safe integer.' };
    }
    const milliseconds = value * 1000;
    if (!Number.isFinite(milliseconds) || Math.abs(milliseconds) > MAX_DATE_MILLISECONDS) {
      return { present: true, value, utc: null, note: 'Out of display range.' };
    }
    return { present: true, value, utc: new Date(milliseconds).toISOString(), note: null };
  }

  function decodeCompact(source) {
    if (typeof source !== 'string') return failure('invalid-input-type', 'Compact input must be a string.');
    if (source.length > LIMITS.inputUnits) return failure('input-too-large', 'Compact input exceeds the input size limit.');

    const parts = source.split('.');
    if (parts.length !== 3) return failure('segment-count', 'Compact input must contain exactly three segments.');
    const labels = ['header', 'payload', 'signature'];
    for (let index = 0; index < parts.length; index += 1) {
      if (!parts[index]) return failure('empty-segment', 'Compact input segments must be non-empty.', labels[index]);
      if (parts[index].length > LIMITS.maxSegmentUnits) return failure('segment-too-large', 'A compact input segment exceeds the segment size limit.', labels[index]);
    }
    for (let index = 0; index < parts.length; index += 1) {
      if (!/^[A-Za-z0-9_-]+$/.test(parts[index]) || parts[index].length % 4 === 1) {
        return failure('invalid-base64url', 'A compact input segment is not valid unpadded base64url.', labels[index]);
      }
    }

    const headerResult = decodeJsonSegment(parts[0], 'header');
    if (headerResult.error) return headerResult.error;
    const payloadResult = decodeJsonSegment(parts[1], 'payload');
    if (payloadResult.error) return payloadResult.error;
    const header = headerResult.value;
    const payload = payloadResult.value;
    if (!Object.prototype.hasOwnProperty.call(header, 'alg') || typeof header.alg !== 'string' || header.alg.length === 0) {
      return failure('invalid-alg', 'The protected header must contain a non-empty string alg.', 'header');
    }

    let formattedHeader;
    let formattedPayload;
    try {
      formattedHeader = JSON.stringify(header, null, 2);
    } catch {
      return failure('json-depth', 'Decoded header nesting exceeds the display limit.', 'header');
    }
    try {
      formattedPayload = JSON.stringify(payload, null, 2);
    } catch {
      return failure('json-depth', 'Decoded payload nesting exceeds the display limit.', 'payload');
    }

    return {
      ok: true,
      status: 'decode-only',
      verified: false,
      header,
      payload,
      formattedJson: {
        header: formattedHeader,
        payload: formattedPayload,
      },
      claims: {
        iss: ownValue(payload, 'iss'),
        sub: ownValue(payload, 'sub'),
        aud: ownValue(payload, 'aud'),
        iat: summarizeDate(payload, 'iat'),
        nbf: summarizeDate(payload, 'nbf'),
        exp: summarizeDate(payload, 'exp'),
      },
      signatureEncodedCharacterCount: parts[2].length,
    };
  }

  return Object.freeze({ LIMITS, decodeCompact });
});
