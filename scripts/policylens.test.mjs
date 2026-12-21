import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const require = createRequire(import.meta.url);
const api = require('../policylens.js');
const { analyzePolicy, LIMITS } = api;

test('exports a frozen dependency-free CommonJS API and frozen limits', () => {
  assert.equal(Object.isFrozen(api), true);
  assert.equal(Object.isFrozen(LIMITS), true);
  assert.deepEqual(LIMITS, { inputUnits: 100000, policies: 8, directives: 128, valuesPerDirective: 256 });
  assert.equal(typeof analyzePolicy, 'function');
});

test('parses directive casing, values, order, and aggregate totals', () => {
  const result = analyzePolicy('ScRiPt-Src Alpha\tBeta; default-src Gamma');
  assert.equal(result.ok, true);
  assert.deepEqual(result.policies[0].directives, [
    { index: 1, name: 'ScRiPt-Src', values: ['Alpha', 'Beta'], riskIds: [] },
    { index: 2, name: 'default-src', values: ['Gamma'], riskIds: [] },
  ]);
  assert.deepEqual(result.totals, { policies: 1, directives: 2, values: 3 });
  assert.equal(result.advisoryOnly, true);
  assert.deepEqual(result.checksNotPerformed, ['browser validation', 'source validation', 'URL validation']);
});

test('groups duplicate directive names case-insensitively without merging them', () => {
  const result = analyzePolicy('X-Mode one; x-MODE two; X-mode three');
  const policy = result.policies[0];
  assert.deepEqual(policy.directives.map((item) => item.values), [['one'], ['two'], ['three']]);
  assert.deepEqual(policy.duplicates, [{ name: 'X-Mode', indexes: [1, 2, 3] }]);
});

test('retains unrecognized directive names and does not assert support', () => {
  const result = analyzePolicy('Vendor-Directive arbitrary-token');
  assert.equal(result.policies[0].directives[0].name, 'Vendor-Directive');
  assert.deepEqual(result.policies[0].directives[0].values, ['arbitrary-token']);
});

test('splits multiple policies only on blank lines and normalizes CRLF', () => {
  const result = analyzePolicy('first-src alpha\r\n\r\nsecond-src beta\n\nthird-src gamma');
  assert.equal(result.ok, true);
  assert.deepEqual(result.policies.map((policy) => policy.index), [1, 2, 3]);
  assert.deepEqual(result.policies.map((policy) => policy.directives[0].name), ['first-src', 'second-src', 'third-src']);
});

test('newline without a semicolon remains whitespace in one directive', () => {
  const result = analyzePolicy('first-src alpha\nsecond-src beta');
  assert.deepEqual(result.policies[0].directives, [
    { index: 1, name: 'first-src', values: ['alpha', 'second-src', 'beta'], riskIds: [] },
  ]);
});

test('reports advisory risk IDs per directive and missing directive findings', () => {
  const result = analyzePolicy("custom-src * 'UnSaFe-InLiNe' 'UNSAFE-EVAL' DATA:image/demo blob:sample; other-src datax:sample");
  const policy = result.policies[0];
  assert.deepEqual(policy.directives[0].riskIds, ['wildcard', 'unsafe-inline', 'unsafe-eval', 'data-uri', 'blob-uri']);
  assert.deepEqual(policy.directives[1].riskIds, []);
  assert.deepEqual(policy.riskIds, ['wildcard', 'unsafe-inline', 'unsafe-eval', 'data-uri', 'blob-uri']);
  assert.ok(policy.findings.some((item) => item.id === 'script-src-absent'));
  assert.ok(policy.findings.some((item) => item.id === 'default-src-absent'));
  assert.ok(result.findings.some((item) => item.id === 'script-src-absent' && item.policy === 1));
  assert.ok(result.findings.some((item) => item.id === 'default-src-absent' && item.policy === 1));
});

test('source risk matching uses whole tokens for expressions and prefixes for URI sources', () => {
  const result = analyzePolicy("x-src prefix* unsafe-inline 'unsafe-inline-extra' datax: blob-not:");
  assert.deepEqual(result.policies[0].directives[0].riskIds, []);
  const prefixed = analyzePolicy('x-src DATA: BLOB: data:demo blob:demo');
  assert.deepEqual(prefixed.policies[0].directives[0].riskIds, ['data-uri', 'blob-uri']);
});

test('ignores empty semicolon segments and whitespace-only separators', () => {
  const result = analyzePolicy(' ; ; x-src one ;\n\n ; ;\n\n y-src two');
  assert.equal(result.ok, true);
  assert.equal(result.policies.length, 2);
  assert.deepEqual(result.policies.map((policy) => policy.directives.length), [1, 1]);
});

test('rejects invalid types, empty input, invalid names, and lone carriage returns without echoing input', () => {
  assert.equal(analyzePolicy(null).code, 'input-type');
  assert.equal(analyzePolicy(' \n\t ').code, 'empty-input');
  const marker = 'PrivateSyntheticMarker_bad';
  const invalid = analyzePolicy(`${marker} token`);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, 'invalid-directive-name');
  assert.equal(invalid.policy, 1);
  assert.equal(invalid.line, 1);
  assert.equal(JSON.stringify(invalid).includes(marker), false);
  const lone = analyzePolicy('x-src alpha\rmarker');
  assert.equal(lone.code, 'lone-cr');
  assert.equal(lone.line, 1);
  assert.equal(JSON.stringify(lone).includes('marker'), false);
});

test('enforces input, policy, directive, and per-directive value limits', () => {
  assert.equal(analyzePolicy(`x-src ${'a'.repeat(LIMITS.inputUnits)}`).code, 'input-too-large');
  const policyInput = Array.from({ length: LIMITS.policies + 1 }, (_, index) => `x-${index} token`).join('\n\n');
  const policies = analyzePolicy(policyInput);
  assert.equal(policies.code, 'too-many-policies');
  assert.equal(policies.policy, LIMITS.policies + 1);

  const directiveInput = Array.from({ length: LIMITS.directives + 1 }, (_, index) => `x-${index} token`).join(';');
  const directives = analyzePolicy(directiveInput);
  assert.equal(directives.code, 'too-many-directives');
  assert.equal(directives.policy, 1);

  const valuesInput = `x-src ${Array.from({ length: LIMITS.valuesPerDirective + 1 }, () => 'token').join(' ')}`;
  const values = analyzePolicy(valuesInput);
  assert.equal(values.code, 'too-many-values');
  assert.equal(values.policy, 1);
});

test('keeps the browser UMD build isolated from network and storage globals', () => {
  const source = readFileSync(new URL('../policylens.js', import.meta.url), 'utf8');
  let networkTouched = false;
  let storageTouched = false;
  const context = {
    fetch() { networkTouched = true; throw new Error('unexpected network access'); },
  };
  Object.defineProperty(context, 'localStorage', { get() { storageTouched = true; throw new Error('unexpected storage access'); } });
  runInNewContext(source, context);
  assert.equal(typeof context.PolicyLens.analyzePolicy, 'function');
  assert.equal(context.PolicyLens.analyzePolicy('x-src token').ok, true);
  assert.equal(networkTouched, false);
  assert.equal(storageTouched, false);
});
