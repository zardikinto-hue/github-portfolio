import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const require = createRequire(import.meta.url);
const api = require('../cookie-lens.js');
const { inspectHeaders, LIMITS } = api;

test('exports a frozen dependency-free CommonJS API and frozen limits', () => {
  assert.equal(Object.isFrozen(api), true);
  assert.equal(Object.isFrozen(LIMITS), true);
  assert.deepEqual(LIMITS, { inputUnits: 100000, headers: 100, lineUnits: 8192, attributesPerHeader: 64 });
  assert.equal(typeof inspectHeaders, 'function');
});

test('parses flags and recognized attributes case-insensitively', () => {
  const result = inspectHeaders('sid=abc; sEcUrE; HTTPoNLY; sAmEsItE=StRiCt; dOmAiN=example.invalid; PaTh=/route; MAX-AGE=42; EXPIRES=Wed, 21 Oct 2037 07:28:00 GMT; PARTITIONED; PRIORITY=HIGH; Vendor=one');
  assert.equal(result.ok, true);
  assert.deepEqual(result.headers[0], {
    lineNumber: 1,
    valid: true,
    issueCodes: [],
    secure: true,
    httpOnly: true,
    sameSite: 'strict',
    hasDomain: true,
    domainSyntax: 'present',
    hasPath: true,
    pathAbsolute: 'yes',
    maxAge: 'valid',
    expires: 'parseable',
    partitioned: true,
    priority: 'high',
    unknownAttributeCount: 1,
    duplicateAttributeCount: 0,
  });
  assert.deepEqual(result.summary, {
    headerCount: 1,
    invalidCount: 0,
    secureCount: 1,
    httpOnlyCount: 1,
    sameSiteNoneCount: 0,
    partitionedCount: 1,
    advisoryCount: 0,
  });
});

test('keeps commas inside Expires and maps each nonblank line', () => {
  const result = inspectHeaders('first=value; Expires=Wed, 21 Oct 2037 07:28:00 GMT\n \t\nsecond=value; Expires=Thu, 22 Oct 2037 07:28:00 GMT');
  assert.equal(result.ok, true);
  assert.deepEqual(result.headers.map((header) => header.lineNumber), [1, 3]);
  assert.deepEqual(result.headers.map((header) => header.expires), ['parseable', 'parseable']);
  assert.equal(result.summary.headerCount, 2);
});

test('never returns cookie names, cookie values, Domain values, Path values, or source text', () => {
  const privateMarker = 'SyntheticMarker_9471';
  const result = inspectHeaders(`hidden_${privateMarker}=value_${privateMarker}; Domain=domain_${privateMarker}; Path=/path_${privateMarker}`);
  assert.equal(result.ok, true);
  assert.equal(JSON.stringify(result).includes(privateMarker), false);
  assert.deepEqual(Object.keys(result.headers[0]), [
    'lineNumber', 'valid', 'issueCodes', 'secure', 'httpOnly', 'sameSite', 'hasDomain', 'domainSyntax',
    'hasPath', 'pathAbsolute', 'maxAge', 'expires', 'partitioned', 'priority', 'unknownAttributeCount', 'duplicateAttributeCount',
  ]);
});

test('accepts empty cookie values and reports empty Domain and nonabsolute Path syntax', () => {
  const result = inspectHeaders('empty=; Domain=; Path=relative');
  const header = result.headers[0];
  assert.equal(header.valid, false);
  assert.equal(header.domainSyntax, 'empty');
  assert.equal(header.pathAbsolute, 'no');
  assert.ok(header.issueCodes.includes('domain-empty'));
  assert.ok(header.issueCodes.includes('path-not-absolute'));
});

