import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { analyzeMarkdown, LIMITS } = require('../link-ledger.js');

test('exports a frozen bounded API', () => {
  assert.equal(Object.isFrozen(require('../link-ledger.js')), true);
  assert.equal(Object.isFrozen(LIMITS), true);
  assert.deepEqual(LIMITS, { inputUnits: 100000, lines: 2000, links: 500, definitions: 250 });
});

test('parses inline links and images with balanced destination parentheses and titles', () => {
  const result = analyzeMarkdown('[guide](https://example.test/a(b(c))) ![chart](<images/chart.svg> "A chart")');
  assert.equal(result.ok, true);
  assert.deepEqual(result.links.map(({ type, label, destination }) => ({ type, label, destination })), [
    { type: 'inline', label: 'guide', destination: 'https://example.test/a(b(c))' },
    { type: 'image', label: 'chart', destination: 'images/chart.svg' },
  ]);
  assert.deepEqual(result.totals, { links: 2, inlineLinks: 1, referenceLinks: 0, images: 1, definitions: 0, unresolvedReferences: 0, duplicateDefinitions: 0 });
});

test('resolves full, collapsed, and image reference links to the first definition', () => {
  const result = analyzeMarkdown('[Full][  Shared   ID ]\n[Shared ID][]\n![alt][shared id]\n[shared id]: /first\n[SHARED ID]: /second');
  assert.equal(result.ok, true);
  assert.deepEqual(result.links.map((link) => [link.type, link.referenceId, link.destination, link.resolved]), [
    ['reference', 'shared id', '/first', true],
    ['reference', 'shared id', '/first', true],
    ['image-reference', 'shared id', '/first', true],
  ]);
  assert.deepEqual(result.definitions.map((definition) => [definition.id, definition.normalizedId, definition.destination, definition.duplicate]), [
    ['shared id', 'shared id', '/first', false],
    ['SHARED ID', 'shared id', '/second', true],
  ]);
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0].code, 'duplicate-reference-definition');
  assert.deepEqual(result.totals, { links: 3, inlineLinks: 0, referenceLinks: 2, images: 1, definitions: 2, unresolvedReferences: 0, duplicateDefinitions: 1 });
});

test('reports each unresolved reference use and each duplicate definition', () => {
  const result = analyzeMarkdown('[missing][absent]\n![none][]\n[none]: /a\n[none]: /b\n[none]: /c');
  assert.equal(result.links[0].resolved, false);
  assert.equal(result.links[0].destination, null);
  assert.deepEqual(result.issues.map(({ code, line, referenceId }) => [code, line, referenceId]), [
    ['unresolved-reference', 1, 'absent'],
    ['duplicate-reference-definition', 4, 'none'],
    ['duplicate-reference-definition', 5, 'none'],
  ]);
  assert.equal(result.totals.unresolvedReferences, 1);
  assert.equal(result.totals.duplicateDefinitions, 2);
});

test('ignores fenced blocks and inline code spans', () => {
  const source = [
    '```md',
    '[fenced](https://example.test) [id]: /fenced',
    '```',
    '~~~',
    '[also-fenced][ref]',
    '~~~',
    '`[inline](https://example.test)` [real](<safe-path>)',
    '`` `[nested](url)` `` [ref][ok]',
    '[ok]: /target',
  ].join('\n');
  const result = analyzeMarkdown(source);
  assert.deepEqual(result.links.map((link) => link.label), ['real', 'ref']);
  assert.deepEqual(result.definitions.map((definition) => definition.normalizedId), ['ok']);
});

test('indexes ATX and setext headings without creating anchors', () => {
  const result = analyzeMarkdown('# Title ###\n\nSection name\n---\n   ## Another title\n###no-heading');
  assert.deepEqual(result.headings, [
    { text: 'Title', level: 1, line: 1 },
    { text: 'Section name', level: 2, line: 3 },
    { text: 'Another title', level: 2, line: 5 },
  ]);
});

test('does not read a fence-closing marker as a setext heading', () => {
  const result = analyzeMarkdown('```md\n[code](ignored)\n```\n---');
  assert.deepEqual(result.headings, []);
  assert.deepEqual(result.links, []);
});

test('does not read a definition inside an inline code span', () => {
  const result = analyzeMarkdown('`[sample]: /code`\n[use][sample]');
  assert.equal(result.definitions.length, 0);
  assert.equal(result.links[0].resolved, false);
  assert.equal(result.issues[0].code, 'unresolved-reference');
});

test('preserves line numbers and normalizes CRLF', () => {
  const result = analyzeMarkdown('first\r\n\r\n[go](next)\r\n[id]: <ref-target>');
  assert.equal(result.links[0].line, 3);
  assert.equal(result.definitions[0].line, 4);
  assert.equal(result.links[0].destination, 'next');
  assert.equal(result.definitions[0].destination, 'ref-target');
  assert.equal(analyzeMarkdown('bad\rline').error.code, 'invalid-line-ending');
});

test('does not throw on malformed-looking Markdown and does not parse shortcut references', () => {
  const result = analyzeMarkdown('[open](not-closed\n[broken][\n[shortcut]\n![image]x\n[](ok)\n[bad](<unterminated)');
  assert.equal(result.ok, true);
  assert.deepEqual(result.links.map((link) => [link.label, link.destination]), [['', 'ok']]);
});

test('enforces every input bound without echoing source text', () => {
  const cases = [
    [analyzeMarkdown('SECRET-' + 'x'.repeat(LIMITS.inputUnits)), 'input-too-large'],
    [analyzeMarkdown(Array(LIMITS.lines + 1).fill('SECRET').join('\n')), 'too-many-lines'],
    [analyzeMarkdown(Array(LIMITS.links + 1).fill('[SECRET](url)').join('\n')), 'too-many-links'],
    [analyzeMarkdown(Array(LIMITS.definitions + 1).fill('[SECRET]: url').join('\n')), 'too-many-definitions'],
  ];
  for (const [result, code] of cases) {
    assert.equal(result.ok, false);
    assert.equal(result.error.code, code);
    assert.equal(JSON.stringify(result).includes('SECRET'), false);
  }
  assert.equal(analyzeMarkdown(null).error.code, 'invalid-input');
});

test('UMD browser export performs no network or storage access', async () => {
  const source = await readFile(new URL('../link-ledger.js', import.meta.url), 'utf8');
  const sandbox = { Uint8Array, Object, Map };
  Object.defineProperty(sandbox, 'fetch', { get() { throw new Error('network access'); } });
  Object.defineProperty(sandbox, 'localStorage', { get() { throw new Error('storage access'); } });
  vm.runInNewContext(source, sandbox);
  assert.equal(typeof sandbox.LinkLedger.analyzeMarkdown, 'function');
  assert.equal(sandbox.LinkLedger.analyzeMarkdown('[x](y)').links[0].destination, 'y');
});
