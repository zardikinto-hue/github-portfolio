import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const api = require('../column-atlas.js');
const { LIMITS, profileTable } = api;

test('exports a frozen dependency-free API and exact limits', () => {
  assert.ok(Object.isFrozen(api));
  assert.ok(Object.isFrozen(LIMITS));
  assert.deepEqual(LIMITS, { inputUnits: 250000, records: 5000, columns: 100, cells: 100000 });
  assert.equal(typeof profileTable, 'function');
});

test('browser UMD global loads without network, storage, or DOM access', () => {
  const window = Object.create(null);
  for (const name of ['fetch', 'XMLHttpRequest', 'localStorage', 'sessionStorage', 'document']) {
    Object.defineProperty(window, name, { get() { assert.fail(`Unexpected access to ${name}`); } });
  }
  runInNewContext(readFileSync(new URL('../column-atlas.js', import.meta.url), 'utf8'), { window });
  assert.ok(Object.isFrozen(window.ColumnAtlas));
  assert.ok(Object.isFrozen(window.ColumnAtlas.LIMITS));
  assert.equal(window.ColumnAtlas.profileTable('a,b\n1,2', ',', true).recordCount, 1);
});

test('profiles quoted delimiters, doubled quotes, and multiline quoted cells', () => {
  const result = profileTable('name,note\nAda,"said ""hello, friend""\nthen left"\nBram,plain', ',', true);
  assert.equal(result.ok, true);
  assert.equal(result.recordCount, 2);
  assert.deepEqual(result.columns.map(({ label }) => label), ['name', 'note']);
  assert.deepEqual(result.columns.map(({ nonEmpty, unique, longestLength }) => ({ nonEmpty, unique, longestLength })), [
    { nonEmpty: 2, unique: 2, longestLength: 4 },
    { nonEmpty: 2, unique: 2, longestLength: 30 },
  ]);
  assert.equal(result.columns[1].typeCounts.text, 2);
});

test('strips one BOM, normalizes CRLF, counts blank records, and ignores a trailing record delimiter', () => {
  const result = profileTable('\ufeffname,value\r\n\r\nAda,1\r\n\r\nBram,2\r\n', ',', true);
  assert.equal(result.ok, true);
  assert.equal(result.recordCount, 2);
  assert.equal(result.blankRecords, 2);
  assert.equal(result.raggedRecords, 0);
  assert.equal(profileTable('x\n', ',', false).recordCount, 1);
  assert.equal(profileTable('x\n\n', ',', false).blankRecords, 1);
  assert.deepEqual(profileTable('a,b,\nx,y,\n', ',', false).columns.map(({ empty }) => empty), [0, 0, 2]);
  assert.equal(profileTable('a,b,\nx,y,\n', ',', false).duplicateRows, 0);
});

test('supports tab explicitly and generates labels when no header is selected', () => {
  const result = profileTable('left\tright\na\tb', '\t', false);
  assert.equal(result.ok, true);
  assert.equal(result.hasHeader, false);
  assert.deepEqual(result.columns.map(({ label }) => label), ['Column 1', 'Column 2']);
  assert.deepEqual(result.columns.map(({ inferredType }) => inferredType), ['text', 'text']);
});

test('reports trimmed case-insensitive duplicate headers and exact duplicate rows', () => {
  const result = profileTable(' Name ,name, Count\nAda,Ada,1\nAda,Ada,1\n', ',', true);
  assert.deepEqual(result.duplicateHeaders, [{ label: 'Name', indices: [1] }]);
  assert.equal(result.duplicateRows, 1);
  assert.deepEqual(result.columns.map(({ label }) => label), ['Name', 'name', 'Count']);
});

test('uses final maximum width, pads missing cells, and excludes the header from ragged counts', () => {
  const result = profileTable('a,b\nx\nu,v,w\n', ',', true);
  assert.equal(result.columnCount, 3);
  assert.equal(result.recordCount, 2);
  assert.equal(result.raggedRecords, 1);
  assert.deepEqual(result.columns.map(({ label }) => label), ['a', 'b', 'Column 3']);
  assert.equal(result.columns[1].empty, 1);
  assert.equal(result.columns[2].nonEmpty, 1);
  assert.equal(result.columns[2].inferredType, 'text');
});

