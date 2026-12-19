import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseNumbers, summarize, formatNumber, formatSummary, formatCSV, MAX_ENTRIES, MAX_INPUT_LENGTH, EXAMPLE } = require('../statwell.js');
const close = (actual, expected, tolerance = 1e-14) => assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(Math.abs(expected), Number.MIN_VALUE), `${actual} should be close to ${expected}`);
const reject = (source, code) => { const result = parseNumbers(source); assert.equal(result.ok, false, String(JSON.stringify(source)).slice(0, 100)); assert.equal(result.code, code); assert.equal('values' in result, false); };

test('decimal grammar and mixed delimiters preserve input order', () => {
  const source = ' \t-12.25, +3; .5\n0\r\n-0.0  0012.50 ,\t+.25\u00a0-000.50 ';
  assert.deepEqual(parseNumbers(source), { ok: true, values: [-12.25, 3, .5, 0, 0, 12.5, .25, -.5] });
});

test('commas are separators, never decimal marks or thousands grouping', () => {
  assert.deepEqual(parseNumbers('1,5;1,000').values, [1, 5, 1, 0]);
});

test('empty and non-text inputs are rejected', () => {
  for (const source of ['', ' ', '\t\r\n']) reject(source, 'empty');
  for (const source of [null, undefined, 1, [], {}, true]) reject(source, 'type');
});

test('empty delimiter entries are rejected, including mixed delimiter runs', () => {
  for (const source of [',', ';', ',1', '; 1', '1,', '1; ', '1,,2', '1; ;2', '1,;2', '1; ,2', '1\n,\n,2', '1,2;']) reject(source, 'delimiter');
});

test('malformed and mixed numeric formats are never partially accepted', () => {
  for (const source of ['NaN', 'Infinity', '-Infinity', '1e3', '1E-3', '0x10', '0b11', '0o7', '1_000', '1/2', '2px', '$2', '1 2oops', '1.2.3', '.', '+', '-', '++1', '--1', '+-1', '1.', '1. 2', '１２', '−1', '1:2', '1|2', '1\u200b2', '<script>1</script>']) reject(source, 'number');
});

test('absolute magnitude is checked before binary rounding at the boundary', () => {
  assert.deepEqual(parseNumbers('-1000000000000; +1000000000000.0000000; 0001000000000000').values, [-1e12, 1e12, 1e12]);
  for (const source of ['1000000000001', '-1000000000001', '1000000000000.000000001', '-1000000000000.000000001', '99999999999999999999999999999']) reject(source, 'magnitude');
});

test('small representable decimals survive; nonzero underflow is rejected', () => {
  const tiny = `0.${'0'.repeat(323)}5`;
  assert.equal(parseNumbers(tiny).values[0], Number.MIN_VALUE);
  reject(`0.${'0'.repeat(400)}1`, 'underflow');
  assert.equal(parseNumbers(`0.${'0'.repeat(400)}`).values[0], 0);
});

test('20,000-entry inclusive limit and over-limit failure', () => {
  const source = Array(MAX_ENTRIES).fill('1').join(',');
  assert.equal(parseNumbers(source).values.length, MAX_ENTRIES);
  reject(`${source},1`, 'count');
  assert.equal(summarize(parseNumbers(source).values).mean, 1);
});

test('source length inclusive limit bounds work and errors', () => {
  assert.equal(parseNumbers(' '.repeat(MAX_INPUT_LENGTH - 1) + '1').ok, true);
  reject(' '.repeat(MAX_INPUT_LENGTH) + '1', 'length');
  reject('x'.repeat(MAX_INPUT_LENGTH + 1), 'length');
  assert.ok(parseNumbers('x'.repeat(10000)).error.length < 200);
});

test('singleton uses equal hinges and undefined sample deviation', () => {
  const result = summarize([7]);
  for (const key of ['min', 'max', 'mean', 'median', 'q1', 'q3']) assert.equal(result[key], 7);
  assert.equal(result.count, 1);
  for (const key of ['range', 'iqr', 'populationSD']) assert.equal(result[key], 0);
  assert.equal(result.sampleSD, null);
});

test('equal values have zero spread at ordinary, extreme and subnormal sizes', () => {
  for (const value of [0, -0, -42.5, 1e12, -1e12, Number.MIN_VALUE, 1e-300]) {
    const result = summarize(Array(16).fill(value));
    assert.equal(result.mean, value === 0 ? 0 : value);
    assert.equal(result.range, 0);
    assert.equal(result.iqr, 0);
    assert.equal(result.populationSD, 0);
    assert.equal(result.sampleSD, 0);
  }
});

