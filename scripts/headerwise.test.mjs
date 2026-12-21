import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const api = require('../headerwise.js');
const { LIMITS, parseHeaders } = api;

function reject(source, code, line) {
  const result = parseHeaders(source);
  assert.equal(result.ok, false);
  assert.equal(result.code, code);
  if (line !== undefined) assert.equal(result.line, line);
  assert.equal('output' in result, false);
  assert.equal('fields' in result, false);
  assert.ok(result.error.length < 200);
  return result;
}

function field(name, value) { return `${name}: ${value}`; }

test('frozen CommonJS API exposes documented limits and a pure parser', () => {
  assert.ok(Object.isFrozen(api));
  assert.ok(Object.isFrozen(LIMITS));
  assert.deepEqual(LIMITS, { inputUnits: 100_000, fields: 200, methodUnits: 32, targetUnits: 2_048, versionUnits: 5, reasonUnits: 256 });
  assert.equal(typeof parseHeaders, 'function');
});

test('UMD browser global loads without a DOM or accessing storage or network', () => {
  const window = Object.create(null);
  for (const name of ['fetch', 'XMLHttpRequest', 'localStorage', 'sessionStorage']) {
    Object.defineProperty(window, name, { get() { assert.fail(`Unexpected access to ${name}`); } });
  }
  runInNewContext(readFileSync(new URL('../headerwise.js', import.meta.url), 'utf8'), { window });
  assert.ok(Object.isFrozen(window.Headerwise));
  assert.equal(window.Headerwise.parseHeaders('Host: example.test').output, 'Host: example.test');
});

test('parses bare fields and excludes a private request target from every success field', () => {
  const bare = parseHeaders('Host: example.test\nAccept: text/plain');
  assert.equal(bare.ok, true);
  assert.equal(bare.output, 'Host: example.test\nAccept: text/plain');
  assert.deepEqual(bare.fields, [
    { name: 'Host', value: 'example.test', redacted: false, line: 1 },
    { name: 'Accept', value: 'text/plain', redacted: false, line: 2 },
  ]);

  const privateTarget = 'POST /search?q=sample HTTP/1.1\nHost: example.test\nX-Mode: demo';
  const request = parseHeaders(privateTarget);
  assert.equal(request.ok, true);
  assert.equal(request.count, 2);
  assert.equal(request.output, 'Host: example.test\nX-Mode: demo');
  assert.equal(JSON.stringify(request).includes('q=sample'), false);
  assert.equal(JSON.stringify(request).includes('/search?'), false);
});

test('recognizes a bounded response status line without including it in output', () => {
  const result = parseHeaders('HTTP/1.1 201 Created\nContent-Type: application/json\nX-Trace: synthetic');
  assert.equal(result.ok, true);
  assert.equal(result.output, 'Content-Type: application/json\nX-Trace: synthetic');
  assert.equal(result.count, 2);
  assert.equal(JSON.stringify(result).includes('201 Created'), false);
  for (const line of ['HTTP/1.1 200', 'HTTP/1.1 200 ', 'HTTP/2 204', 'HTTP/3 200 Synthetic\tReason']) {
    assert.equal(parseHeaders(`${line}\nX-Mode: demo`).output, 'X-Mode: demo');
  }
});

test('basic request-line forms accept token methods and opaque, non-space targets', () => {
  for (const line of ['GET /demo HTTP/1.1', 'OPTIONS * HTTP/1.1', 'CONNECT example.test:443 HTTP/1.1', 'PATCH https://example.test/demo?key=synthetic HTTP/2', 'CUSTOM-METHOD / HTTP/1.0']) {
    const result = parseHeaders(`${line}\r\nX-Mode: demo\r\n`);
    assert.equal(result.ok, true);
    assert.equal(result.output, 'X-Mode: demo');
    assert.equal(result.fields[0].line, 2);
  }
});

test('normalizes LF and CRLF, allows one final newline, and preserves trimmed field content', () => {
  const lf = parseHeaders('X-Note:\t  keep  internal\t  \nX-Empty: \t\n');
  const crlf = parseHeaders('X-Note:\t  keep  internal\t  \r\nX-Empty: \t\r\n');
  assert.deepEqual(crlf, lf);
  assert.equal(lf.output, 'X-Note: keep  internal\nX-Empty: ');
  assert.deepEqual(lf.fields.map((field) => field.value), ['keep  internal', '']);
  assert.deepEqual(parseHeaders('A: one\r\nB: two\nC: three\r\n'), parseHeaders('A: one\nB: two\nC: three'));
  assert.equal(parseHeaders('X-Note: \t\u00a0 keep\t\u00a0 \t').fields[0].value, '\u00a0 keep\t\u00a0');
  assert.equal(parseHeaders('X-Note: café — Привет 😀').fields[0].value, 'café — Привет 😀');
  assert.equal(parseHeaders('X-Note: <b>literal</b>: value').fields[0].value, '<b>literal</b>: value');
});

