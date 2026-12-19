import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const radix = require('../radix.js');
const {
  MIN_BASE,
  MAX_BASE,
  MAX_DIGITS,
  STANDARD_BASES,
  PLAIN_FILENAME,
  JSON_FILENAME,
  PLAIN_MIME,
  JSON_MIME,
  EXAMPLE_INPUT,
  EXAMPLE_INPUT_BASE,
  EXAMPLE_CUSTOM_BASE,
  TOO_MANY_ERROR,
  EMPTY_VALUE_ERROR,
  parseInteger,
  convertInteger,
  groupSize,
  groupDigits,
  displayValue,
  digitRange,
  digitsHelp,
  buildExports,
} = radix;

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const BASES = Array.from({ length: 35 }, (_, index) => index + 2);
const INPUT_BASE_ERROR = 'Input base must be a whole number from 2 to 36.';
const CUSTOM_BASE_ERROR = 'Custom base must be a whole number from 2 to 36.';

// Independent oracle: weighted power sum instead of Horner, repeated division instead of BigInt.toString.
function oracleValue(input, base) {
  const clean = input.trim().replace(/[ _]/g, '');
  const sign = clean.startsWith('-') ? -1n : 1n;
  const body = clean.replace(/^[+-]/, '').toUpperCase();
  const big = BigInt(base);
  let total = 0n;
  for (let index = 0; index < body.length; index += 1) {
    total += BigInt(DIGITS.indexOf(body[index])) * (big ** BigInt(body.length - 1 - index));
  }
  return sign * total;
}

function oracleDigits(value, base) {
  if (value === 0n) return '0';
  const negative = value < 0n;
  let rest = negative ? -value : value;
  const big = BigInt(base);
  let out = '';
  while (rest > 0n) {
    out = DIGITS[Number(rest % big)] + out;
    rest /= big;
  }
  return negative ? `-${out}` : out;
}

function oracleBits(value) {
  return value === 0n ? 0 : oracleDigits(value < 0n ? -value : value, 2).length;
}

function expectValueError(input, base, message) {
  const result = parseInteger(input, base);
  assert.equal(result.ok, false, `expected failure for ${JSON.stringify(input)} base ${base}`);
  assert.deepEqual(result.errors, [{ field: 'value', message }]);
}

test('exposes documented bounds, export names and MIME types', () => {
  assert.equal(MIN_BASE, 2);
  assert.equal(MAX_BASE, 36);
  assert.equal(MAX_DIGITS, 1024);
  assert.deepEqual(STANDARD_BASES, [2, 8, 10, 16]);
  assert.equal(PLAIN_FILENAME, 'radix.txt');
  assert.equal(JSON_FILENAME, 'radix.json');
  assert.equal(PLAIN_MIME, 'text/plain;charset=utf-8');
  assert.equal(JSON_MIME, 'application/json;charset=utf-8');
  assert.equal(EXAMPLE_INPUT, '-7FFF_FFFF_FFFF_FFFF');
  assert.equal(EXAMPLE_INPUT_BASE, 16);
  assert.equal(EXAMPLE_CUSTOM_BASE, 36);
  assert.equal(EMPTY_VALUE_ERROR, 'Enter an integer to convert.');
  assert.equal(TOO_MANY_ERROR, 'Too many digits: the limit is 1,024 digits after the sign and separators are removed.');
});

