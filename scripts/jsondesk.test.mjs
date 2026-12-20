import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { MAX_INPUT_LENGTH, MAX_DEPTH, MAX_LEXEMES, MAX_OUTPUT_LENGTH, EXAMPLE, parseJSON, formatJSON, minifyJSON, initialize } = require('../jsondesk.js');
const reject = (source, code = 'syntax') => {
  for (const action of [parseJSON, formatJSON, minifyJSON]) {
    const result = action(source);
    assert.equal(result.ok, false, String(source).slice(0, 90));
    assert.equal(result.code, code);
    assert.equal('output' in result, false);
    assert.equal('tokens' in result, false);
    assert.ok(result.error.length < 250);
  }
};

test('CommonJS API is usable without a browser document', () => {
  assert.equal(typeof initialize, 'function');
  assert.equal(Object.isFrozen(require('../jsondesk.js')), true);
});

test('root primitives and strict numeric grammar are accepted without conversion', () => {
  for (const [source, type] of [['null', 'null'], ['true', 'boolean'], ['false', 'boolean'], ['"hello"', 'string'], ['""', 'string'], ['0', 'number'], ['-0', 'number'], ['-12.25', 'number'], ['1e+3', 'number'], ['1E-3', 'number'], ['0.00e000', 'number']]) {
    const result = formatJSON(` \t\r\n${source}\n `);
    assert.equal(result.ok, true);
    assert.equal(result.output, source);
    assert.equal(result.stats.topLevelType, type);
    assert.equal(result.stats.values, 1);
  }
});

test('formatting preserves precision, signed zero, exponent spelling and all numeric digits', () => {
  const big = '90071992' + '54740993';
  const digits = '9876543210'.repeat(100);
  const tiny = `0.${'0'.repeat(400)}1`;
  const source = `[${big},-${big},-0,-0.000,1.2300E+004,1e9999,${tiny},${digits}]`;
  const formatted = formatJSON(source);
  assert.equal(formatted.ok, true);
  assert.equal(minifyJSON(formatted.output).output, source);
  assert.deepEqual(parseJSON(source).tokens.filter((token) => token.type === 'number').map((token) => token.raw), [big, `-${big}`, '-0', '-0.000', '1.2300E+004', '1e9999', tiny, digits]);
});

test('raw string lexemes, escapes, unicode and member order remain unchanged', () => {
  const source = String.raw`{"z":"\u0061\/\"\\\b\f\n\r\t","a":"😀","b":"\uD800","c":"\uDC00","a":"<script>not code</script>"}`;
  const formatted = formatJSON(source, '4');
  assert.equal(formatted.ok, true);
  assert.equal(minifyJSON(formatted.output).output, source);
  assert.equal(formatted.stats.duplicateKeys, 1);
  assert.ok(formatted.output.indexOf('"z"') < formatted.output.indexOf('"a"'));
  for (const raw of [String.raw`"\uD800"`, String.raw`"\uDC00"`, '"\uD800"', '"\uDC00"', '"\u2028\u2029"']) assert.equal(minifyJSON(raw).output, raw);
});

test('duplicate keys are counted by decoded UTF-16 strings within each object only', () => {
  const source = String.raw`{"a":1,"\u0061":2,"a":3,"/":0,"\/":1,"😀":0,"\ud83d\ude00":1,"nested":{"a":1},"other":{"a":2},"é":0,"e\u0301":1}`;
  const parsed = parseJSON(source);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.stats.duplicateKeys, 4);
  assert.equal(parsed.stats.objects, 3);
  assert.equal(minifyJSON(formatJSON(source).output).output, source);
});

test('prototype-shaped keys are data and are never assigned to objects', () => {
  const source = String.raw`{"__proto__":{"polluted":true},"__proto__":null,"constructor":1,"constructor":2,"toString":0,"\u005f_proto__":3}`;
  const result = formatJSON(source);
  assert.equal(result.ok, true);
  assert.equal(result.stats.duplicateKeys, 3);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal({}.polluted, undefined);
  assert.equal(minifyJSON(result.output).output, source);
});

