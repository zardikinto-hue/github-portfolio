import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { inspectPointer, LIMITS } = require('../pointer-studio.js');

test('CommonJS API and limits are frozen and usable without a document', () => {
  const api = require('../pointer-studio.js');
  assert.deepEqual(Object.keys(api).sort(), ['LIMITS', 'inspectPointer']);
  assert.equal(typeof inspectPointer, 'function');
  assert.equal(Object.isFrozen(api), true);
  assert.equal(Object.isFrozen(LIMITS), true);
  assert.deepEqual(LIMITS, { inputUnits: 100000, pointerUnits: 2000, segments: 100, depth: 64, nodes: 10000 });
});

test('root primitives report type and document statistics without exposing values', () => {
  const fixtures = [
    ['null', 'null'], ['true', 'boolean'], ['false', 'boolean'], ['0', 'number'],
    ['"text😀"', 'string'], ['""', 'string'], ['[]', 'array'], ['{}', 'object'],
  ];
  for (const [json, type] of fixtures) {
    const result = inspectPointer(json, '');
    assert.equal(result.ok, true);
    assert.equal(result.found, true);
    assert.equal(result.rootType, type);
    assert.equal(result.nodeType, type);
    assert.equal(result.documentNodes, 1);
    assert.equal(result.documentDepth, 0);
    assert.deepEqual(result.segments, []);
    assert.equal(result.segmentCount, 0);
  }
  assert.equal(inspectPointer('"text😀"', '').stringLength, 6);
  assert.equal(inspectPointer('[]', '').childCount, 0);
  assert.equal(inspectPointer('{}', '').childCount, 0);
  assert.equal(inspectPointer('123', '').stringLength, null);
});

test('pointer escapes are decoded once and empty object keys are addressable', () => {
  const json = JSON.stringify({ '/': { '~1': { '': 'chosen' } } });
  const result = inspectPointer(json, '/~1/~01/');
  assert.equal(result.ok, true);
  assert.deepEqual(result.segments, ['/', '~1', '']);
  assert.equal(result.segmentCount, 3);
  assert.equal(result.found, true);
  assert.equal(result.matchedSegments, 3);
  assert.equal(result.nodeType, 'string');
  assert.equal(result.stringLength, 6);
});

test('only own object properties are traversed, including prototype-shaped data keys', () => {
  const json = '{"__proto__":{"kept":1},"constructor":"own","prototype":false,"01":"literal"}';
  for (const [pointer, type] of [['/__proto__', 'object'], ['/constructor', 'string'], ['/prototype', 'boolean']]) {
    const result = inspectPointer(json, pointer);
    assert.equal(result.found, true);
    assert.equal(result.nodeType, type);
  }
  assert.equal(inspectPointer(json, '/01').stringLength, 7);
  const inherited = inspectPointer('{"ordinary":1}', '/toString');
  assert.equal(inherited.ok, true);
  assert.equal(inherited.found, false);
  assert.equal(inherited.matchedSegments, 0);
  assert.equal(inherited.nodeType, null);
  assert.equal(inherited.childCount, null);
  assert.equal(inherited.stringLength, null);
  assert.equal({}.kept, undefined);
});

test('arrays accept only canonical in-range indices and report partial matching', () => {
  assert.equal(inspectPointer('["zero",{"leaf":true}]', '/0').nodeType, 'string');
  const found = inspectPointer('["zero",{"leaf":true}]', '/1/leaf');
  assert.equal(found.found, true);
  assert.equal(found.matchedSegments, 2);
  assert.equal(found.nodeType, 'boolean');
  for (const pointer of ['/00', '/01', '/-', '/2', '/999999999999999999999999999999999999']) {
    const result = inspectPointer('[0,1]', pointer);
    assert.equal(result.ok, true, pointer);
    assert.equal(result.found, false, pointer);
    assert.equal(result.matchedSegments, 0, pointer);
    assert.equal(result.nodeType, null, pointer);
  }
  const partial = inspectPointer('[{"present":0}]', '/0/missing/next');
  assert.equal(partial.found, false);
  assert.equal(partial.matchedSegments, 1);
  assert.deepEqual(partial.segments, ['0', 'missing', 'next']);
});

test('missing descent through primitives is a successful non-match', () => {
  for (const json of ['null', 'true', '4', '"value"']) {
    const result = inspectPointer(json, '/child');
    assert.equal(result.ok, true);
    assert.equal(result.found, false);
    assert.equal(result.matchedSegments, 0);
    assert.equal(result.rootType, json === 'null' ? 'null' : json === 'true' ? 'boolean' : json === '4' ? 'number' : 'string');
  }
});

test('JSON.parse semantics keep the last duplicate key without exposing numeric values', () => {
  const duplicate = inspectPointer('{"a":1,"a":{"b":2}}', '/a');
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.nodeType, 'object');
  assert.equal(duplicate.childCount, 1);
  assert.equal(duplicate.documentNodes, 3);
  const roundedNumber = inspectPointer('9007199254740993', '');
  assert.equal(roundedNumber.ok, true);
  assert.equal(roundedNumber.nodeType, 'number');
  assert.equal('value' in roundedNumber, false);
});

