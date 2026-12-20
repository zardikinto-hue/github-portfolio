import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { LIMITS, EXAMPLE, parseVersion, compareVersions, sortVersions } = require('../semview.js');
import { readFile } from 'node:fs/promises';

test('HTML fields cannot submit release data through the native GET fallback', async () => {
  const html = await readFile(new URL('../semview.html', import.meta.url), 'utf8');
  for (const id of ['version-a', 'version-b', 'version-list']) {
    const tag = html.match(new RegExp(`<[^>]+\\bid="${id}"[^>]*>`))?.[0];
    assert.ok(tag, `${id} exists`);
    assert.doesNotMatch(tag, /\bname\s*=/i, `${id} has no native submission name`);
  }
});

test('exports a frozen API and a frozen example', () => {
  const api = require('../semview.js');
  assert.equal(Object.isFrozen(api), true);
  assert.equal(Object.isFrozen(LIMITS), true);
  assert.equal(Object.isFrozen(EXAMPLE), true);
  assert.equal(EXAMPLE.left, '2.0.0-rc.1+build.7');
});

test('parses strict SemVer fields without numeric coercion', () => {
  const result = parseVersion('001.2.3');
  assert.equal(result.ok, false);
  const valid = parseVersion('123456789012345678901234567890.0.0-rc.01+build.0007');
  assert.equal(valid.ok, false);
  const build = parseVersion('123456789012345678901234567890.0.0-rc.1+build.0007');
  assert.equal(build.ok, true);
  assert.equal(build.major, '123456789012345678901234567890');
  assert.deepEqual(build.prerelease, ['rc', '1']);
  assert.deepEqual(build.build, ['build', '0007']);
  assert.equal(build.original, '123456789012345678901234567890.0.0-rc.1+build.0007');
  for (const value of ['', 'v1.2.3', '1.2', '1.2.3.4', '1.2.3-', '1.2.3+', '1.2.3-01', '1.2.3+bad_underscore', '1.2.3 +meta']) {
    assert.equal(parseVersion(value).ok, false, value);
  }
});

test('enforces the version length in UTF-16 units', () => {
  const core = `${'1'.repeat(252)}.0.0`;
  assert.equal(core.length, LIMITS.maxVersionLength);
  assert.equal(parseVersion(core).ok, true);
  assert.equal(parseVersion(`${core}0`).ok, false);
  assert.equal(parseVersion(`1.2.3${'🙂'.repeat(200)}`).ok, false);
});

test('compares core and prerelease precedence exactly', () => {
  assert.ok(compareVersions('1.0.0', '2.0.0') < 0);
  assert.ok(compareVersions('1.2.0', '1.10.0') < 0);
  assert.ok(compareVersions('1.0.0-1', '1.0.0-alpha') < 0);
  assert.ok(compareVersions('1.0.0-alpha.2', '1.0.0-alpha.10') < 0);
  assert.ok(compareVersions('1.0.0-alpha', '1.0.0-alpha.1') < 0);
  assert.ok(compareVersions('1.0.0-alpha.1', '1.0.0-alpha.beta') < 0);
  assert.ok(compareVersions('1.0.0-alpha.beta', '1.0.0-beta') < 0);
  assert.ok(compareVersions('1.0.0-beta', '1.0.0-beta.2') < 0);
  assert.ok(compareVersions('1.0.0-beta.2', '1.0.0-beta.11') < 0);
  assert.ok(compareVersions('1.0.0-rc.1', '1.0.0') < 0);
});

test('uses arbitrary length numeric fields and ignores build metadata', () => {
  const huge = `${'9'.repeat(180)}.0.0`;
  const higher = `${'1'.repeat(181)}.0.0`;
  assert.ok(compareVersions(huge, higher) < 0);
  assert.equal(compareVersions('4.5.6+build.1', '4.5.6+build.999'), 0);
  assert.equal(compareVersions('4.5.6-rc.1+left', '4.5.6-rc.1+right'), 0);
  assert.equal(compareVersions('4.5.6+build.1', '4.5.6'), 0);
});

test('sorts array input stably and preserves exact spellings', () => {
  const values = ['2.0.0+new', '1.0.0', '2.0.0+old', '2.0.0-rc.1', '1.0.0'];
  const sorted = sortVersions(values);
  assert.deepEqual(sorted, ['1.0.0', '1.0.0', '2.0.0-rc.1', '2.0.0+new', '2.0.0+old']);
  assert.equal(Object.isFrozen(sorted), true);
  assert.throws(() => sortVersions(['1.2.3', 'bad']), /SemVer/);
});

test('sorts bounded text batches, skips all supported blank lines, and reports counts', () => {
  const result = sortVersions('2.0.0+late\r\n\r1.0.0\n2.0.0-rc.1\r2.0.0+early\n');
  assert.equal(result.ok, true);
  assert.equal(result.blankLines, 2);
  assert.equal(result.count, 4);
  assert.equal(result.output, '1.0.0\n2.0.0-rc.1\n2.0.0+late\n2.0.0+early');
  assert.deepEqual(result.sorted, ['1.0.0', '2.0.0-rc.1', '2.0.0+late', '2.0.0+early']);
  assert.equal(sortVersions('1.2.3\n\n').blankLines, 2);
});

test('rejects the entire batch with the one based malformed line number', () => {
  const result = sortVersions('1.0.0\r\n\r\n1.2\n2.0.0');
  assert.equal(result.ok, false);
  assert.equal(result.code, 'line');
  assert.equal(result.lineNumber, 3);
  assert.match(result.error, /^Line 3:/);
  assert.equal(result.output, '');
  assert.deepEqual(result.sorted, []);
});

test('rejects bulk unit and non-empty version bounds', () => {
  assert.equal(sortVersions('x'.repeat(LIMITS.maxBulkUnits + 1)).code, 'length');
  const many = Array.from({ length: LIMITS.maxVersions + 1 }, () => '1.0.0').join('\n');
  assert.equal(sortVersions(many).code, 'count');
  assert.equal(sortVersions('\r\n  \n\r').code, 'empty');
});

test('does not claim range or ecosystem grammar support', () => {
  for (const value of ['^1.2.3', '~1.2.3', '>=1.0.0', '1.2.x', '1.2.3 || 2.0.0', 'v1.2.3']) {
    assert.equal(parseVersion(value).ok, false, value);
  }
});