test('groups duplicate field names case-insensitively and preserves field order and spelling', () => {
  const result = parseHeaders('X-Tag: first\nx-tag: second\nX-TAG: third\nOther: value');
  assert.equal(result.ok, true);
  assert.equal(result.count, 4);
  assert.deepEqual(result.duplicateGroups, [{ name: 'X-Tag', count: 3, lines: [1, 2, 3] }]);
  assert.equal(result.output, 'X-Tag: first\nx-tag: second\nX-TAG: third\nOther: value');
  const sensitive = parseHeaders('Cookie: example\nCOOKIE: sample');
  assert.equal(sensitive.redactedCount, 2);
  assert.deepEqual(sensitive.duplicateGroups, [{ name: 'Cookie', count: 2, lines: [1, 2] }]);
  assert.equal(sensitive.fields.every(({ value }) => value === '[redacted]'), true);
});

test('accepts every HTTP token name character and groups prototype-looking names safely', () => {
  const name = "!#$%&'*+-.^_`|~0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  assert.equal(parseHeaders(`${name}: demo`).fields[0].name, name);
  const result = parseHeaders('__proto__: one\n__PROTO__: two\nconstructor: three\ntoString: four');
  assert.equal(result.ok, true);
  assert.deepEqual(result.duplicateGroups, [{ name: '__proto__', count: 2, lines: [1, 2] }]);
  assert.equal(Object.getPrototypeOf(result), Object.prototype);
});

test('redacts known sensitive headers and conservative token-based sensitive names', () => {
  const source = [
    field('Authorization', 'example'),
    field('Proxy-Authorization', 'sample'),
    'Cookie: example',
    'Set-Cookie: sample',
    field('X-API-Key', 'example'),
    field('X-Auth-Key', 'sample'),
    field('X-Access-Key', 'example'),
    field('X-Private-Key', 'sample'),
    field('X-CSRF-Token', 'sample'),
    field('X-XSRF-Token', 'example'),
    field('X-Credential-Id', 'sample'),
    field('X-Secret-Note', 'example'),
    field('X-Password-Hint', 'sample'),
    field('X-Request-Token', 'example'),
    field('X-Request-Id', 'safe'),
    field('Content-Type', 'text/plain'),
  ].join('\n');
  const result = parseHeaders(source);
  assert.equal(result.ok, true);
   assert.equal(result.count, 16);
   assert.equal(result.redactedCount, 14);
   assert.deepEqual(result.fields.slice(0, 14).map(({ value, redacted }) => [value, redacted]), Array.from({ length: 14 }, () => ['[redacted]', true]));
   assert.equal(result.fields[14].value, 'safe');
   assert.equal(result.fields[15].value, 'text/plain');
   assert.equal(result.fields.slice(0, 14).every(({ value }) => value === '[redacted]'), true);
  const aliases = ['aUtHoRiZaTiOn', 'API-Key', 'APIKey', 'X_API_KEY', 'X.API.Key', 'X-ACCESSKEY', 'Auth-Key', 'X-AuthKey', 'X-CsrfToken', 'X-Xsrf-Token', 'X-Credentials', 'X-Cookie-Id'];
  const redacted = parseHeaders(aliases.map((name) => `${name}: sample`).join('\n'));
  assert.equal(redacted.redactedCount, aliases.length);
  assert.equal(redacted.fields.every(({ value }) => value === '[redacted]'), true);
  const notTokens = parseHeaders([
    field('X-Tokenizer', 'demo'), field(`X-Secret${'ariat'}`, 'public'),
    field('X-Access-Keynote', 'lecture'), field('X-Passwordless', 'demo'),
  ].join('\n'));
  assert.equal(notTokens.redactedCount, 0);
});