test('bad JSON and bad pointers fail with generic messages and never echo input', () => {
  const marker = 'distinctive-private-sentinel';
  const invalidJson = inspectPointer(`{"${marker}":}`, '/');
  assert.equal(invalidJson.ok, false);
  assert.equal(invalidJson.error.code, 'json');
  assert.equal(JSON.stringify(invalidJson).includes(marker), false);
  for (const pointer of ['relative', '#/item', '/bad~', '/bad~2', '/bad~~0']) {
    const result = inspectPointer(`{"${marker}":1}`, pointer);
    assert.equal(result.ok, false, pointer);
    assert.equal(result.error.code, 'pointer-syntax', pointer);
    assert.equal(JSON.stringify(result).includes(marker), false);
    assert.equal(JSON.stringify(result).includes(pointer), false);
  }
  const error = inspectPointer('invalid marker text', '');
  assert.deepEqual(Object.keys(error).sort(), ['error', 'ok']);
  assert.deepEqual(Object.keys(error.error).sort(), ['code', 'message']);
});

test('input and pointer unit limits are inclusive', () => {
  const atInputLimit = `"${'a'.repeat(LIMITS.inputUnits - 2)}"`;
  assert.equal(atInputLimit.length, LIMITS.inputUnits);
  assert.equal(inspectPointer(atInputLimit, '').ok, true);
  const tooMuchInput = inspectPointer(`"${'a'.repeat(LIMITS.inputUnits - 1)}"`, '');
  assert.equal(tooMuchInput.ok, false);
  assert.equal(tooMuchInput.error.code, 'input-limit');
  assert.equal(inspectPointer(`"${'😀'.repeat((LIMITS.inputUnits - 2) / 2)}"`, '').ok, true);
  assert.equal(inspectPointer(`"${'😀'.repeat(LIMITS.inputUnits / 2)}"`, '').error.code, 'input-limit');

  const key = 'x'.repeat(LIMITS.pointerUnits - 1);
  const atPointerLimit = inspectPointer(`{"${key}":0}`, `/${key}`);
  assert.equal(atPointerLimit.ok, true);
  assert.equal(atPointerLimit.found, true);
  const tooMuchPointer = inspectPointer('{}', `/${'x'.repeat(LIMITS.pointerUnits)}`);
  assert.equal(tooMuchPointer.ok, false);
  assert.equal(tooMuchPointer.error.code, 'pointer-limit');
  for (const [json, pointer] of [[null, ''], ['{}', null], [[], '']]) {
    assert.equal(inspectPointer(json, pointer).error.code, 'type');
  }
});

test('segment limit is inclusive and counts empty segments', () => {
  const atLimit = '/'.repeat(LIMITS.segments);
  assert.equal(inspectPointer('null', atLimit).ok, true);
  assert.equal(inspectPointer('null', atLimit).segmentCount, LIMITS.segments);
  const tooMany = '/'.repeat(LIMITS.segments + 1);
  const result = inspectPointer('null', tooMany);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'segment-limit');
});

test('document depth is iterative, root depth is zero, and the cap is inclusive', () => {
  const accepted = '['.repeat(LIMITS.depth) + '0' + ']'.repeat(LIMITS.depth);
  const result = inspectPointer(accepted, '');
  assert.equal(result.ok, true);
  assert.equal(result.documentDepth, LIMITS.depth);
  assert.equal(result.documentNodes, LIMITS.depth + 1);
  const rejected = '['.repeat(LIMITS.depth + 1) + '0' + ']'.repeat(LIMITS.depth + 1);
  assert.equal(inspectPointer(rejected, '').error.code, 'depth-limit');
});

test('document node count includes containers and primitives with an inclusive cap', () => {
  const accepted = `[${Array(LIMITS.nodes - 1).fill('0').join(',')}]`;
  const result = inspectPointer(accepted, '');
  assert.equal(result.ok, true);
  assert.equal(result.documentNodes, LIMITS.nodes);
  assert.equal(result.childCount, LIMITS.nodes - 1);
  const rejected = `[${Array(LIMITS.nodes).fill('0').join(',')}]`;
  assert.equal(inspectPointer(rejected, '').error.code, 'node-limit');
});

test('loading the UMD browser build only attaches the API and touches no browser services', () => {
  const source = readFileSync(new URL('../pointer-studio.js', import.meta.url), 'utf8');
  let touches = 0;
  const browserWindow = {};
  for (const name of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(browserWindow, name, { get() { touches += 1; return {}; } });
  }
  const context = {
    window: browserWindow,
    fetch() { touches += 1; },
    XMLHttpRequest() { touches += 1; },
  };
  vm.runInNewContext(source, context, { timeout: 1000 });
  assert.equal(typeof browserWindow.PointerStudio.inspectPointer, 'function');
  assert.equal(Object.isFrozen(browserWindow.PointerStudio.LIMITS), true);
  assert.equal(touches, 0);
});