test('even two-value dataset averages both hinges separately', () => {
  const result = summarize([8, 2]);
  assert.equal(result.min, 2); assert.equal(result.max, 8);
  assert.equal(result.mean, 5); assert.equal(result.median, 5);
  assert.equal(result.q1, 2); assert.equal(result.q3, 8); assert.equal(result.iqr, 6);
  assert.equal(result.populationSD, 3); close(result.sampleSD, Math.sqrt(18));
});

test('odd Tukey hinges include the median in both halves (three and five)', () => {
  const three = summarize([1, 2, 3]);
  assert.equal(three.median, 2); assert.equal(three.q1, 1.5); assert.equal(three.q3, 2.5);
  const five = summarize([1, 2, 3, 4, 100]);
  assert.equal(five.median, 3); assert.equal(five.q1, 2); assert.equal(five.q3, 4);
  assert.equal(five.iqr, 2);
  assert.match(five.quartileMethod, /Tukey hinges.*include the overall median in both halves/);
});

test('even and odd hinge ranks for counts 4, 6, 7, 8 and 9', () => {
  for (const [count, q1, median, q3] of [[4, 1.5, 2.5, 3.5], [6, 2, 3.5, 5], [7, 2.5, 4, 5.5], [8, 2.5, 4.5, 6.5], [9, 3, 5, 7]]) {
    const result = summarize(Array.from({ length: count }, (_, i) => i + 1));
    assert.deepEqual([result.q1, result.median, result.q3], [q1, median, q3]);
  }
});

test('sample and population SD use their stated denominators', () => {
  const result = summarize([2, 4, 4, 4, 5, 5, 7, 9]);
  assert.equal(result.mean, 5);
  close(result.populationSD, 2);
  close(result.sampleSD, Math.sqrt(32 / 7));
});

test('negative, decimal and unsorted inputs calculate numeric order', () => {
  const result = summarize([10, -2, .5, -1, 2.5]);
  assert.equal(result.min, -2); assert.equal(result.max, 10);
  assert.equal(result.range, 12); assert.equal(result.mean, 2);
  assert.equal(result.median, .5); assert.equal(result.q1, -1); assert.equal(result.q3, 2.5);
});

test('compensated mean preserves small terms through catastrophic cancellation', () => {
  for (const values of [[1e12, .0001, -1e12], [-1e12, 1e12, .0001], [.0001, -1e12, 1e12]]) close(summarize(values).mean, .0001 / 3);
  close(summarize([1e12, 1, -1e12, 1, 1]).mean, .6);
});

test('corrected two-pass SD handles a mean rounded between adjacent large doubles', () => {
  const step = 2 ** -13;
  const result = summarize([1e12, 1e12 - step]);
  close(result.populationSD, step / 2);
  close(result.sampleSD, step / Math.sqrt(2));
});

test('scaled deviations avoid squaring tiny values into zero', () => {
  const result = summarize([-1e-200, 1e-200]);
  assert.equal(result.mean, 0);
  close(result.populationSD, 1e-200);
  close(result.sampleSD, Math.SQRT2 * 1e-200);
  const subnormal = summarize([-Number.MIN_VALUE, Number.MIN_VALUE]);
  assert.equal(subnormal.populationSD, Number.MIN_VALUE);
  assert.equal(subnormal.sampleSD, Number.MIN_VALUE);
});

test('extreme bounds remain finite for every numeric output', () => {
  const result = summarize(Array.from({ length: MAX_ENTRIES }, (_, i) => i % 2 ? 1e12 : -1e12));
  assert.equal(result.mean, 0); assert.equal(result.range, 2e12);
  close(result.populationSD, 1e12);
  close(result.sampleSD, 1e12 * Math.sqrt(MAX_ENTRIES / (MAX_ENTRIES - 1)));
  for (const value of Object.values(result)) if (typeof value === 'number') assert.ok(Number.isFinite(value));
});

test('large offsets retain small nonzero variance', () => {
  const values = Array.from({ length: 1000 }, (_, i) => 1e12 - i);
  const result = summarize(values);
  assert.equal(result.mean, 1e12 - 499.5);
  close(result.populationSD, Math.sqrt((1000 ** 2 - 1) / 12));
  close(result.sampleSD, Math.sqrt(1000 * 1001 / 12));
});

