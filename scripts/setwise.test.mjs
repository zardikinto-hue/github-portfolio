import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { MAX_INPUT_LENGTH, MAX_LINES, parseList, compareLists } = require('../setwise.js');

test('splits LF, CRLF and CR records, ignores blank lines and preserves first-seen values', () => {
  const result = compareLists(' one \r\ntwo\r\none\n\n', 'two\rthree', { trimWhitespace: true });
  assert.equal(result.ok, true);
  assert.deepEqual(result.shared, ['two']);
  assert.deepEqual(result.leftOnly, ['one']);
  assert.deepEqual(result.rightOnly, ['three']);
  assert.deepEqual(result.left, { entries: 3, unique: 2, duplicates: 1 });
  assert.deepEqual(result.right, { entries: 2, unique: 2, duplicates: 0 });
});

test('case-sensitive comparison distinguishes case by default', () => {
  const result = compareLists('Maple\nMAPLE', 'maple');
  assert.deepEqual(result.shared, []);
  assert.deepEqual(result.leftOnly, ['Maple', 'MAPLE']);
  assert.deepEqual(result.rightOnly, ['maple']);
});

test('case-insensitive matching keeps the first display spelling from each side', () => {
  const result = compareLists('Maple\nMAPLE\nCedar', 'maple\nCEDAR', { caseSensitive: false });
  assert.deepEqual(result.shared, ['Maple', 'Cedar']);
  assert.equal(result.left.duplicates, 1);
});

test('optional trimming keeps surrounding spaces significant when disabled', () => {
  const trimmed = compareLists('  tag  ', 'tag', { trimWhitespace: true });
  const exact = compareLists('  tag  ', 'tag', { trimWhitespace: false });
  assert.deepEqual(trimmed.shared, ['tag']);
  assert.deepEqual(exact.shared, []);
  assert.deepEqual(exact.leftOnly, ['  tag  ']);
});

test('empty lists and lists with blank lines produce empty ordered results', () => {
  const result = compareLists('', '\r\n\n');
  assert.equal(result.ok, true);
  assert.deepEqual(result.shared, []);
  assert.deepEqual(result.leftOnly, []);
  assert.deepEqual(result.rightOnly, []);
  assert.equal(result.left.entries, 0);
});

test('prototype-like names are regular values and cannot alter returned objects', () => {
  const result = compareLists('__proto__\nconstructor\ntoString', 'constructor\n__proto__');
  assert.deepEqual(result.shared, ['__proto__', 'constructor']);
  assert.deepEqual(result.leftOnly, ['toString']);
  assert.equal(Object.getPrototypeOf(result), Object.prototype);
});

test('trailing newline does not count as an extra input line', () => {
  const source = Array(MAX_LINES).fill('entry').join('\n') + '\n';
  const result = parseList(source);
  assert.equal(result.ok, true);
  assert.equal(result.entries, MAX_LINES);
});

test('line cap counts interior blank lines while ignoring one final line break', () => {
  const source = Array(MAX_LINES).fill('').join('\n');
  assert.equal(parseList(source).ok, true);
  const tooMany = Array(MAX_LINES + 1).fill('entry').join('\n');
  assert.equal(parseList(tooMany).code, 'lines');
});

test('each side has an independent UTF-16 input bound', () => {
  assert.equal(parseList('x'.repeat(MAX_INPUT_LENGTH)).ok, true);
  assert.equal(parseList('x'.repeat(MAX_INPUT_LENGTH + 1)).code, 'length');
  assert.equal(compareLists('small', 'x'.repeat(MAX_INPUT_LENGTH + 1)).side, 'right');
});

test('invalid input types and comparison options return specific errors', () => {
  assert.equal(parseList(null).code, 'type');
  assert.equal(parseList('a', { trimWhitespace: 1 }).code, 'options');
  assert.equal(compareLists('a', null).side, 'right');
});

test('comparison counts satisfy the unique-set partition invariant', () => {
  const cases = [
    ['a\nb\na\nc', 'b\nc\nd'],
    ['', 'x\nx\ny'],
    [' x\nx', 'x\ny'],
    ['one\ntwo\nthree', 'three\nfour\none'],
  ];
  for (const [left, right] of cases) {
    const result = compareLists(left, right);
    assert.equal(result.left.unique, result.leftOnly.length + result.shared.length);
    assert.equal(result.right.unique, result.rightOnly.length + result.shared.length);
  }
});

test('large lists compare within the documented bound without quadratic scans', () => {
  const left = Array.from({ length: MAX_LINES }, (_, index) => `item-${index}`);
  const right = Array.from({ length: MAX_LINES }, (_, index) => `item-${index + MAX_LINES / 2}`);
  const result = compareLists(left.join('\n'), right.join('\n'));
  assert.equal(result.shared.length, MAX_LINES / 2);
  assert.equal(result.leftOnly.length, MAX_LINES / 2);
  assert.equal(result.rightOnly.length, MAX_LINES / 2);
});