test('known vectors across bases 2, 3, 8, 10, 12, 16, 36 and signed values', () => {
  const vectors = [
    {
      input: '255', base: 10, custom: 2, value: '255', bits: 8, digits: 3, sign: 'positive', customDigits: 8,
      outputs: { binary: '11111111', octal: '377', decimal: '255', hex: 'FF', custom: '11111111' },
    },
    {
      input: 'ff', base: 16, custom: 36, value: '255', bits: 8, digits: 2, sign: 'positive', customDigits: 2,
      outputs: { binary: '11111111', octal: '377', decimal: '255', hex: 'FF', custom: '73' },
    },
    {
      input: '2A', base: 16, custom: 36, value: '42', bits: 6, digits: 2, sign: 'positive', customDigits: 2,
      outputs: { binary: '101010', octal: '52', decimal: '42', hex: '2A', custom: '16' },
    },
    {
      input: '+2a', base: 16, custom: 36, value: '42', bits: 6, digits: 2, sign: 'positive', customDigits: 2,
      outputs: { binary: '101010', octal: '52', decimal: '42', hex: '2A', custom: '16' },
    },
    {
      input: '-2A', base: 16, custom: 36, value: '-42', bits: 6, digits: 2, sign: 'negative', customDigits: 2,
      outputs: { binary: '-101010', octal: '-52', decimal: '-42', hex: '-2A', custom: '-16' },
    },
    {
      input: '-42', base: 10, custom: 16, value: '-42', bits: 6, digits: 2, sign: 'negative', customDigits: 2,
      outputs: { binary: '-101010', octal: '-52', decimal: '-42', hex: '-2A', custom: '-2A' },
    },
    {
      input: '0', base: 10, custom: 36, value: '0', bits: 0, digits: 1, sign: 'zero', customDigits: 1,
      outputs: { binary: '0', octal: '0', decimal: '0', hex: '0', custom: '0' },
    },
    {
      input: '-0', base: 10, custom: 36, value: '0', bits: 0, digits: 1, sign: 'zero', customDigits: 1,
      outputs: { binary: '0', octal: '0', decimal: '0', hex: '0', custom: '0' },
    },
    {
      input: '+000', base: 8, custom: 2, value: '0', bits: 0, digits: 3, sign: 'zero', customDigits: 1,
      outputs: { binary: '0', octal: '0', decimal: '0', hex: '0', custom: '0' },
    },
    {
      input: 'zz', base: 36, custom: 2, value: '1295', bits: 11, digits: 2, sign: 'positive', customDigits: 11,
      outputs: { binary: '10100001111', octal: '2417', decimal: '1295', hex: '50F', custom: '10100001111' },
    },
    {
      input: 'DEAD_BEEF', base: 16, custom: 36, value: '3735928559', bits: 32, digits: 8, sign: 'positive', customDigits: 7,
      outputs: { binary: '11011110101011011011111011101111', octal: '33653337357', decimal: '3735928559', hex: 'DEADBEEF', custom: '1PS9WXB' },
    },
    {
      input: '2101', base: 3, custom: 12, value: '64', bits: 7, digits: 4, sign: 'positive', customDigits: 2,
      outputs: { binary: '1000000', octal: '100', decimal: '64', hex: '40', custom: '54' },
    },
    {
      input: '777', base: 8, custom: 3, value: '511', bits: 9, digits: 3, sign: 'positive', customDigits: 6,
      outputs: { binary: '111111111', octal: '777', decimal: '511', hex: '1FF', custom: '200221' },
    },
    {
      input: 'B0', base: 12, custom: 36, value: '132', bits: 8, digits: 2, sign: 'positive', customDigits: 2,
      outputs: { binary: '10000100', octal: '204', decimal: '132', hex: '84', custom: '3O' },
    },
    {
      input: '1010_1010', base: 2, custom: 3, value: '170', bits: 8, digits: 8, sign: 'positive', customDigits: 5,
      outputs: { binary: '10101010', octal: '252', decimal: '170', hex: 'AA', custom: '20022' },
    },
    {
      input: '18446744073709551615', base: 10, custom: 36, value: '18446744073709551615', bits: 64, digits: 20, sign: 'positive', customDigits: 13,
      outputs: { binary: '1'.repeat(64), octal: '1777777777777777777777', decimal: '18446744073709551615', hex: 'FFFFFFFFFFFFFFFF', custom: '3W5E11264SGSF' },
    },
    {
      input: '-8000000000000000', base: 16, custom: 36, value: '-9223372036854775808', bits: 64, digits: 16, sign: 'negative', customDigits: 13,
      outputs: { binary: `-1${'0'.repeat(63)}`, octal: '-1000000000000000000000', decimal: '-9223372036854775808', hex: '-8000000000000000', custom: '-1Y2P0IJ32E8E8' },
    },
    {
      input: EXAMPLE_INPUT, base: EXAMPLE_INPUT_BASE, custom: EXAMPLE_CUSTOM_BASE, value: '-9223372036854775807', bits: 63, digits: 16, sign: 'negative', customDigits: 13,
      outputs: { binary: `-${'1'.repeat(63)}`, octal: '-777777777777777777777', decimal: '-9223372036854775807', hex: '-7FFFFFFFFFFFFFFF', custom: '-1Y2P0IJ32E8E7' },
    },
  ];
  for (const vector of vectors) {
    const result = convertInteger(vector.input, vector.base, vector.custom);
    const label = `${vector.input} base ${vector.base} custom ${vector.custom}`;
    assert.equal(result.ok, true, label);
    assert.deepEqual(result.errors, [], label);
    assert.deepEqual(result.outputs, vector.outputs, label);
    assert.equal(result.value, BigInt(vector.value), label);
    assert.equal(result.input, vector.input, label);
    assert.equal(result.inputBase, vector.base, label);
    assert.equal(result.customBase, vector.custom, label);
    assert.equal(result.bitLength, vector.bits, label);
    assert.equal(result.digits, vector.digits, label);
    assert.equal(result.sign, vector.sign, label);
    assert.equal(result.negative, vector.sign === 'negative', label);
    assert.equal(result.customDigits, vector.customDigits, label);
    assert.equal(result.magnitude, BigInt(vector.value) < 0n ? -BigInt(vector.value) : BigInt(vector.value), label);
    const oracle = oracleValue(vector.input, vector.base);
    assert.equal(result.value, oracle, label);
    assert.equal(result.outputs.binary, oracleDigits(oracle, 2), label);
    assert.equal(result.outputs.octal, oracleDigits(oracle, 8), label);
    assert.equal(result.outputs.decimal, oracleDigits(oracle, 10), label);
    assert.equal(result.outputs.hex, oracleDigits(oracle, 16), label);
    assert.equal(result.outputs.custom, oracleDigits(oracle, vector.custom), label);
  }
});