test('the source array is never mutated, including sorted and frozen inputs', () => {
  for (const values of [[8, 2, 10, -4], [1, 2, 3, 4], [2, 2, 1]]) {
    const original = values.slice();
    summarize(Object.freeze(values));
    assert.deepEqual(values, original);
  }
});

test('already ordered values do not require a sorting copy', () => {
  const values = [1, 2, 2, 3];
  Object.defineProperty(values, 'slice', { value: () => { throw new Error('unnecessary copy'); } });
  assert.equal(summarize(values).median, 2);
});

test('pure summarizer rejects unsafe input independently of the parser', () => {
  for (const values of [null, {}, '1,2', new Float64Array([1, 2])]) assert.throws(() => summarize(values), TypeError);
  for (const values of [[], Array(MAX_ENTRIES + 1).fill(1), [1e12 + 1], [-1e12 - 1]]) assert.throws(() => summarize(values), RangeError);
  for (const values of [[NaN], [Infinity], [-Infinity], ['1'], [undefined], Array(2), [null]]) assert.throws(() => summarize(values), TypeError);
});

test('signed zeros are normalized for presentation and output metrics', () => {
  for (const source of ['-0', '-0.000', '+0']) assert.equal(Object.is(parseNumbers(source).values[0], -0), false);
  const result = summarize([-0, 0]);
  for (const [key, value] of Object.entries(result)) if (typeof value === 'number') assert.equal(Object.is(value, -0), false, key);
});

test('display formatter rounds only its output and remains bounded', () => {
  assert.equal(formatNumber(1 / 3), '0.333333' + '333333');
  assert.equal(formatNumber(null), 'Undefined (n < 2)');
  assert.equal(formatNumber(-0), '0');
  assert.equal(formatNumber(Number.MIN_VALUE), '5e-324');
  for (const value of [1e12, -1e12, Number.MIN_VALUE, 1e-200, 2 / 3]) assert.ok(formatNumber(value).length <= 24);
  for (const value of [NaN, Infinity, undefined, '1']) assert.throws(() => formatNumber(value), TypeError);
  const result = summarize([0, 1, 0]);
  const before = { ...result };
  formatNumber(result.mean); formatSummary(result); formatCSV(result);
  assert.deepEqual(result, before);
  assert.equal(result.mean, 1 / 3);
});

test('text and CSV exports include methods, undefined SD and unrounded precision', () => {
  const result = summarize([0, 0, 1]);
  assert.match(formatSummary(result), /Mean: 0\.3333333333333333/);
  const csv = formatCSV(result);
  assert.ok(csv.startsWith('metric,value\r\n'));
  assert.match(csv, /Mean,0\.3333333333333333\r\n/);
  assert.match(csv, /Tukey hinges/);
  assert.match(formatSummary(summarize([1])), /Sample standard deviation: Undefined \(n < 2\)/);
  assert.match(formatCSV(summarize([1])), /Sample standard deviation,Undefined \(n < 2\)/);
  assert.ok(formatSummary(result).length < 2000);
  assert.ok(csv.length < 2000);
});

test('example and deterministic datasets satisfy range and SD invariants', () => {
  const example = summarize(parseNumbers(EXAMPLE).values);
  assert.deepEqual([example.count, example.min, example.q1, example.median, example.q3, example.max], [11, 12, 16.5, 21, 27, 42]);
  let seed = 123456;
  for (let count = 2; count < 100; count += 7) {
    const values = Array.from({ length: count }, () => { seed = (1_664_525 * seed + 1_013_904_223) >>> 0; return (seed % 200_001 - 100_000) / 8; });
    const result = summarize(values);
    assert.ok(result.min <= result.q1 && result.q1 <= result.median && result.median <= result.q3 && result.q3 <= result.max);
    assert.ok(result.min <= result.mean && result.mean <= result.max);
    const referenceMean = values.reduce((a, b) => a + b, 0) / count;
    const referenceSD = Math.sqrt(values.reduce((sum, value) => sum + (value - referenceMean) ** 2, 0) / count);
    close(result.mean, referenceMean);
    close(result.populationSD, referenceSD);
    close(result.sampleSD, result.populationSD * Math.sqrt(count / (count - 1)));
  }
});