test('validates cookie names as HTTP tokens and cookie values as cookie-octet sequences', () => {
  const malformedName = inspectHeaders('not valid=value');
  assert.equal(malformedName.ok, false);
  assert.equal(malformedName.error.code, 'malformed-header');

  const invalidValues = [
    'space=bad value',
    'quoted="bad value"',
    'unfinished="bad',
    'comma=bad,value',
    'slash=bad\\value',
    'quote=bad"value',
    'control=bad\u0001value',
  ];
  for (const line of invalidValues) {
    const result = inspectHeaders(line);
    assert.equal(result.ok, true);
    assert.equal(result.headers[0].valid, false);
    assert.ok(result.headers[0].issueCodes.includes('cookie-value-invalid'));
  }
  assert.equal(inspectHeaders('quoted="valid-!#[]"').headers[0].valid, true);
});

test('rejects malformed attribute names without exposing input', () => {
  const marker = 'PrivateAttributeMarker_47';
  const result = inspectHeaders(`cookie=value; ${marker} name=x`);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'malformed-header');
  assert.equal(JSON.stringify(result).includes(marker), false);
});

test('counts duplicate attributes case-insensitively and marks duplicate SameSite', () => {
  const result = inspectHeaders('cookie=value; SameSite=Lax; samesite=None; Vendor=one; vendor=two');
  const header = result.headers[0];
  assert.equal(header.sameSite, 'duplicate');
  assert.equal(header.duplicateAttributeCount, 2);
  assert.equal(header.unknownAttributeCount, 2);
  assert.equal(header.valid, false);
  assert.ok(header.issueCodes.includes('duplicate-attribute'));
});

test('counts distinct unknown attributes without returning their names or values', () => {
  const result = inspectHeaders('cookie=value; VendorOne=secret-one; VendorTwo=secret-two');
  assert.equal(result.headers[0].unknownAttributeCount, 2);
  assert.equal(result.headers[0].duplicateAttributeCount, 0);
  assert.deepEqual(result.headers[0].issueCodes, []);
  assert.equal(JSON.stringify(result).includes('secret-'), false);
});

test('reports SameSite=None and Partitioned without Secure as advisory issues', () => {
  const result = inspectHeaders('cookie=value; SameSite=None; Partitioned');
  assert.equal(result.headers[0].valid, true);
  assert.deepEqual(result.headers[0].issueCodes, ['samesite-none-without-secure', 'partitioned-without-secure']);
  assert.equal(result.summary.advisoryCount, 1);
  assert.equal(result.summary.invalidCount, 0);
});

test('checks Secure and Host prefix requirements without exposing names', () => {
  const result = inspectHeaders([
    '__Secure-first=value',
    '__Secure-second=value; Secure',
    '__Host-third=value',
    '__Host-fourth=value; Secure; Domain=example.invalid; Path=/child',
    '__Host-fifth=value; Secure; Path=/',
  ].join('\n'));
  assert.deepEqual(result.headers[0].issueCodes, ['secure-prefix-requires-secure']);
  assert.deepEqual(result.headers[1].issueCodes, []);
  assert.deepEqual(result.headers[2].issueCodes, [
    'host-prefix-requires-secure', 'host-prefix-requires-root-path',
  ]);
  assert.deepEqual(result.headers[3].issueCodes, [
    'host-prefix-forbids-domain', 'host-prefix-requires-root-path',
  ]);
  assert.deepEqual(result.headers[4].issueCodes, []);
  assert.equal(result.summary.advisoryCount, 0);
  assert.equal(result.summary.invalidCount, 3);
  assert.equal(JSON.stringify(result).includes('__Host-'), false);
});

test('collects partial issues and typed attribute states without echoing values', () => {
  const result = inspectHeaders('cookie=bad value; SameSite=weird; Max-Age=2x; Expires=not-a-date; Priority=urgent; Domain=; Path=relative');
  const header = result.headers[0];
  assert.equal(header.valid, false);
  assert.equal(header.sameSite, 'invalid');
  assert.equal(header.maxAge, 'invalid');
  assert.equal(header.expires, 'invalid');
  assert.equal(header.priority, 'invalid');
  assert.equal(header.domainSyntax, 'empty');
  assert.equal(header.pathAbsolute, 'no');
  assert.deepEqual(header.issueCodes, [
    'cookie-value-invalid', 'same-site-invalid', 'domain-empty', 'path-not-absolute',
    'max-age-invalid', 'expires-invalid', 'priority-invalid',
  ]);
  assert.equal(result.summary.invalidCount, 1);
  assert.equal(JSON.stringify(result).includes('not-a-date'), false);
  assert.equal(inspectHeaders('cookie=value; Max-Age=+42').headers[0].maxAge, 'invalid');
});

