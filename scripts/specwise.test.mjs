import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Specwise = require('../specwise.js');
const tuple = (source) => {
  const result = Specwise.analyze(source);
  assert.equal(result.ok, true, `${source} should parse: ${result.error?.message}`);
  return result.selectors.map((item) => item.specificity);
};
const failure = (source, code) => {
  const result = Specwise.analyze(source);
  assert.equal(result.ok, false, `${source} should be rejected`);
  if (code) assert.equal(result.error.code, code);
  assert.equal(Number.isSafeInteger(result.error.offset), true);
};

test('exports a frozen CommonJS API with bounded inputs', () => {
  assert.equal(Object.isFrozen(Specwise), true);
  assert.equal(Specwise.MAX_INPUT_LENGTH, 12000);
  assert.equal(Specwise.MAX_SELECTORS, 100);
  assert.equal(Object.isFrozen(Specwise.analyze('div').selectors[0].specificity), true);
});

test('counts the classic ID, class and type columns', () => {
  assert.deepEqual(tuple('#app'), [[1, 0, 0]]);
  assert.deepEqual(tuple('.card:hover'), [[0, 2, 0]]);
  assert.deepEqual(tuple('article'), [[0, 0, 1]]);
  assert.deepEqual(tuple('* > .card::before'), [[0, 1, 1]]);
  assert.deepEqual(tuple('#app .card:hover > button::before'), [[1, 2, 2]]);
  assert.equal(Specwise.compareSpecificity([1, 0, 0], [0, 99, 99]), 1);
  assert.equal(Specwise.compareSpecificity([0, 1, 0], [0, 1, 0]), 0);
  assert.equal(Specwise.compareSpecificity([0, 0, 2], [0, 1, 0]), -1);
});

test('handles functional pseudo-class max rules and where zero', () => {
  assert.deepEqual(tuple(':is(#one, .two, article) .item'), [[1, 1, 0]]);
  assert.deepEqual(tuple(':not(.muted, #active)'), [[1, 0, 0]]);
  assert.deepEqual(tuple(':has(section .item, #active)'), [[1, 0, 0]]);
  assert.deepEqual(tuple(':where(#app .card:is(#hot, .warm)) article'), [[0, 0, 1]]);
  assert.deepEqual(tuple(':custom(#ignored, .count)'), [[0, 1, 0]]);
  assert.deepEqual(tuple('::unknown(#ignored, .count)'), [[0, 0, 1]]);
});

test('handles nth-child formulas, of lists and slotted arguments', () => {
  assert.deepEqual(tuple('li:nth-child(2n + 1)'), [[0, 1, 1]]);
  assert.deepEqual(tuple('li:nth-last-child(999n + 2 of .row:is(#featured, [data-kind]))'), [[1, 2, 1]]);
  assert.deepEqual(tuple('::slotted(.chip:hover)'), [[0, 2, 1]]);
  assert.deepEqual(tuple('::part(button)'), [[0, 0, 1]]);
  assert.deepEqual(tuple('::before, ::after, ::first-letter, ::first-line'), [[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]]);
  assert.deepEqual(tuple(':before, :after, :first-letter, :first-line'), [[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]]);
});

test('tokenizes escapes, attributes, comments, namespaces and top-level lists', () => {
  assert.deepEqual(tuple(String.raw`.foo\:bar#\31 23[data-label="a,b"]`), [[1, 2, 0]]);
  assert.deepEqual(tuple(`[data-label="a,b"] [title='x\\'y']`), [[0, 2, 0]]);
  assert.deepEqual(tuple('a/* comment, ignored */b:not(.one, #two)'), [[1, 0, 2]]);
  assert.deepEqual(tuple('svg|a, *|*, |path'), [[0, 0, 1], [0, 0, 0], [0, 0, 1]]);
  assert.deepEqual(tuple('.one, :is(.two, #three), [data-value="x,y"]'), [[0, 1, 0], [1, 0, 0], [0, 1, 0]]);
});

test('splits top-level lines without splitting nested syntax', () => {
  assert.deepEqual(tuple('#one\n#two'), [[1, 0, 0], [1, 0, 0]]);
  assert.deepEqual(tuple('#one\r\n#two\r\n'), [[1, 0, 0], [1, 0, 0]]);
  assert.deepEqual(tuple('#one,\r\n#two'), [[1, 0, 0], [1, 0, 0]]);
  assert.deepEqual(tuple(':is(.one\n#two)'), [[1, 1, 0]]);
  assert.deepEqual(tuple('[data-note="one\ntwo"]'), [[0, 1, 0]]);
  assert.deepEqual(tuple('[data-note="one\\\ntwo"]'), [[0, 1, 0]]);
  assert.deepEqual(tuple('#one/* one\ntwo */.two'), [[1, 1, 0]]);
  failure('#one\n\n#two', 'empty-selector');
  failure('#one,\r\n', 'empty-selector');
});

test('enforces UTF-16 and top-level selector bounds', () => {
  assert.equal(Specwise.analyze('x'.repeat(12000)).ok, true);
  assert.equal(Specwise.analyze('x'.repeat(12001)).error.code, 'length');
  assert.equal(Specwise.analyze('x'.repeat(12001)).error.offset, 12000);
  assert.equal(Specwise.analyze('😀'.repeat(6000)).ok, true);
  assert.equal(Specwise.analyze('😀'.repeat(6001)).error.code, 'length');
  assert.equal(Specwise.analyze(Array.from({ length: 100 }, () => '.x').join(',')).ok, true);
  const tooMany = Array.from({ length: 101 }, () => '.x').join(',');
  assert.equal(Specwise.analyze(tooMany).error.code, 'selector-limit');
  assert.equal(Specwise.analyze(tooMany).error.offset, 300);
});

test('rejects nesting, malformed delimiters, empty arguments and controls', () => {
  failure('', 'empty-selector');
  failure('a,,b', 'empty-selector');
  failure('& .child', 'nesting');
  assert.equal(Specwise.analyze('#a\n&b').error.offset, 3);
  assert.equal(Specwise.analyze('a,').error.offset, 2);
  failure('[data-value="x"', 'bracket');
  failure(':is(.item', 'paren');
  failure('a/* comment', 'comment');
  failure('[data-value="unfinished]', 'quote');
  failure('a\\', 'escape');
  failure(':is()', 'empty-argument');
  failure(':is(calc())', 'empty-argument');
  failure(':nth-child(2n of )', 'empty-selector');
  failure(':nth-child(foo)', 'nth-formula');
  failure('::', 'name');
  failure(':::', 'pseudo');
  failure('a\u0000b', 'control');
  failure('-5', 'syntax');
});