test('every input base and custom base 2–36 agrees with the independent oracle', () => {
  for (const base of BASES) {
    for (const value of [0n, 1n, BigInt(base) - 1n, BigInt(base), BigInt(base) + 1n, 35n, 36n, 37n, 255n, 256n, 123456789n]) {
      const input = oracleDigits(value, base);
      const result = convertInteger(input, base, base);
      assert.equal(result.ok, true, `value ${value} base ${base}`);
      assert.equal(result.value, value, `value ${value} base ${base}`);
      assert.equal(result.outputs.binary, oracleDigits(value, 2));
      assert.equal(result.outputs.octal, oracleDigits(value, 8));
      assert.equal(result.outputs.decimal, oracleDigits(value, 10));
      assert.equal(result.outputs.hex, oracleDigits(value, 16));
      assert.equal(result.outputs.custom, oracleDigits(value, base));
      assert.equal(result.bitLength, oracleBits(value));
      assert.equal(result.digits, oracleDigits(value, base).length);
      assert.equal(result.sign, value === 0n ? 'zero' : 'positive');
      assert.equal(parseInteger(input.toLowerCase(), base).value, value, `lowercase base ${base}`);
    }
  }
});

test('large integers stay exact well beyond Number.MAX_SAFE_INTEGER', () => {
  const cases = [
    ['9007199254740993', 10, '9007199254740993', '20000000000001'],
    ['9007199254740995', 10, '9007199254740995', '20000000000003'],
    ['18446744073709551617', 10, '18446744073709551617', '10000000000000001'],
    ['-18446744073709551617', 10, '-18446744073709551617', '-10000000000000001'],
    ['1' + '0'.repeat(50), 2, '1125899906842624', '4000000000000'],
    ['FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF', 16, '340282366920938463463374607431768211455', 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF'],
  ];
  for (const [input, base, decimal, hex] of cases) {
    const value = oracleValue(input, base);
    assert.equal(value.toString(), decimal);
    const result = convertInteger(input, base, 16);
    assert.equal(result.value, value, input);
    assert.equal(result.outputs.decimal, decimal, input);
    assert.equal(result.outputs.hex, hex, input);
    assert.equal(result.outputs.hex, oracleDigits(value, 16), input);
    assert.equal(result.bitLength, oracleBits(value), input);
    // The last significant digit must survive; rounding to a double would lose it.
    assert.ok(result.outputs.decimal.endsWith(decimal.at(-1)), input);
  }
  const big = 123456789012345678901234567890123456789n;
  const result = convertInteger(oracleDigits(big, 7), 7, 13);
  assert.equal(result.value, big);
  assert.equal(result.outputs.custom, oracleDigits(big, 13));
  assert.equal(result.outputs.hex, '5CE0E9A56015FEC5AADFA328AE398115');
});

test('separators: valid single spaces and underscores are ignored, outer whitespace is trimmed', () => {
  const valid = [
    ['1 000 000', 10, 1000000n, 7, '1 000 000'],
    ['1_000_000', 10, 1000000n, 7, '1_000_000'],
    ['DEAD_BEEF', 16, 3735928559n, 8, 'DEAD_BEEF'],
    ['dead beef', 16, 3735928559n, 8, 'dead beef'],
    ['1010_1010', 2, 170n, 8, '1010_1010'],
    ['1111 0000 1111 0000', 2, 0xF0F0n, 16, '1111 0000 1111 0000'],
    ['1 2 3', 10, 123n, 3, '1 2 3'],
    ['-1_0 1', 2, -5n, 3, '-1_0 1'],
    ['+FF FF', 16, 65535n, 4, '+FF FF'],
    ['  FF  ', 16, 255n, 2, 'FF'],
    ['\t 42 \n', 10, 42n, 2, '42'],
    ['\u00a07_7\u00a0', 8, 63n, 2, '7_7'],
    ['Z Z', 36, 1295n, 2, 'Z Z'],
  ];
  for (const [input, base, value, digits, trimmed] of valid) {
    const parsed = parseInteger(input, base);
    assert.equal(parsed.ok, true, JSON.stringify(input));
    assert.equal(parsed.value, value, JSON.stringify(input));
    assert.equal(parsed.magnitude, value < 0n ? -value : value, JSON.stringify(input));
    assert.equal(parsed.digits, digits, JSON.stringify(input));
    assert.equal(parsed.input, trimmed, JSON.stringify(input));
    const converted = convertInteger(input, base, 16);
    assert.equal(converted.value, value, JSON.stringify(input));
    assert.equal(converted.digits, digits, JSON.stringify(input));
  }
});

test('separators in invalid positions are rejected with precise messages', () => {
  const repeated = 'Separators cannot repeat. Use one space or underscore between digits.';
  const cases = [
    ['_12', 10, 'A separator cannot come before the first digit.'],
    ['__1', 10, 'A separator cannot come before the first digit.'],
    ['12_', 10, 'A separator cannot come after the last digit.'],
    ['1 2 ', 10, '1 2'], // trailing outer whitespace is trimmed, so this stays valid
    ['1__2', 10, repeated],
    ['1  2', 10, repeated],
    ['1 _2', 10, repeated],
    ['1_ 2', 10, repeated],
    ['1__', 10, repeated],
    ['- 12', 10, 'A sign must be followed directly by a digit.'],
    ['+_1', 10, 'A sign must be followed directly by a digit.'],
    ['- _1', 10, 'A sign must be followed directly by a digit.'],
    ['12 _', 10, repeated],
    ['1_2_', 10, 'A separator cannot come after the last digit.'],
  ];
  for (const [input, base, message] of cases) {
    if (message === '1 2') {
      assert.equal(parseInteger(input, base).ok, true, 'outer whitespace is trimmed first');
      continue;
    }
    expectValueError(input, base, message);
  }
  // Outer whitespace is trimmed before separator rules apply, so a trimmed leading separator still fails.
  expectValueError('  _12  ', 10, 'A separator cannot come before the first digit.');
  expectValueError('  12_  ', 10, 'A separator cannot come after the last digit.');
});

test('empty input, signs and invalid characters produce precise field errors', () => {
  expectValueError('', 10, 'Enter an integer to convert.');
  expectValueError('   ', 10, 'Enter an integer to convert.');
  expectValueError('\t\n ', 10, 'Enter an integer to convert.');
  expectValueError('+', 10, 'Enter at least one digit after the sign.');
  expectValueError('-', 10, 'Enter at least one digit after the sign.');
  expectValueError('-  ', 10, 'Enter at least one digit after the sign.');
  expectValueError('+_', 10, 'A sign must be followed directly by a digit.');
  expectValueError('2', 2, '"2" is not a valid digit in base 2. Valid digits: 0–1.');
  expectValueError('102', 2, '"2" is not a valid digit in base 2. Valid digits: 0–1.');
  expectValueError('8', 8, '"8" is not a valid digit in base 8. Valid digits: 0–7.');
  expectValueError('G', 16, '"G" is not a valid digit in base 16. Valid digits: 0–9, A–F.');
  expectValueError('a', 10, '"a" is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('0x10', 16, '"x" is not a valid digit in base 16. Valid digits: 0–9, A–F.');
  expectValueError('0b101', 2, '"b" is not a valid digit in base 2. Valid digits: 0–1.');
  expectValueError('1.5', 10, '"." is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('1,000', 10, '"," is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('1e3', 10, '"e" is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('12\n34', 10, 'U+000A is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('12\t34', 10, 'U+0009 is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('12\u00a034', 10, 'U+00A0 is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('1-2', 10, '"-" is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('+-1', 10, '"-" is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('--1', 10, '"-" is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('\u221242', 10, 'U+2212 is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('\u0663', 10, 'U+0663 is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('\ud83d\ude00', 10, 'U+1F600 is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('"', 10, 'U+0022 is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('z', 35, '"z" is not a valid digit in base 35. Valid digits: 0–9, A–Y.');
  expectValueError('Z', 35, '"Z" is not a valid digit in base 35. Valid digits: 0–9, A–Y.');
  // Invalid characters win only at their own position; the first fault is reported.
  expectValueError('1_2!', 10, '"!" is not a valid digit in base 10. Valid digits: 0–9.');
  expectValueError('x_1', 16, '"x" is not a valid digit in base 16. Valid digits: 0–9, A–F.');
  // Non-string inputs are rejected rather than coerced.
  for (const bad of [null, undefined, 42, 42n, ['1'], { value: 1 }, true]) {
    const parsed = parseInteger(bad, 10);
    assert.equal(parsed.ok, false);
    assert.deepEqual(parsed.errors, [{ field: 'value', message: 'Integer input must be text.' }]);
  }
});

test('base validation rejects out-of-range and non-integer bases with per-field errors', () => {
  for (const base of [1, 0, -2, 37, 100, 2.5, 16.1, NaN, Infinity, -Infinity, '10', null, undefined, 10n, true]) {
    const parsed = parseInteger('10', base);
    assert.equal(parsed.ok, false, `base ${String(base)}`);
    assert.deepEqual(parsed.errors, [{ field: 'base', message: INPUT_BASE_ERROR }]);
    const converted = convertInteger('10', base, 10);
    assert.equal(converted.ok, false);
    assert.deepEqual(converted.errors, [{ field: 'base', message: INPUT_BASE_ERROR }]);
  }
  for (const custom of [1, 0, -3, 37, 2.5, NaN, Infinity, '36', null, 36n]) {
    const converted = convertInteger('10', 10, custom);
    assert.equal(converted.ok, false, `custom ${String(custom)}`);
    assert.deepEqual(converted.errors, [{ field: 'customBase', message: CUSTOM_BASE_ERROR }]);
  }
  assert.deepEqual(convertInteger('10', 1, 37).errors, [
    { field: 'base', message: INPUT_BASE_ERROR },
    { field: 'customBase', message: CUSTOM_BASE_ERROR },
  ]);
  // Base errors are reported before value errors, and both boundary bases are accepted.
  assert.deepEqual(convertInteger('', 1, 37).errors, [
    { field: 'base', message: INPUT_BASE_ERROR },
    { field: 'customBase', message: CUSTOM_BASE_ERROR },
  ]);
  assert.equal(convertInteger('10', 2, 36).outputs.binary, '10');
  assert.equal(convertInteger('z', 36, 2).outputs.binary, '100011');
  for (const base of [2, 8, 10, 16]) assert.equal(convertInteger('11', base, 36).inputBase, base);
  assert.equal(digitRange(2), '0–1');
  assert.equal(digitRange(10), '0–9');
  assert.equal(digitRange(11), '0–9, A');
  assert.equal(digitRange(16), '0–9, A–F');
  assert.equal(digitRange(36), '0–9, A–Z');
  assert.equal(digitsHelp(10), 'Digits allowed: 0–9.');
  assert.equal(digitsHelp(11), 'Digits allowed: 0–9, A. Letter case is ignored.');
  assert.equal(digitsHelp(16), 'Digits allowed: 0–9, A–F. Letter case is ignored.');
  assert.equal(digitsHelp(36), 'Digits allowed: 0–9, A–Z. Letter case is ignored.');
});

test('the 1,024-digit bound is enforced after the sign and separators are removed', () => {
  const maxBinary = convertInteger('1'.repeat(1024), 2, 16);
  assert.equal(maxBinary.ok, true);
  assert.equal(maxBinary.value, (1n << 1024n) - 1n);
  assert.equal(maxBinary.bitLength, 1024);
  assert.equal(maxBinary.digits, 1024);
  assert.equal(maxBinary.outputs.hex, 'F'.repeat(256));

  const maxHex = convertInteger('F'.repeat(1024), 16, 2);
  assert.equal(maxHex.ok, true);
  assert.equal(maxHex.value, (1n << 4096n) - 1n);
  assert.equal(maxHex.bitLength, 4096);
  assert.equal(maxHex.outputs.binary, '1'.repeat(4096));
  assert.equal(maxHex.outputs.hex, 'F'.repeat(1024));
  assert.equal(maxHex.outputs.decimal, ((1n << 4096n) - 1n).toString());

  const max36 = convertInteger('z'.repeat(1024), 36, 36);
  assert.equal(max36.ok, true);
  assert.equal(max36.value, (36n ** 1024n) - 1n);
  assert.equal(max36.bitLength, 5295);
  assert.equal(max36.outputs.binary.length, 5295);
  assert.equal(max36.outputs.custom, 'Z'.repeat(1024));
  assert.equal(max36.customDigits, 1024);
  assert.equal(max36.value.toString(36).toUpperCase(), 'Z'.repeat(1024));

  for (const [digit, base] of [['1', 2], ['9', 10], ['F', 16], ['Z', 36]]) {
    const result = convertInteger(digit.repeat(1025), base, 10);
    assert.equal(result.ok, false, `base ${base}`);
    assert.deepEqual(result.errors, [{ field: 'value', message: TOO_MANY_ERROR }]);
  }
  // Leading zeros count; the sign and separators do not.
  assert.equal(convertInteger('0'.repeat(1024), 10, 36).ok, true);
  assert.deepEqual(convertInteger('0'.repeat(1025), 10, 36).errors, [{ field: 'value', message: TOO_MANY_ERROR }]);
  assert.equal(convertInteger(`-${'1'.repeat(1024)}`, 10, 16).ok, true);
  assert.equal(convertInteger(`-${'1'.repeat(1024)}`, 10, 16).value, -(10n ** 1024n - 1n) / 9n);
  assert.deepEqual(convertInteger(`-${'1'.repeat(1025)}`, 10, 16).errors, [{ field: 'value', message: TOO_MANY_ERROR }]);
  const spaced = convertInteger('1 '.repeat(1023) + '1', 2, 16);
  assert.equal(spaced.ok, true);
  assert.equal(spaced.digits, 1024);
  assert.equal(spaced.value, (1n << 1024n) - 1n);
  assert.deepEqual(convertInteger('1 '.repeat(1024) + '1', 2, 16).errors, [{ field: 'value', message: TOO_MANY_ERROR }]);
  assert.deepEqual(convertInteger(`-${'1_'.repeat(1024)}1`, 2, 16).errors, [{ field: 'value', message: TOO_MANY_ERROR }]);
  // A leading-zero prefix pushes the significant part out of bounds only by digit count.
  assert.equal(convertInteger('0'.repeat(1023) + '7', 10, 36).value, 7n);
  assert.equal(convertInteger('0'.repeat(1023) + '7', 10, 36).digits, 1024);
});

test('oversized and malformed long inputs are rejected quickly without unbounded work', () => {
  const started = performance.now();
  for (const [input, base, message] of [
    ['1'.repeat(200000), 10, TOO_MANY_ERROR],
    ['z'.repeat(200000), 36, TOO_MANY_ERROR],
    ['1_'.repeat(200000), 2, TOO_MANY_ERROR],
    ['0'.repeat(200000), 16, TOO_MANY_ERROR],
    [`,${'1'.repeat(200000)}`, 10, '"," is not a valid digit in base 10. Valid digits: 0–9.'],
    ['_'.repeat(200000), 10, 'A separator cannot come before the first digit.'],
    ['1_'.repeat(199999) + '1_', 10, TOO_MANY_ERROR],
  ]) {
    const result = convertInteger(input, base, 16);
    assert.equal(result.ok, false);
    assert.deepEqual(result.errors, [{ field: 'value', message }]);
  }
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1500, `bounded rejection took ${elapsed} ms`);
});

test('bit length and sign handling stay accurate for zero, one, powers of two and negatives', () => {
  const cases = [
    ['0', 10, 0, 'zero', 0, '0', '0', '0', '0', '0'],
    ['-0', 10, 0, 'zero', 0, '0', '0', '0', '0', '0'],
    ['+0', 10, 0, 'zero', 0, '0', '0', '0', '0', '0'],
    ['0000', 16, 0, 'zero', 0, '0', '0', '0', '0', '0'],
    ['1', 10, 1, 'positive', 1, '1', '1', '1', '1', '1'],
    ['-1', 10, -1, 'negative', 1, '-1', '-1', '-1', '-1', '-1'],
    ['2', 10, 2, 'positive', 2, '10', '2', '2', '2', '2'],
    ['-2', 10, -2, 'negative', 2, '-10', '-2', '-2', '-2', '-2'],
    ['255', 10, 255, 'positive', 8, '11111111', '377', '255', 'FF', '73'],
    ['256', 10, 256, 'positive', 9, '100000000', '400', '256', '100', '74'],
    ['-255', 10, -255, 'negative', 8, '-11111111', '-377', '-255', '-FF', '-73'],
    ['-256', 10, -256, 'negative', 9, '-100000000', '-400', '-256', '-100', '-74'],
    ['-FF', 16, -255, 'negative', 8, '-11111111', '-377', '-255', '-FF', '-73'],
    ['100000000', 16, 4294967296, 'positive', 33, '1' + '0'.repeat(32), '40000000000', '4294967296', '100000000', '1Z141Z4'],
  ];
  for (const [input, base, value, sign, bits, binary, octal, decimal, hex, custom] of cases) {
    const result = convertInteger(input, base, 36);
    assert.equal(result.ok, true, input);
    assert.equal(result.value, BigInt(value), input);
    assert.equal(result.sign, sign, input);
    assert.equal(result.negative, sign === 'negative', input);
    assert.equal(result.bitLength, bits, input);
    assert.equal(result.outputs.binary, binary, input);
    assert.equal(result.outputs.octal, octal, input);
    assert.equal(result.outputs.decimal, decimal, input);
    assert.equal(result.outputs.hex, hex, input);
    assert.equal(result.outputs.custom, custom, input);
    assert.equal(result.bitLength, oracleBits(BigInt(value)), input);
  }
  // -1 is one magnitude bit, not a fixed-width two's complement pattern.
  assert.equal(convertInteger('-1', 10, 2).bitLength, 1);
  assert.equal(convertInteger('-1', 10, 2).outputs.binary, '-1');
  assert.equal(convertInteger('-1', 10, 2).outputs.hex, '-1');
});

test('display grouping keeps a leading minus with the first group and sizes by base', () => {
  const sizes = { 2: 4, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3, 10: 3, 11: 4, 12: 4, 13: 4, 14: 4, 15: 4, 16: 4, 17: 6, 24: 6, 35: 6, 36: 6 };
  for (const [base, size] of Object.entries(sizes)) assert.equal(groupSize(Number(base)), size, `base ${base}`);

  assert.equal(groupDigits('1111000011110000', 4), '1111 0000 1111 0000');
  assert.equal(groupDigits('-1111000011110000', 4), '-1111 0000 1111 0000');
  assert.equal(groupDigits('10101010', 4), '1010 1010');
  assert.equal(groupDigits('-10101010', 4), '-1010 1010');
  assert.equal(groupDigits('1000000', 3), '1 000 000');
  assert.equal(groupDigits('-1000000', 3), '-1 000 000');
  assert.equal(groupDigits('123', 3), '123');
  assert.equal(groupDigits('-42', 4), '-42');
  assert.equal(groupDigits('0', 3), '0');
  assert.equal(groupDigits('123456', 6), '123456');
  assert.equal(groupDigits('1234567', 6), '1 234567');
  assert.equal(groupDigits('-1Y2P0IJ32E8E7', 6), '-1 Y2P0IJ 32E8E7');
  assert.equal(groupDigits('DEADBEEF', 4), 'DEAD BEEF');
  assert.equal(groupDigits('FFFFFFFFFFFFFFFF', 4), 'FFFF FFFF FFFF FFFF');
  assert.equal(groupDigits('-7FFFFFFFFFFFFFFF', 4), '-7FFF FFFF FFFF FFFF');
  assert.equal(groupDigits('777777777777777777777', 3), '777 777 777 777 777 777 777');
  assert.equal(groupDigits('1234', 4), '1234');
  assert.equal(groupDigits('12345', 4), '1 2345');
  // Defensive no-ops do not throw or alter unexpected inputs.
  assert.equal(groupDigits('1234', 0), '1234');
  assert.equal(groupDigits('1234', -3), '1234');
  assert.equal(groupDigits('1234', 1.5), '1234');
  assert.equal(groupDigits(null, 4), null);
  assert.equal(groupDigits(undefined, 4), undefined);

  assert.equal(displayValue('-1Y2P0IJ32E8E7', 36, false), '-1Y2P0IJ32E8E7');
  assert.equal(displayValue('-1Y2P0IJ32E8E7', 36, true), '-1 Y2P0IJ 32E8E7');
  assert.equal(displayValue('10101010', 8, true), '10 101 010');
  // Grouping is display-only: the raw result and every export stay ungrouped.
  const result = convertInteger('255', 10, 2);
  assert.equal(displayValue(result.outputs.hex, 16, true), 'FF');
  assert.equal(result.outputs.hex, 'FF');
  assert.equal(displayValue(result.outputs.binary, 2, true), '1111 1111');
  assert.equal(result.outputs.binary, '11111111');
  assert.equal(buildExports(result).plain.content, 'radix\nbase 2: 11111111\nbase 8: 377\nbase 10: 255\nbase 16: FF\n');
});

test('plain-text export is exact, raw and lists the custom base once', () => {
  const example = convertInteger(EXAMPLE_INPUT, EXAMPLE_INPUT_BASE, EXAMPLE_CUSTOM_BASE);
  const exported = buildExports(example);
  assert.equal(exported.plain.filename, 'radix.txt');
  assert.equal(exported.plain.mime, 'text/plain;charset=utf-8');
  assert.equal(exported.json.filename, 'radix.json');
  assert.equal(exported.json.mime, 'application/json;charset=utf-8');
  const expectedPlain = [
    'radix',
    `base 2: -${'1'.repeat(63)}`,
    'base 8: -777777777777777777777',
    'base 10: -9223372036854775807',
    'base 16: -7FFFFFFFFFFFFFFF',
    'base 36: -1Y2P0IJ32E8E7',
    '',
  ].join('\n');
  assert.equal(exported.plain.content, expectedPlain);
  assert.ok(exported.plain.content.endsWith('\n'));
  assert.equal(exported.plain.content.includes('\r'), false);
  assert.equal(exported.plain.content.includes('_'), false);

  // Custom base that repeats a standard base adds no duplicate line.
  for (const [custom, omitted] of [[16, 'base 16: FF'], [8, 'base 8: 377'], [10, 'base 10: 255'], [2, 'base 2: 11111111']]) {
    const repeat = convertInteger('255', 10, custom);
    const content = buildExports(repeat).plain.content;
    const lines = content.trimEnd().split('\n');
    assert.equal(lines.length, 5, `custom ${custom}`);
    assert.deepEqual(lines.slice(0, 4), ['radix', 'base 2: 11111111', 'base 8: 377', 'base 10: 255']);
    assert.ok(lines[4].startsWith('base 16: '), `custom ${custom}`);
    assert.equal(content.split('\n').filter((line) => line.startsWith(`base ${custom}: `)).length, 1, `custom ${custom}`);
    assert.ok(content.includes(omitted));
  }

  // A custom base outside the standard four is appended last in standard-first order.
  const custom3 = buildExports(convertInteger('255', 10, 3)).plain.content;
  assert.equal(custom3, 'radix\nbase 2: 11111111\nbase 8: 377\nbase 10: 255\nbase 16: FF\nbase 3: 100110\n');
  const custom36 = buildExports(convertInteger('255', 10, 36)).plain.content;
  assert.equal(custom36, 'radix\nbase 2: 11111111\nbase 8: 377\nbase 10: 255\nbase 16: FF\nbase 36: 73\n');
  const zero = buildExports(convertInteger('-0', 10, 36)).plain.content;
  assert.equal(zero, 'radix\nbase 2: 0\nbase 8: 0\nbase 10: 0\nbase 16: 0\nbase 36: 0\n');
  const negative = buildExports(convertInteger('-2A', 16, 36)).plain.content;
  assert.equal(negative, 'radix\nbase 2: -101010\nbase 8: -52\nbase 10: -42\nbase 16: -2A\nbase 36: -16\n');

  assert.equal(buildExports(null), null);
  assert.equal(buildExports(undefined), null);
  assert.equal(buildExports({ ok: false, errors: [] }), null);
});

test('JSON export is exact, parseable and reports sign, bounds and outputs', () => {
  const result = convertInteger('2A', 16, 36);
  const expected = [
    '{',
    '  "input": "2A",',
    '  "inputBase": 16,',
    '  "customBase": 36,',
    '  "sign": "positive",',
    '  "negative": false,',
    '  "bitLength": 6,',
    '  "digits": 2,',
    '  "value": "42",',
    '  "outputs": {',
    '    "binary": "101010",',
    '    "octal": "52",',
    '    "decimal": "42",',
    '    "hex": "2A",',
    '    "custom": {',
    '      "base": 36,',
    '      "value": "16"',
    '    }',
    '  }',
    '}',
    '',
  ].join('\n');
  const exported = buildExports(result);
  assert.equal(exported.json.content, expected);
  assert.deepEqual(JSON.parse(exported.json.content), {
    input: '2A',
    inputBase: 16,
    customBase: 36,
    sign: 'positive',
    negative: false,
    bitLength: 6,
    digits: 2,
    value: '42',
    outputs: { binary: '101010', octal: '52', decimal: '42', hex: '2A', custom: { base: 36, value: '16' } },
  });

  const zero = JSON.parse(buildExports(convertInteger('-0', 10, 36)).json.content);
  assert.deepEqual(zero, {
    input: '-0',
    inputBase: 10,
    customBase: 36,
    sign: 'zero',
    negative: false,
    bitLength: 0,
    digits: 1,
    value: '0',
    outputs: { binary: '0', octal: '0', decimal: '0', hex: '0', custom: { base: 36, value: '0' } },
  });

  const negative = JSON.parse(buildExports(convertInteger(EXAMPLE_INPUT, 16, 36)).json.content);
  assert.equal(negative.input, '-7FFF_FFFF_FFFF_FFFF');
  assert.equal(negative.sign, 'negative');
  assert.equal(negative.negative, true);
  assert.equal(negative.bitLength, 63);
  assert.equal(negative.digits, 16);
  assert.equal(negative.value, '-9223372036854775807');
  assert.equal(negative.outputs.binary, `-${'1'.repeat(63)}`);
  assert.equal(negative.outputs.octal, '-777777777777777777777');
  assert.equal(negative.outputs.decimal, '-9223372036854775807');
  assert.equal(negative.outputs.hex, '-7FFFFFFFFFFFFFFF');
  assert.deepEqual(negative.outputs.custom, { base: 36, value: '-1Y2P0IJ32E8E7' });

  const huge = JSON.parse(buildExports(convertInteger('F'.repeat(1024), 16, 36)).json.content);
  assert.equal(huge.bitLength, 4096);
  assert.equal(huge.digits, 1024);
  assert.equal(huge.outputs.hex.length, 1024);
  assert.equal(huge.outputs.binary.length, 4096);
  assert.equal(huge.value, ((1n << 4096n) - 1n).toString());
  assert.equal(huge.outputs.custom.value, oracleDigits((1n << 4096n) - 1n, 36));
  for (const key of ['binary', 'octal', 'decimal', 'hex']) assert.equal(huge.outputs[key], oracleDigits((1n << 4096n) - 1n, { binary: 2, octal: 8, decimal: 10, hex: 16 }[key]));
});

test('roundtrips: every base 2–36 round-trips through decimal and through every other base', () => {
  const values = [
    0n, 1n, 2n, 7n, 8n, 10n, 15n, 16n, 35n, 36n, 37n, 255n, 256n, 4095n, 4096n, 65535n, 65536n,
    (1n << 63n) - 1n, 1n << 63n, (1n << 64n) - 1n, 1n << 64n, (1n << 64n) + 1n,
    (1n << 128n) + 12345678901234567890n, 10n ** 100n + 7n, 36n ** 150n - 1n, 7n ** 77n,
    -(1n << 63n), -((1n << 128n) + 1n), -(10n ** 100n + 7n), -(7n ** 77n),
  ];
  for (const value of values) {
    const magnitudeBase10 = oracleDigits(value < 0n ? -value : value, 10);
    const decimalInput = value < 0n ? `-${magnitudeBase10}` : magnitudeBase10;
    const fromDecimal = convertInteger(decimalInput, 10, 36);
    assert.equal(fromDecimal.ok, true, `decimal ${decimalInput}`);
    assert.equal(fromDecimal.value, value, `decimal ${decimalInput}`);
    for (const base of BASES) {
      const encoded = oracleDigits(value, base);
      const result = convertInteger(encoded.toLowerCase(), base, 10);
      assert.equal(result.ok, true, `${encoded} base ${base}`);
      assert.equal(result.value, value, `${encoded} base ${base}`);
      assert.equal(result.outputs.decimal, decimalInput, `${encoded} base ${base}`);
      assert.equal(result.outputs.binary, oracleDigits(value, 2), `${encoded} base ${base}`);
      assert.equal(result.outputs.octal, oracleDigits(value, 8), `${encoded} base ${base}`);
      assert.equal(result.outputs.hex, oracleDigits(value, 16), `${encoded} base ${base}`);
      assert.equal(result.bitLength, oracleBits(value), `${encoded} base ${base}`);
      assert.equal(result.sign, value === 0n ? 'zero' : value < 0n ? 'negative' : 'positive', `${encoded} base ${base}`);
      if (base <= 10) assert.equal(result.outputs.hex, oracleDigits(value, 16), `${encoded} base ${base}`);
    }
  }
  // Full cross-base matrix for values that fit comfortably in a few dozen digits.
  const matrixValues = [0n, 1n, 35n, 36n, 255n, 256n, 65535n, (1n << 64n) - 1n, 10n ** 30n + 12345n, -(10n ** 30n + 12345n)];
  for (const value of matrixValues) {
    for (const inputBase of BASES) {
      const encoded = oracleDigits(value, inputBase);
      for (const customBase of BASES) {
        const result = convertInteger(encoded, inputBase, customBase);
        assert.equal(result.ok, true, `${value} ${inputBase}->${customBase}`);
        assert.equal(result.outputs.custom, oracleDigits(value, customBase), `${value} ${inputBase}->${customBase}`);
        assert.equal(result.value, value, `${value} ${inputBase}->${customBase}`);
        assert.equal(parseInteger(result.outputs.custom, customBase).value, value, `${value} ${inputBase}->${customBase}`);
      }
    }
  }
});
