import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const worker = require('../regex-lens-worker.js');
const ui = require('../regex-lens.js');

test('runs named and numbered captures without a global dependency', () => {
  const result = worker.runRegex('(?<word>foo)(bar)?', 'i', 'Foo food');
  assert.equal(result.matches.length, 1);
  assert.deepEqual(result.matches[0], { index: 0, match: 'Foo', captures: ['Foo', null], named: { word: 'Foo' } });
});

test('preserves zero-length progress across Unicode surrogate pairs', () => {
  assert.deepEqual(worker.runRegex('(?=.)', 'gu', 'a😀').matches.map((item) => item.index), [0, 1]);
  assert.deepEqual(worker.runRegex('(?=.)', 'g', 'a😀').matches.map((item) => item.index), [0, 1, 2]);
  if (worker.supportedFlags('v')) assert.deepEqual(worker.runRegex('(?=.)', 'gv', 'a😀').matches.map((item) => item.index), [0, 1]);
});

test('rejects results exceeding the local capture budget instead of cloning huge payloads', () => {
  assert.throws(() => worker.runRegex('(?=(.*))', 'g', 'a'.repeat(40000)), /200,000-character/);
  assert.throws(() => worker.runRegex('(?=(a+))', 'g', 'a'.repeat(1000)), /200,000-character/);
});

test('caps global results and validates pattern, input and flags', () => {
  const result = worker.runRegex('(?=a)', 'g', 'a'.repeat(1200));
  assert.equal(result.matches.length, worker.MAX_MATCHES);
  assert.equal(result.capped, true);
  assert.equal(worker.runRegex('(?=a)', 'g', 'a'.repeat(1000)).capped, false);
  assert.throws(() => worker.runRegex('[', '', 'x'), /Invalid regular expression/);
  assert.throws(() => worker.runRegex('x', 'gg', 'x'), /Flags/);
  assert.throws(() => worker.runRegex('x', '', 'x'.repeat(worker.MAX_INPUT_LENGTH + 1)), /Sample/);
  assert.throws(() => worker.runRegex('x'.repeat(worker.MAX_PATTERN_LENGTH + 1), '', 'x'), /Pattern/);
});

test('browser helper validation detects duplicates, unsupported flags and bounds', () => {
  assert.equal(ui.validateRegexFields('a', 'g', 'a'), '');
  assert.match(ui.validateRegexFields('a', 'gg', 'a'), /unique/);
  assert.match(ui.validateRegexFields('a', 'q', 'a'), /standard/);
  assert.match(ui.validateRegexFields('a'.repeat(2049), '', ''), /2,048/);
  assert.match(ui.validateRegexFields('a', '', 'x'.repeat(100001)), /100,000/);
});

test('exports keep result data structured and text readable', () => {
  const result = { pattern: '(?<word>foo)', flags: 'g', capped: false, matches: [{ index: 2, match: 'foo', captures: ['foo'], named: { word: 'foo' } }] };
  assert.match(ui.makeExportText(result), /Match 1 at index 2: foo/);
  assert.deepEqual(JSON.parse(ui.makeExportJson(result)), result);
});