test('formatting uses exactly the requested indentation and handles empty containers', () => {
  const source = '{"list":[1,{},[]],"nested":{"ok":true}}';
  const expected = '{\n  "list": [\n    1,\n    {},\n    []\n  ],\n  "nested": {\n    "ok": true\n  }\n}';
  assert.equal(formatJSON(source).output, expected);
  assert.equal(formatJSON(source, '4').output, expected.replace(/^( +)/gm, (spaces) => spaces.repeat(2)));
  assert.equal(formatJSON(source, 'tab').output, expected.replace(/^( +)/gm, (spaces) => '\t'.repeat(spaces.length / 2)));
  for (const source of ['[]', '{}', '[{},[]]', '{"x":{},"y":[]}']) assert.equal(minifyJSON(formatJSON(source).output).output, source);
});

test('structure statistics count keys as strings and exclude keys from values', () => {
  const result = parseJSON('{"s":"value","arr":[1,true,false,null,{},[]]}');
  assert.equal(result.ok, true);
  assert.deepEqual(result.stats, { topLevelType: 'object', objects: 2, arrays: 2, strings: 3, keys: 2, numbers: 1, booleans: 2, nulls: 1, values: 9, duplicateKeys: 0, maxDepth: 3, tokens: 23, inputLength: 45, bom: false });
});

test('empty, non-text and invalid indent options fail without partial output', () => {
  for (const source of ['', ' ', '\t\r\n', '\uFEFF\n']) reject(source, 'empty');
  for (const source of [null, undefined, {}, [], 1, true]) reject(source, 'type');
  for (const indent of ['', '0', '3', '  ', '\t', 2, null, {}, '__proto__']) assert.equal(formatJSON('{}', indent).code, 'indent');
});

test('only one initial BOM is allowed and it is deliberately removed', () => {
  const result = formatJSON('\uFEFF \r\n {"a":1}');
  assert.equal(result.ok, true);
  assert.equal(result.stats.bom, true);
  assert.equal(result.output, '{\n  "a": 1\n}');
  for (const source of [' \uFEFF{}', '\uFEFF\uFEFF{}', '{}\uFEFF', '[\uFEFF]']) reject(source);
  assert.equal(minifyJSON('"\uFEFF"').output, '"\uFEFF"');
});

test('comments, trailing data, malformed objects and array holes are rejected', () => {
  for (const source of ['// comment\n{}', '/* comment */{}', '{}//comment', '{}{}', 'true false', '1 2', '[1,]', '{"a":1,}', '[,1]', '[1,,2]', '{a:1}', "{'a':1}", '{"a" 1}', '{"a":}', '{"a":1 "b":2}', '[1 2]', '{', '[', '{]', '[}', '{"a":1]', '[1}', ':', ',', ']', '}', 'undefined', 'NaN', 'Infinity', 'TRUE', 'Null']) reject(source);
});

test('invalid number productions never get partially accepted', () => {
  for (const source of ['+1', '.5', '-.5', '01', '-01', '00', '1.', '1e', '1e+', '1e-', '-', '--1', '1_000', '0x10', '0b11', '0o7', '1.2.3', '1e2e3', '1true', '１２', '−1']) reject(source);
});

test('string grammar validates escapes, quotes and every unescaped control character', () => {
  for (let code = 0; code < 32; code += 1) reject(`"a${String.fromCharCode(code)}b"`);
  for (const source of ['"unterminated', '"escape\\', String.raw`"\x20"`, String.raw`"\v"`, String.raw`"\0"`, String.raw`"\U1234"`, String.raw`"\u"`, String.raw`"\u123"`, String.raw`"\u12g4"`, '"line\\\nbreak"']) reject(source);
  assert.equal(formatJSON(String.raw`"\u0000\u001f\n\r\t\b\f"`).ok, true);
  assert.equal(formatJSON('"' + String.fromCharCode(127) + '"').ok, true);
});

test('only the four JSON whitespace characters are recognized outside strings', () => {
  for (const whitespace of ['\u00a0', '\v', '\f', '\u2028', '\u2029', '\u200b']) reject(`${whitespace}null`);
  assert.equal(minifyJSON(' \r\n\t[ 1 ,\t2\n]\r\n').output, '[1,2]');
});

test('syntax locations use one-based UTF-16 columns and CRLF as one line break', () => {
  const fixtures = [
    ['[1,]', 3, 1, 4], ['{\r\n  "a": 1,\r\n}', 14, 3, 1],
    ['["😀",]', 6, 1, 7], ['\uFEFF[1,]', 4, 1, 5],
    ['[\r 1,\r]', 6, 3, 1], ['[\n 1,\n]', 6, 3, 1],
    ['"abc', 4, 1, 5], ['1e+', 3, 1, 4], ['{"a" 1}', 5, 1, 6],
    ['"a\nb"', 2, 1, 3], [String.raw`"\u12g4"`, 5, 1, 6],
  ];
  for (const [source, index, line, column] of fixtures) {
    const result = parseJSON(source);
    assert.equal(result.ok, false);
    assert.deepEqual([result.index, result.line, result.column], [index, line, column], source);
    assert.ok(result.error.startsWith(`Line ${line}, column ${column}: `));
  }
});

