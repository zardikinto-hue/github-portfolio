import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { BYTEWISE_SIZE_UNITS, BYTEWISE_RATE_UNITS, calculateTransfer, formatBytes, formatDuration, buildEstimateExport } = require('../bytewise.js');

test('defines decimal and binary file size units exactly', () => {
  assert.equal(BYTEWISE_SIZE_UNITS.KB, 1000);
  assert.equal(BYTEWISE_SIZE_UNITS.MB, 1_000_000);
  assert.equal(BYTEWISE_SIZE_UNITS.GB, 1_000_000_000);
  assert.equal(BYTEWISE_SIZE_UNITS.KiB, 1024);
  assert.equal(BYTEWISE_SIZE_UNITS.MiB, 1_048_576);
  assert.equal(BYTEWISE_SIZE_UNITS.GiB, 1_073_741_824);
});

test('converts bit and byte rates and applies efficiency', () => {
  const bits = calculateTransfer('8', 'MB', '8', 'bits', 'Mbps', '100');
  assert.equal(bits.rawBytesPerSecond, 1_000_000);
  assert.equal(bits.seconds, 8);
  const bytes = calculateTransfer('1', 'MB', '1', 'bytes', 'MB/s', '50');
  assert.equal(bytes.rawBytesPerSecond, 1_000_000);
  assert.equal(bytes.effectiveBytesPerSecond, 500_000);
  assert.equal(bytes.seconds, 2);
});

test('accepts zero-byte files and formats binary or decimal counts', () => {
  assert.equal(calculateTransfer('0', 'GB', '10', 'bits', 'Mbps', '100').seconds, 0);
  assert.equal(formatDuration(0), '0 seconds');
  assert.equal(formatBytes(1_000_000, 'decimal'), '1 MB');
  assert.equal(formatBytes(1_048_576, 'binary'), '1 MiB');
  assert.match(formatDuration(3661), /1 hour, 1 minute/);
  assert.equal(formatDuration(65.9), '1 minute, 6 seconds');
  assert.equal(formatDuration(1), '1 second');
  assert.equal(formatDuration(59.99), '1 minute');
  assert.equal(formatBytes(999.9, 'decimal'), '1 KB');
  assert.equal(formatBytes(999_999, 'decimal'), '1 MB');
  assert.equal(formatBytes(1_023.6, 'binary'), '1 KiB');
});

test('rounds binary floating-point noise for whole-byte decimal sizes but rejects fractional bytes', () => {
  assert.equal(calculateTransfer('4.1', 'MB', '1', 'bytes', 'MB/s', '100').bytes, 4_100_000);
  assert.equal(calculateTransfer('1.005', 'GB', '1', 'bytes', 'MB/s', '100').bytes, 1_005_000_000);
  assert.throws(() => calculateTransfer('0.5', 'B', '1', 'bytes', 'MB/s', '100'), /whole byte/);
});

test('rejects blank, negative, nonfinite, unsafe and invalid efficiency/rate values', () => {
  for (const size of ['', '-1', 'Infinity', '1e308']) assert.throws(() => calculateTransfer(size, 'GB', '1', 'bytes', 'MB/s', '100'));
  for (const rate of ['', '0', '-1', 'NaN', '1e308']) assert.throws(() => calculateTransfer('1', 'MB', rate, 'bytes', 'MB/s', '100'));
  for (const efficiency of ['', '0', '-2', '100.01', 'Infinity']) assert.throws(() => calculateTransfer('1', 'MB', '1', 'bytes', 'MB/s', efficiency));
  assert.throws(() => calculateTransfer('0.1', 'KiB', '1', 'bytes', 'MB/s', '100'), /whole byte/);
  assert.throws(() => calculateTransfer('1', 'unknown', '1', 'bytes', 'MB/s', '100'));
  assert.throws(() => calculateTransfer('1', 'MB', '1', 'bits', 'MB/s', '100'));
});

test('exports the inputs and assumptions alongside the computed result', () => {
  const estimate = calculateTransfer('2', 'GB', '1', 'bytes', 'GB/s', '100');
  const exported = buildEstimateExport(estimate, { size: '2', sizeUnit: 'GB', rate: '1', rateUnit: 'GB/s', rateMode: 'bytes' });
  assert.equal(exported.fileSize.bytes, 2_000_000_000);
  assert.equal(exported.durationSeconds, 2);
  assert.match(exported.assumptions, /latency/);
});
