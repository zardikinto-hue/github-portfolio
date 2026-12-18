import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const Tablecraft = require('../tablecraft.js');

test('parses BOM, CRLF, escaped quotes and newlines in quoted cells', () => {
  const rows = Tablecraft.parseDelimited('\ufeffname,notes\r\nAda,"said ""hello""\r\nthen left"\r\nBram,"third\nline"\r\nCleo,plain\r\n', { delimiter: ',' });
  assert.deepEqual(rows, [['name', 'notes'], ['Ada', 'said "hello"\nthen left'], ['Bram', 'third\nline'], ['Cleo', 'plain']]);
});

test('parses an explicitly selected tab delimiter without guessing', () => {
  assert.deepEqual(Tablecraft.parseDelimited('left\tright\r\na\tb', { delimiter: '\t' }), [['left', 'right'], ['a', 'b']]);
});

test('rejects inconsistent widths with a useful location', () => {
  assert.throws(() => Tablecraft.parseDelimited('a,b\n1', { delimiter: ',' }), (error) => {
    assert.equal(error.code, 'INCONSISTENT_WIDTH');
    assert.match(error.message, /Row 2 has 1 cells; expected 2/);
    return true;
  });
});

test('rejects an unclosed quoted cell', () => {
  assert.throws(() => Tablecraft.parseDelimited('a,b\n"unfinished,2', { delimiter: ',' }), (error) => {
    assert.equal(error.code, 'UNCLOSED_QUOTE');
    assert.match(error.message, /Unclosed quote at row 2, column 1/);
    return true;
  });
});

test('trims cells and deduplicates complete rows while preserving order', () => {
  const rows = Tablecraft.parseDelimited(' name , note \n Ada , first \n Ada,first\nBram,second', { delimiter: ',' });
  const result = Tablecraft.transformRows(rows, { trimCells: true, dedupeRows: true });
  assert.deepEqual(result.rows, [['name', 'note'], ['Ada', 'first'], ['Bram', 'second']]);
  assert.equal(result.duplicateCount, 1);
});

test('serializes CSV with formula protection and keeps JSON data unchanged', () => {
  const rows = [['value', 'note'], ['=SUM(A1:A2)', 'a,b']];
  assert.equal(Tablecraft.toCsv(rows, { delimiter: ',', protectFormulas: true }), 'value,note\r\n\'=SUM(A1:A2),"a,b"\r\n');
  assert.equal(Tablecraft.toCsv(rows, { delimiter: ',', protectFormulas: false }), 'value,note\r\n=SUM(A1:A2),"a,b"\r\n');
  assert.match(Tablecraft.toJson(rows), /"=SUM\(A1:A2\)"/);
});

test('enforces input and row limits', () => {
  assert.throws(() => Tablecraft.parseDelimited('abcdef', { maxInputBytes: 5 }), (error) => error.code === 'INPUT_TOO_LARGE');
  assert.throws(() => Tablecraft.parseDelimited('a\n1\n2', { maxRows: 2 }), (error) => error.code === 'TOO_MANY_ROWS');
});
