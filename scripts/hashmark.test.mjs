import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { LIMITS, ALGORITHMS, validateDigest, bytesToHex, computeDigests } = require('../hashmark.js');
const encoder = new TextEncoder();

const vectors = [
  {
    input: '',
    expected: {
      'SHA-256': 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      'SHA-384': '38b060a751ac96384cd9327eb1b1e36a21fdb71114be07434c0cc7bf63f6e1da274edebfe76f65fbd51ad2f14898b95b',
      'SHA-512': 'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e',
    },
  },
  {
    input: 'abc',
    expected: {
      'SHA-256': 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      'SHA-384': 'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7',
      'SHA-512': 'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    },
  },
];

test('exports frozen supported algorithms and limits', () => {
  assert.equal(Object.isFrozen(LIMITS), true);
  assert.equal(Object.isFrozen(ALGORITHMS), true);
  assert.deepEqual(ALGORITHMS.map(({ name, hexLength }) => [name, hexLength]), [['SHA-256', 64], ['SHA-384', 96], ['SHA-512', 128]]);
  assert.equal(LIMITS.maxTextCodeUnits, 500_000);
  assert.equal(LIMITS.maxFileBytes, 32 * 1024 * 1024);
});

for (const vector of vectors) {
  test(`computes the standard SHA-2 vectors for ${vector.input === '' ? 'empty input' : 'abc'}`, async () => {
    assert.deepEqual(await computeDigests(encoder.encode(vector.input), webcrypto.subtle), vector.expected);
  });
}

test('encodes non-ASCII text as exact UTF-8 bytes without normalization', async () => {
  const bytes = encoder.encode('naïve ☃');
  assert.deepEqual([...bytes], [0x6e, 0x61, 0xc3, 0xaf, 0x76, 0x65, 0x20, 0xe2, 0x98, 0x83]);
  const digests = await computeDigests(bytes, webcrypto.subtle);
  const expected = createHash('sha256').update(Buffer.from(bytes)).digest('hex');
  assert.equal(digests['SHA-256'], expected);
  assert.equal(bytesToHex(new Uint8Array([0, 15, 255])), '000fff');
});

test('validates expected digests by algorithm, length and ASCII hex', () => {
  const lower = 'ab'.repeat(32);
  assert.deepEqual(validateDigest('', 'SHA-256'), { state: 'incomplete', expectedLength: 64 });
  assert.deepEqual(validateDigest(`  ${lower.toUpperCase()}  `, 'SHA-256'), { state: 'valid', expectedLength: 64, value: lower });
  assert.equal(validateDigest('g'.repeat(64), 'SHA-256').state, 'invalid');
  assert.equal(validateDigest('a'.repeat(63), 'SHA-256').state, 'invalid');
  assert.equal(validateDigest('a'.repeat(65), 'SHA-256').state, 'invalid');
  assert.equal(validateDigest(`a${' '.repeat(62)}a`, 'SHA-256').state, 'invalid');
  assert.equal(validateDigest('a'.repeat(96), 'SHA-384').state, 'valid');
  assert.equal(validateDigest('a'.repeat(128), 'SHA-512').state, 'valid');
  assert.throws(() => validateDigest('00', 'SHA-1'), /Unsupported digest algorithm/);
});

test('rejects oversized input before calling Web Crypto', async () => {
  let calls = 0;
  const subtle = { digest() { calls += 1; return Promise.resolve(new ArrayBuffer(0)); } };
  const tooLarge = new Uint8Array(LIMITS.maxFileBytes + 1);
  await assert.rejects(computeDigests(tooLarge, subtle), /32 MiB limit/);
  assert.equal(calls, 0);
});

test('rejects unavailable Web Crypto and unsupported input types clearly', async () => {
  await assert.rejects(computeDigests(new Uint8Array(0), null), /Web Crypto SHA-2 support is unavailable/);
  await assert.rejects(computeDigests('abc', webcrypto.subtle), /ArrayBuffer or typed array/);
});