test('keeps exact distinctness while trimming only for classification', () => {
  const result = profileTable('value\n1\n 1 \n1\n \n', ',', true);
  const column = result.columns[0];
  assert.equal(column.nonEmpty, 3);
  assert.equal(column.empty, 1);
  assert.equal(column.unique, 2);
  assert.equal(column.duplicates, 1);
  assert.equal(column.longestLength, 3);
  assert.deepEqual(column.typeCounts, { number: 3, boolean: 0, date: 0, text: 0 });
  assert.equal(column.inferredType, 'number');
  assert.equal(column.numericMin, 1);
  assert.equal(column.numericMax, 1);
});

test('infers strict number, boolean, valid Gregorian date, mixed, and empty columns', () => {
  const result = profileTable([
    'num,bool,date,mix,empty',
    '-2,true,2024-02-29,1,',
    '+1.5e1,FALSE,2000-02-29,text,',
    '1e2,true,2023-02-29, ,',
  ].join('\n'), ',', true);
  assert.deepEqual(result.columns.map(({ inferredType }) => inferredType), ['number', 'boolean', 'mixed', 'mixed', 'empty']);
  assert.deepEqual(result.columns[0].typeCounts, { number: 3, boolean: 0, date: 0, text: 0 });
  assert.equal(result.columns[0].numericMin, -2);
  assert.equal(result.columns[0].numericMax, 100);
  assert.deepEqual(result.columns[1].typeCounts, { number: 0, boolean: 3, date: 0, text: 0 });
  assert.deepEqual(result.columns[2].typeCounts, { number: 0, boolean: 0, date: 2, text: 1 });
  assert.equal(result.columns[2].numericMin, null);
  assert.deepEqual(result.columns[3].typeCounts, { number: 1, boolean: 0, date: 0, text: 1 });
  assert.deepEqual(result.columns[4].typeCounts, { number: 0, boolean: 0, date: 0, text: 0 });
  assert.equal(result.columns[4].numericMax, null);
});

test('rejects malformed quote sequences and lone carriage returns without echoing source data', () => {
  for (const source of ['a"b,c', '"open"tail', 'a,"unfinished', 'a,"quoted" "tail"']) {
    const result = profileTable(source, ',', false);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'quote');
  }
  const sentinel = 'PRIVATE_SYNTHETIC_CELL_SENTINEL';
  const malformed = profileTable(`"${sentinel}"suffix`, ',', false);
  assert.equal(malformed.ok, false);
  assert.equal(JSON.stringify(malformed).includes(sentinel), false);
  assert.deepEqual(profileTable('a,b\rX,y', ',', false), {
    ok: false,
    error: { code: 'line-ending', message: 'Input contains a lone carriage return.' },
  });
});

test('rejects invalid option types, unsupported delimiters, empty input, and blank-only input', () => {
  assert.equal(profileTable(null, ',', false).error.code, 'type');
  assert.equal(profileTable('a', ';', false).error.code, 'delimiter');
  assert.equal(profileTable('a', 'tab', false).error.code, 'delimiter');
  assert.equal(profileTable('a', ',', 1).error.code, 'header');
  assert.equal(profileTable('', ',', false).error.code, 'empty');
  assert.equal(profileTable('\n\n', ',', false).error.code, 'empty');
  for (const result of [profileTable(null, ',', false), profileTable('secret', ',', 'yes')]) {
    assert.equal('source' in result, false);
    assert.equal(JSON.stringify(result).includes('secret'), false);
  }
});

test('enforces UTF-16 input, data record, column, and expanded-cell limits', () => {
  assert.equal(profileTable('x'.repeat(LIMITS.inputUnits), ',', false).ok, true);
  assert.equal(profileTable('x'.repeat(LIMITS.inputUnits + 1), ',', false).error.code, 'size');
  assert.equal(profileTable(Array.from({ length: LIMITS.records }, () => 'x').join('\n'), ',', false).recordCount, LIMITS.records);
  assert.equal(profileTable(Array.from({ length: LIMITS.records + 1 }, () => 'x').join('\n'), ',', false).error.code, 'records');
  assert.equal(profileTable(`${','.repeat(LIMITS.columns)}\n`, ',', false).error.code, 'columns');
  const exactlyAtCellLimit = Array.from({ length: 1000 }, () => ','.repeat(99)).join('\n');
  assert.equal(profileTable(exactlyAtCellLimit, ',', false).ok, true);
  const overCellLimit = Array.from({ length: 1001 }, () => ','.repeat(99)).join('\n');
  assert.equal(profileTable(overCellLimit, ',', false).error.code, 'cells');
});
