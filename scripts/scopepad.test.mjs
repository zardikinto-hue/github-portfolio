import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const scopepad = require('../scopepad.js');

test('normalizes relative weights and keeps the weighted average on 0 to 5', () => {
  assert.deepEqual(scopepad.normalizeWeights([25, 75]), [0.25, 0.75]);
  assert.equal(scopepad.weightedAverage([4, 2], [25, 75]), 2.5);
});

test('ranks complete options and gives equal scores an honest tie', () => {
  const criteria = [{ id: 'fit', name: 'Fit', weight: 50 }, { id: 'cost', name: 'Cost', weight: 50 }];
  const options = [
    { id: 'a', name: 'A', scores: { fit: 4, cost: 4 } },
    { id: 'b', name: 'B', scores: { fit: 4, cost: 4 } },
    { id: 'c', name: 'C', scores: { fit: 3, cost: 3 } },
  ];
  const result = scopepad.calculateResults(criteria, options);
  assert.equal(result.valid, true);
  assert.deepEqual(result.ranked.map((item) => item.rank), [1, 1, 3]);
  assert.equal(result.ranked[0].average, 4);
});

test('missing scores stay incomplete and are never treated as zero', () => {
  const result = scopepad.calculateResults(
    [{ id: 'fit', name: 'Fit', weight: 100 }],
    [{ id: 'partial', name: 'Partial', scores: {} }],
  );
  assert.equal(result.valid, true);
  assert.equal(result.results[0].complete, false);
  assert.equal(result.results[0].average, null);
  assert.equal(result.ranked.length, 0);
});

test('rejects zero total weights and invalid finite ranges', () => {
  const zero = scopepad.calculateResults(
    [{ id: 'fit', name: 'Fit', weight: 0 }],
    [{ id: 'a', name: 'A', scores: { fit: 5 } }],
  );
  assert.equal(zero.valid, false);
  assert.match(zero.error, /weight above 0/);

  const invalid = scopepad.validateMatrix(
    [{ id: 'fit', name: 'Fit', weight: 'Infinity' }],
    [{ id: 'a', name: 'A', scores: { fit: 6 } }],
  );
  assert.equal(invalid.valid, false);
  assert.equal(invalid.errors.some((error) => /finite/.test(error)), true);
  assert.equal(invalid.errors.some((error) => /0 to 5/.test(error)), true);
});

test('exports are bounded and user names are safe text values', () => {
  const matrix = {
    criteria: [{ id: 'fit', name: '<b>Fit</b>', weight: 100 }],
    options: [{ id: 'a', name: '|A|', scores: { fit: 3 } }],
  };
  const markdown = scopepad.toMarkdown(matrix);
  assert.match(markdown, /\\\|A\\\|/);
  assert.match(markdown, /&lt;b&gt;Fit&lt;\/b&gt;: 100%/);
  assert.doesNotThrow(() => JSON.parse(scopepad.toJSON(matrix)));
  assert.ok(scopepad.toJSON(matrix).length <= scopepad.MAX_EXPORT_LENGTH);
  assert.equal(scopepad.safeName('\u0000  A\n B '), 'A B');
});