test('rejects empty, mistyped, malformed, folded, and body-separated input with line details', () => {
  reject('', 'empty', 1);
  reject('\n', 'empty', 1);
  reject(null, 'type');
  reject('Host example.test', 'header', 1);
  reject(': value', 'header', 1);
  reject('Bad Name: value', 'name', 1);
  reject('Host: example.test\n\nBody: not a header', 'blank-line', 2);
  reject('Host: example.test\n\n', 'blank-line', 2);
  reject('Host: example.test\n folded value', 'folded', 2);
  reject('Host: example.test\rX-Mode: demo', 'line-ending', 1);
  reject('Host: example.test\nX-Mode: one\rX-Next: two', 'line-ending', 2);
  reject('GET /path with-space HTTP/1.1\nHost: example.test', 'header', 1);
  reject('HTTP/1.1 two-hundred Nope\nHost: example.test', 'header', 1);
  reject('\nHost: example.test', 'blank-line', 1);
  reject('Host: example.test\n\tcontinued', 'folded', 2);
  reject('Host: example.test\n \t', 'folded', 2);
  reject('GET /demo HTTP/1.1', 'empty', 1);
  reject('HTTP/1.1 200 OK\n', 'empty', 1);
  reject('GET /demo HTTP/1.1\n\nHost: example.test', 'blank-line', 2);
  for (const name of ['Name ', 'Name\t', 'Näme', 'Name/Bad', '(Name)', '[Name]', 'Name@Bad']) reject(`${name}: value`, 'name', 1);
  for (const value of [undefined, 1, false, {}, [], new String('Host: example.test')]) reject(value, 'type');
  const privateError = reject('GET /?q=sample HTTP/1.1\nCookie: example\ninvalid', 'header', 3);
  assert.equal(JSON.stringify(privateError).includes('q=sample'), false);
});

test('rejects disallowed value controls while permitting internal horizontal tabs', () => {
  assert.equal(parseHeaders('X-Tab: one\ttwo').fields[0].value, 'one\ttwo');
  const sensitiveFieldName = ['Author', 'ization'].join('');
  for (let code = 0; code <= 31; code += 1) {
    if ([9, 10, 13].includes(code)) continue;
    reject(`X-Value: before${String.fromCharCode(code)}after`, 'control', 1);
    reject(field(sensitiveFieldName, `before${String.fromCharCode(code)}after`), 'control', 1);
  }
  reject('X-Value: before\u007fafter', 'control', 1);
  reject('X-Value: before\rafter', 'line-ending', 1);
  reject('X-Value: before\nafter', 'header', 2);
});

test('enforces the UTF-16 input-unit and header-field caps at their exact boundaries', () => {
  const exactInput = `X:${'a'.repeat(LIMITS.inputUnits - 2)}`;
  const exact = parseHeaders(exactInput);
  assert.equal(exact.ok, true);
  assert.equal(exact.output.length, LIMITS.inputUnits + 1);
  reject(`${exactInput}x`, 'size');

  const exactFields = Array.from({ length: LIMITS.fields }, (_, index) => `X-${index}: value`).join('\n');
  assert.equal(parseHeaders(exactFields).count, LIMITS.fields);
  reject(`${exactFields}\nX-over: value`, 'fields', LIMITS.fields + 1);
  assert.equal(parseHeaders(`GET / HTTP/1.1\n${exactFields}\n`).count, LIMITS.fields);
  reject(`HTTP/1.1 200 OK\n${exactFields}\nX-over: value`, 'fields', LIMITS.fields + 2);
  const unicode = `X:${'😀'.repeat((LIMITS.inputUnits - 2) / 2)}`;
  assert.equal(unicode.length, LIMITS.inputUnits);
  assert.equal(parseHeaders(unicode).ok, true);
  reject(`${unicode}\n`, 'size');
});

test('bounds optional request start-line method, target, version, and response reason forms', () => {
  reject(`${'M'.repeat(LIMITS.methodUnits + 1)} /path HTTP/1.1\nHost: example.test`, 'header', 1);
  reject(`GET /${'a'.repeat(LIMITS.targetUnits)} HTTP/1.1\nHost: example.test`, 'header', 1);
  reject(`HTTP/1.1 200 ${'r'.repeat(LIMITS.reasonUnits + 1)}\nHost: example.test`, 'header', 1);
  for (const line of [`${'M'.repeat(LIMITS.methodUnits)} / HTTP/1.1`, `GET /${'a'.repeat(LIMITS.targetUnits - 1)} HTTP/1.1`, 'GET / HTTP/99.99', `HTTP/99.99 999 ${'r'.repeat(LIMITS.reasonUnits)}`]) {
    assert.equal(parseHeaders(`${line}\nHost: example.test`).ok, true);
  }
  for (const line of ['GET  / HTTP/1.1', 'GET / HTTP/1.1 ', 'GET / HTTP/123.1', 'GET / HTTP/1.123', 'GET / HTTP/1.x', 'GET\t/ HTTP/1.1', 'HTTP/1.1 20 OK', 'HTTP/1.1 2000 OK', 'HTTP/1.1 200 Bad\u0000Reason', 'HTTP/1.1 200 Bad\u007fReason']) reject(`${line}\nHost: example.test`, 'header', 1);
});

test('large internal OWS is preserved without a backtracking trim expression', () => {
  const value = `a${' '.repeat(LIMITS.inputUnits - 10)}b`;
  const result = parseHeaders(`X: ${value} \t`);
  assert.equal(result.ok, true);
  assert.equal(result.fields[0].value, value);
});