test('depth limit counts containers, accepts 80 and rejects 81 safely', () => {
  const accepted = '['.repeat(MAX_DEPTH) + '0' + ']'.repeat(MAX_DEPTH);
  assert.equal(parseJSON(accepted).stats.maxDepth, MAX_DEPTH);
  assert.equal(minifyJSON(formatJSON(accepted).output).output, accepted);
  reject('['.repeat(MAX_DEPTH + 1) + '0' + ']'.repeat(MAX_DEPTH + 1), 'depth');
  const mixed = '{"x":['.repeat(MAX_DEPTH / 2) + '{}' + ']}'.repeat(MAX_DEPTH / 2);
  reject(mixed, 'depth');
});

test('input length cap is inclusive and counts UTF-16 units including a BOM', () => {
  assert.equal(parseJSON(' '.repeat(MAX_INPUT_LENGTH - 1) + '0').ok, true);
  assert.equal(minifyJSON('"' + 'a'.repeat(MAX_INPUT_LENGTH - 2) + '"').output.length, MAX_INPUT_LENGTH);
  assert.equal(parseJSON('\uFEFF' + ' '.repeat(MAX_INPUT_LENGTH - 2) + '0').ok, true);
  reject(' '.repeat(MAX_INPUT_LENGTH) + '0', 'length');
  reject('"' + '😀'.repeat(MAX_INPUT_LENGTH / 2) + '"', 'length');
  const result = parseJSON('x'.repeat(MAX_INPUT_LENGTH + 1));
  assert.equal(result.index, MAX_INPUT_LENGTH);
});

test('token cap is inclusive and checked independently of input size', () => {
  const accepted = '[' + Array((MAX_LEXEMES - 4) / 2).fill('0').join(',') + ',[]]';
  const result = parseJSON(accepted);
  assert.equal(result.ok, true);
  assert.equal(result.tokens.length, MAX_LEXEMES);
  reject(accepted.replace('[]', '[0]'), 'tokens');
});

test('formatted expansion is bounded while tabs or minification can still succeed', () => {
  const source = '['.repeat(MAX_DEPTH) + Array(7000).fill('0').join(',') + ']'.repeat(MAX_DEPTH);
  assert.equal(parseJSON(source).ok, true);
  const result = formatJSON(source, '4');
  assert.equal(result.ok, false);
  assert.equal(result.code, 'output');
  assert.equal('output' in result, false);
  assert.ok(formatJSON(source, 'tab').output.length < MAX_OUTPUT_LENGTH);
  assert.equal(minifyJSON(source).output, source);
});

test('example and varied fixtures are stable under repeated formatting and minifying', () => {
  const fixtures = [EXAMPLE, '{}', '[]', '"a b\\tc"', '{"a":[{},[1,2],null],"a":false}', '\uFEFF[1,2]'];
  for (let i = 0; i < 100; i += 1) fixtures.push(JSON.stringify({ index: i, label: `Row ${i}\n"`, values: [i / 8, i % 2 === 0, null, { nested: [] }] }));
  for (const source of fixtures) {
    for (const indent of ['2', '4', 'tab']) {
      const result = formatJSON(source, indent);
      assert.equal(result.ok, true);
      assert.equal(formatJSON(result.output, indent).output, result.output);
      assert.equal(minifyJSON(result.output).output, minifyJSON(source).output);
    }
    const output = minifyJSON(source).output;
    assert.equal(minifyJSON(output).output, output);
  }
});

test('deterministic small grammar probes agree with the platform syntax checker', () => {
  let seed = 519;
  const alphabet = '{}[],:"0-1.etfnruals \\n\\u';
  for (let sample = 0; sample < 1800; sample += 1) {
    let source = '';
    const length = sample % 21;
    for (let i = 0; i < length; i += 1) {
      seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
      source += alphabet[seed % alphabet.length];
    }
    let valid = true;
    try { JSON.parse(source); } catch { valid = false; }
    assert.equal(parseJSON(source).ok, valid, JSON.stringify(source));
  }
});
