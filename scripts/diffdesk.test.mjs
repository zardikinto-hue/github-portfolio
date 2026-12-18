import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Diffdesk = require('../diffdesk.js');

const compare = (before, after, field = 'id', options) => Diffdesk.compareSnapshots(JSON.stringify(before), JSON.stringify(after), field, options);

test('ignores object property order but keeps array order meaningful', () => {
  const same = compare(
    [{ id: 'a', payload: { z: 1, a: 2 }, order: [1, 2] }],
    [{ order: [1, 2], payload: { a: 2, z: 1 }, id: 'a' }],
  );
  assert.equal(same.ok, true);
  assert.equal(same.rows[0].status, 'unchanged');

  const moved = compare(
    [{ id: 'a', order: [1, 2] }],
    [{ id: 'a', order: [2, 1] }],
  );
  assert.equal(moved.ok, true);
  assert.equal(moved.rows[0].status, 'changed');
});

test('compares JSON objects with a __proto__ field as ordinary data', () => {
  const result = Diffdesk.compareSnapshots(
    '[{"id":"a","payload":{"__proto__":1,"safe":2}}]',
    '[{"payload":{"safe":2,"__proto__":1},"id":"a"}]',
  );
  assert.equal(result.ok, true);
  assert.equal(result.rows[0].status, 'unchanged');
});

test('returns all statuses in deterministic difference-first order', () => {
  const result = compare(
    [{ id: 'same', value: 1 }, { id: 'changed', value: 1 }, { id: 'removed', value: 1 }],
    [{ id: 'same', value: 1 }, { id: 'changed', value: 2 }, { id: 'added', value: 1 }],
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.summary, { total: 4, changed: 1, added: 1, removed: 1, unchanged: 1 });
  assert.deepEqual(result.rows.map((row) => [row.status, row.key]), [
    ['changed', 'changed'], ['added', 'added'], ['removed', 'removed'], ['unchanged', 'same'],
  ]);
});

test('sorts numeric keys numerically and string keys by code point', () => {
  const numeric = compare([{ id: 10 }, { id: 2 }, { id: 1 }], [], 'id');
  assert.deepEqual(numeric.rows.map((row) => row.key), [1, 2, 10]);
  const strings = compare([{ id: 'z' }, { id: 'A' }, { id: 'a' }], [], 'id');
  assert.deepEqual(strings.rows.map((row) => row.key), ['A', 'a', 'z']);
});

test('rejects malformed, non-array and non-record snapshots', () => {
  assert.equal(Diffdesk.parseSnapshot('{', 'Before').code, 'malformed-json');
  assert.equal(Diffdesk.parseSnapshot('{}', 'Before').code, 'not-an-array');
  assert.equal(Diffdesk.parseSnapshot('[1]', 'Before').code, 'non-record');
  assert.equal(Diffdesk.compareSnapshots('[]', '[]', '').code, 'invalid-key-field');
});

test('rejects missing and duplicate keys', () => {
  assert.equal(compare([{ id: 'a' }, { name: 'b' }], []).code, 'missing-key');
  assert.equal(compare([{ id: 'a' }, { id: 'a' }], []).code, 'duplicate-key');
  assert.equal(compare([{ id: 'a' }], [{ id: 'a' }, { id: 'a' }]).code, 'duplicate-key');
});

test('rejects mixed key types within and between snapshots', () => {
  assert.equal(compare([{ id: 'a' }, { id: 2 }], []).code, 'mixed-key-types');
  assert.equal(compare([{ id: 'a' }], [{ id: 2 }]).code, 'mixed-key-types');
  assert.equal(compare([{ id: null }], []).code, 'invalid-key');
});

test('rejects unsafe integer IDs with string conversion guidance', () => {
  for (const id of ['9007199254740992', '9007199254740993']) {
    const result = Diffdesk.compareSnapshots(`[{"id":${id}}]`, '[]');
    assert.equal(result.code, 'unsafe-numeric-key');
    assert.match(result.error, /Use a string ID/);
  }
});

test('enforces input and row caps', () => {
  assert.equal(Diffdesk.parseSnapshot('[]x', 'Before').code, 'malformed-json');
  assert.equal(Diffdesk.parseSnapshot('[]', 'Before', { maxInputCharacters: 1 }).code, 'input-too-large');
  assert.equal(Diffdesk.parseSnapshot(JSON.stringify([{ id: 1 }, { id: 2 }]), 'Before', { maxRows: 1 }).code, 'too-many-rows');
  assert.equal(Diffdesk.parseSnapshot('[{"id":"x","value":1e400}]', 'Before').code, 'invalid-number');
  assert.equal(Diffdesk.LIMITS.maxDepth, 64);
  const deep = `[{"id":"x","value":${'['.repeat(65)}0${']'.repeat(65)}}]`;
  assert.equal(Diffdesk.parseSnapshot(deep, 'Before').code, 'too-deep');
});

test('returns a validation result for cyclic in-memory input', () => {
  const circular = [];
  circular.push(circular);
  assert.equal(Diffdesk.compareSnapshots(circular, [], 'id').code, 'invalid-input');
});

test('exports keyed results as JSON and Markdown', () => {
  const result = compare([{ id: 'x', value: '<safe>' }], [{ id: 'x', value: 'new' }]);
  assert.equal(result.ok, true);
  const json = Diffdesk.buildJsonExport(result);
  const markdown = Diffdesk.buildMarkdownExport(result);
  assert.match(json, /"keyField": "id"/);
  assert.match(json, /"status": "changed"/);
  assert.match(markdown, /# Diffdesk comparison/);
  assert.match(markdown, /```json/);
  assert.match(markdown, /<safe>/);
});

test('escapes Markdown metadata and uses safe code fences for values', () => {
  const result = Diffdesk.compareSnapshots(
    '[{"<img>&tag":"<svg>","value":"old"}]',
    '[{"<img>&tag":"<svg>","value":"``` onerror=alert(1)"}]',
    '<img>&tag',
  );
  assert.equal(result.ok, true);
  const markdown = Diffdesk.buildMarkdownExport(result);
  const metadata = markdown.replace(/`{3,}json\n[\s\S]*?\n`{3,}/g, '');
  assert.match(metadata, /&lt;img&gt;&amp;tag/);
  assert.match(metadata, /&lt;svg&gt;/);
  assert.doesNotMatch(metadata, /<img|<svg/);
  assert.match(markdown, /````json/);
  assert.match(markdown, /\{"<img>&tag":"<svg>","value":"old"\}/);
  assert.match(markdown, /\{"<img>&tag":"<svg>","value":"``` onerror=alert\(1\)"\}/);
});