test('normalizes CRLF and rejects a lone carriage return', () => {
  const result = inspectHeaders('first=value\r\n\r\nsecond=value');
  assert.deepEqual(result.headers.map((header) => header.lineNumber), [1, 3]);
  const marker = 'SyntheticAfterCarriageReturn';
  const invalid = inspectHeaders(`first=value\r${marker}`);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.error.code, 'lone-cr');
  assert.equal(JSON.stringify(invalid).includes(marker), false);
});

test('rejects wrong types, empty input, and over-limit input without echoing source', () => {
  assert.deepEqual(inspectHeaders(null), { ok: false, error: { code: 'input-type', message: 'Input must be a string.' } });
  assert.equal(inspectHeaders(' \n\t ').error.code, 'empty-input');
  const marker = 'InputMarker_582';
  const tooLarge = inspectHeaders(`${marker}${'x'.repeat(LIMITS.inputUnits)}`);
  assert.equal(tooLarge.error.code, 'input-too-large');
  assert.equal(JSON.stringify(tooLarge).includes(marker), false);
});

test('enforces exact input, line, header, and attribute limits', () => {
  const exactInput = `x=y${'\n'.repeat(LIMITS.inputUnits - 3)}`;
  assert.equal(exactInput.length, LIMITS.inputUnits);
  assert.equal(inspectHeaders(exactInput).ok, true);
  assert.equal(inspectHeaders(`${exactInput}\n`).error.code, 'input-too-large');

  const lineAtLimit = `x=${'a'.repeat(LIMITS.lineUnits - 2)}`;
  assert.equal(lineAtLimit.length, LIMITS.lineUnits);
  assert.equal(inspectHeaders(lineAtLimit).ok, true);
  assert.equal(inspectHeaders(`${lineAtLimit}a`).error.code, 'line-too-long');

  const exactHeaders = Array.from({ length: LIMITS.headers }, () => 'x=y').join('\n');
  assert.equal(inspectHeaders(exactHeaders).summary.headerCount, LIMITS.headers);
  const excessHeaders = `${exactHeaders}\nx=y`;
  assert.equal(inspectHeaders(excessHeaders).error.code, 'too-many-headers');

  const exactAttributes = `x=y; ${Array.from({ length: LIMITS.attributesPerHeader }, (_, index) => `x${index}`).join('; ')}`;
  assert.equal(inspectHeaders(exactAttributes).headers[0].unknownAttributeCount, LIMITS.attributesPerHeader);
  const excessAttributes = `${exactAttributes}; x64`;
  assert.equal(inspectHeaders(excessAttributes).error.code, 'too-many-attributes');
});

test('browser UMD exposes window.CookieLens without touching network or storage', () => {
  const source = readFileSync(new URL('../cookie-lens.js', import.meta.url), 'utf8');
  let networkTouched = false;
  let storageTouched = false;
  const context = {
    window: {},
    fetch() { networkTouched = true; throw new Error('unexpected network access'); },
  };
  Object.defineProperty(context, 'localStorage', { get() { storageTouched = true; throw new Error('unexpected storage access'); } });
  runInNewContext(source, context);
  assert.equal(typeof context.window.CookieLens.inspectHeaders, 'function');
  assert.equal(context.window.CookieLens.inspectHeaders('cookie=value').ok, true);
  assert.equal(networkTouched, false);
  assert.equal(storageTouched, false);
});
