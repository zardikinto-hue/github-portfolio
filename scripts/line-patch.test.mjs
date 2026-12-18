import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  MAX_CHARS,
  MAX_LINES,
  CONTEXT_LINES,
  NO_NEWLINE_MARKER,
  EXAMPLE_OLD,
  EXAMPLE_NEW,
  normalizeNewlines,
  splitLines,
  countCharacters,
  validateInputs,
  diffLines,
  buildHunks,
  formatUnifiedDiff,
  compareTexts,
} = require('../line-patch.js');

const HEADERS = '--- old\n+++ new\n';
const textOf = (lines, finalNewline = true) => lines.join('\n') + (finalNewline ? '\n' : '');
const range = (prefix, count) => Array.from({ length: count }, (_, index) => `${prefix}${index + 1}`);

function rebuild(result) {
  const oldLines = [];
  const newLines = [];
  for (const op of result.ops) {
    if (op.type !== 'ins') oldLines.push(op.text);
    if (op.type !== 'del') newLines.push(op.text);
  }
  return { oldLines, newLines };
}

function assertUnifiedShape(result, oldText, newText, ignoreTrailingWhitespace = false) {
  assert.equal(result.ok, true);
  const rebuilt = rebuild(result);
  assert.deepEqual(rebuilt.newLines, splitLines(newText).lines);
  if (!ignoreTrailingWhitespace) assert.deepEqual(rebuilt.oldLines, splitLines(oldText).lines);
  for (const hunk of result.hunks) {
    let oldCount = 0;
    let newCount = 0;
    for (const row of hunk.rows) {
      if (row.type !== 'ins') {
        oldCount += 1;
        if (oldCount === 1) assert.equal(row.oldNo, hunk.oldStart);
      }
      if (row.type !== 'del') {
        newCount += 1;
        if (newCount === 1) assert.equal(row.newNo, hunk.newStart);
      }
    }
    assert.equal(oldCount, hunk.oldCount);
    assert.equal(newCount, hunk.newCount);
    const oldLabel = hunk.oldCount === 1 ? String(hunk.oldStart) : `${hunk.oldStart},${hunk.oldCount}`;
    const newLabel = hunk.newCount === 1 ? String(hunk.newStart) : `${hunk.newStart},${hunk.newCount}`;
    assert.equal(hunk.header, `@@ -${oldLabel} +${newLabel} @@`);
    if (hunk.oldCount === 0) assert.ok(hunk.rows.every((row) => row.type === 'ins'));
    if (hunk.newCount === 0) assert.ok(hunk.rows.every((row) => row.type === 'del'));
  }
  if (result.changed) {
    assert.ok(result.unified.startsWith(HEADERS));
    assert.ok(result.unified.endsWith('\n'));
    assert.ok(!result.unified.includes('\r'));
  } else {
    assert.equal(result.unified, '');
    assert.equal(result.hunks.length, 0);
  }
}

test('normalizes CRLF and CR and defines the line-splitting convention', () => {
  assert.equal(normalizeNewlines('a\r\nb\rc\r\n'), 'a\nb\nc\n');
  assert.equal(normalizeNewlines('a\nb'), 'a\nb');
  assert.equal(normalizeNewlines(null), '');
  assert.deepEqual(splitLines(''), { lines: [], trailingNewline: false });
  assert.deepEqual(splitLines('\n'), { lines: [''], trailingNewline: true });
  assert.deepEqual(splitLines('a\n\n'), { lines: ['a', ''], trailingNewline: true });
  assert.deepEqual(splitLines('a\nb'), { lines: ['a', 'b'], trailingNewline: false });
  assert.deepEqual(splitLines('a\r\nb\r\n'), splitLines('a\nb\n'));
  assert.equal(countCharacters('café 😀'), 6);
  assert.equal('😀'.length, 2);
  assert.equal(countCharacters(''), 0);

  const same = compareTexts('a\r\nb\r\n', 'a\rb\r');
  assert.equal(same.ok, true);
  assert.equal(same.changed, false);
  assert.deepEqual(same.summary, { added: 0, removed: 0, unchanged: 2 });
  assert.equal(same.unified, '');
});

test('reports identical and empty inputs without an export', () => {
  const bothEmpty = compareTexts('', '');
  assert.equal(bothEmpty.ok, true);
  assert.equal(bothEmpty.changed, false);
  assert.deepEqual(bothEmpty.summary, { added: 0, removed: 0, unchanged: 0 });
  assert.deepEqual(bothEmpty.ops, []);
  assert.deepEqual(bothEmpty.hunks, []);
  assert.equal(bothEmpty.unified, '');
  assert.equal(bothEmpty.oldLineCount, 0);
  assert.equal(bothEmpty.newLineCount, 0);

  const same = compareTexts('same\nsame\n', 'same\nsame\n');
  assert.equal(same.changed, false);
  assert.deepEqual(same.summary, { added: 0, removed: 0, unchanged: 2 });
  assert.equal(same.unified, '');

  const crlf = compareTexts('same\r\nsame\r\n', 'same\nsame\n');
  assert.equal(crlf.changed, false);
  assert.equal(crlf.unified, '');
});

test('treats a missing final line break as a change to the last line', () => {
  const add = compareTexts('a', 'a\n');
  assert.deepEqual(add.summary, { added: 1, removed: 1, unchanged: 0 });
  assert.equal(add.unified, `${HEADERS}@@ -1 +1 @@\n-a\n${NO_NEWLINE_MARKER}\n+a\n`);

  const remove = compareTexts('a\n', 'a');
  assert.deepEqual(remove.summary, { added: 1, removed: 1, unchanged: 0 });
  assert.equal(remove.unified, `${HEADERS}@@ -1 +1 @@\n-a\n+a\n${NO_NEWLINE_MARKER}\n`);

  const both = compareTexts('a', 'b');
  assert.equal(both.unified, `${HEADERS}@@ -1 +1 @@\n-a\n${NO_NEWLINE_MARKER}\n+b\n${NO_NEWLINE_MARKER}\n`);

  const append = compareTexts('a', 'a\nx\n');
  assert.deepEqual(append.summary, { added: 2, removed: 1, unchanged: 0 });
  assert.equal(append.unified, `${HEADERS}@@ -1 +1,2 @@\n-a\n${NO_NEWLINE_MARKER}\n+a\n+x\n`);

  const repeated = compareTexts('x\nx', 'x\nx\n');
  assert.deepEqual(repeated.summary, { added: 1, removed: 1, unchanged: 1 });
  assert.equal(repeated.unified, `${HEADERS}@@ -1,2 +1,2 @@\n x\n-x\n${NO_NEWLINE_MARKER}\n+x\n`);

  const bothMissing = compareTexts('a\nb', 'a\nb');
  assert.equal(bothMissing.changed, false);
  assert.deepEqual(bothMissing.summary, { added: 0, removed: 0, unchanged: 2 });
});

test('numbers insertions at the start and end of a file', () => {
  const start = compareTexts('b\nc\nd\n', 'a\nb\nc\nd\n');
  assert.deepEqual(start.summary, { added: 1, removed: 0, unchanged: 3 });
  assert.equal(start.unified, `${HEADERS}@@ -1,3 +1,4 @@\n+a\n b\n c\n d\n`);
  assertUnifiedShape(start, 'b\nc\nd\n', 'a\nb\nc\nd\n');

  const oldEight = textOf(range('l', 8));
  const insertedStart = compareTexts(oldEight, `new\n${oldEight}`);
  assert.equal(insertedStart.unified, `${HEADERS}@@ -1,3 +1,4 @@\n+new\n l1\n l2\n l3\n`);
  assert.deepEqual(insertedStart.summary, { added: 1, removed: 0, unchanged: 8 });

  const insertedEnd = compareTexts(oldEight, `${oldEight}new\n`);
  assert.equal(insertedEnd.unified, `${HEADERS}@@ -6,3 +6,4 @@\n l6\n l7\n l8\n+new\n`);
  assert.deepEqual(insertedEnd.summary, { added: 1, removed: 0, unchanged: 8 });

  const shortEnd = compareTexts('a\nb\n', 'a\nb\nc\n');
  assert.equal(shortEnd.unified, `${HEADERS}@@ -1,2 +1,3 @@\n a\n b\n+c\n`);

  const afterSingle = compareTexts('a\n', 'a\nb\nc\n');
  assert.equal(afterSingle.unified, `${HEADERS}@@ -1 +1,3 @@\n a\n+b\n+c\n`);

  const emptyLineAtEnd = compareTexts('a\n', 'a\n\n');
  assert.deepEqual(emptyLineAtEnd.summary, { added: 1, removed: 0, unchanged: 1 });
  assert.equal(emptyLineAtEnd.unified, `${HEADERS}@@ -1 +1,2 @@\n a\n+\n`);
});

test('numbers deletions at the start and end of a file', () => {
  const oldEight = textOf(range('l', 8));
  const newSeven = textOf(range('l', 8).slice(1));
  const deletedStart = compareTexts(oldEight, newSeven);
  assert.deepEqual(deletedStart.summary, { added: 0, removed: 1, unchanged: 7 });
  assert.equal(deletedStart.unified, `${HEADERS}@@ -1,4 +1,3 @@\n-l1\n l2\n l3\n l4\n`);

  const deletedEnd = compareTexts(oldEight, textOf(range('l', 7)));
  assert.equal(deletedEnd.unified, `${HEADERS}@@ -5,4 +5,3 @@\n l5\n l6\n l7\n-l8\n`);

  const singleToEmpty = compareTexts('one\n', '');
  assert.deepEqual(singleToEmpty.summary, { added: 0, removed: 1, unchanged: 0 });
  assert.equal(singleToEmpty.unified, `${HEADERS}@@ -1 +0,0 @@\n-one\n`);

  const twoToEmpty = compareTexts('one\ntwo\n', '');
  assert.equal(twoToEmpty.unified, `${HEADERS}@@ -1,2 +0,0 @@\n-one\n-two\n`);

  const blankLineToEmpty = compareTexts('\n', '');
  assert.equal(blankLineToEmpty.unified, `${HEADERS}@@ -1 +0,0 @@\n-\n`);
});

test('uses zero counts when one side is empty', () => {
  const fromEmpty = compareTexts('', 'first\nsecond\n');
  assert.deepEqual(fromEmpty.summary, { added: 2, removed: 0, unchanged: 0 });
  assert.equal(fromEmpty.unified, `${HEADERS}@@ -0,0 +1,2 @@\n+first\n+second\n`);

  const toEmpty = compareTexts('first\nsecond\n', '');
  assert.deepEqual(toEmpty.summary, { added: 0, removed: 2, unchanged: 0 });
  assert.equal(toEmpty.unified, `${HEADERS}@@ -1,2 +0,0 @@\n-first\n-second\n`);

  const oneBlankLine = compareTexts('', '\n');
  assert.deepEqual(oneBlankLine.summary, { added: 1, removed: 0, unchanged: 0 });
  assert.equal(oneBlankLine.unified, `${HEADERS}@@ -0,0 +1 @@\n+\n`);
});

test('replaces lines and keeps three lines of context around a single change', () => {
  const replace = compareTexts('a\nb\nc\n', 'a\nB\nc\n');
  assert.deepEqual(replace.summary, { added: 1, removed: 1, unchanged: 2 });
  assert.equal(replace.unified, `${HEADERS}@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n`);
  assertUnifiedShape(replace, 'a\nb\nc\n', 'a\nB\nc\n');

  const deletedMiddle = compareTexts('a\nb\nc\nd\n', 'a\nd\n');
  assert.deepEqual(deletedMiddle.summary, { added: 0, removed: 2, unchanged: 2 });
  assert.equal(deletedMiddle.unified, `${HEADERS}@@ -1,4 +1,2 @@\n a\n-b\n-c\n d\n`);
  assertUnifiedShape(deletedMiddle, 'a\nb\nc\nd\n', 'a\nd\n');

  const oldLong = textOf(range('C', 20));
  const newLong = textOf(range('C', 20).map((line) => (line === 'C10' ? 'changed' : line)));
  const middle = compareTexts(oldLong, newLong);
  assert.equal(middle.hunks.length, 1);
  assert.equal(middle.hunks[0].header, '@@ -7,7 +7,7 @@');
  assert.equal(middle.hunks[0].rows[0].text, 'C7');
  assert.equal(middle.hunks[0].rows.at(-1).text, 'C13');
  assertUnifiedShape(middle, oldLong, newLong);
});

test('merges hunks across six unchanged lines and splits across seven', () => {
  const oldFourteen = textOf(range('L', 14));

  const gapSixNew = textOf(range('L', 14).map((line, index) => (index === 1 || index === 8 ? line.toLowerCase() : line)));
  const merged = compareTexts(oldFourteen, gapSixNew);
  assert.equal(merged.hunks.length, 1);
  assert.equal(merged.hunks[0].header, '@@ -1,12 +1,12 @@');
  assert.equal(merged.unified.match(/^@@ /gm).length, 1);
  assert.deepEqual(merged.summary, { added: 2, removed: 2, unchanged: 12 });
  assertUnifiedShape(merged, oldFourteen, gapSixNew);

  const gapSevenNew = textOf(range('L', 14).map((line, index) => (index === 1 || index === 9 ? line.toLowerCase() : line)));
  const split = compareTexts(oldFourteen, gapSevenNew);
  assert.deepEqual(split.hunks.map((hunk) => hunk.header), ['@@ -1,5 +1,5 @@', '@@ -7,7 +7,7 @@']);
  assert.deepEqual(split.hunks[0].rows.map((row) => row.text), ['L1', 'L2', 'l2', 'L3', 'L4', 'L5']);
  assert.equal(split.hunks[1].rows.at(-1).text, 'L13');
  assertUnifiedShape(split, oldFourteen, gapSevenNew);

  const custom = buildHunks(split.ops, 1);
  assert.deepEqual(custom.map((hunk) => hunk.header), ['@@ -1,3 +1,3 @@', '@@ -9,3 +9,3 @@']);
  assert.equal(CONTEXT_LINES, 3);
});

test('handles repeated lines deterministically with a minimal diff', () => {
  const trimmed = compareTexts('a\nb\na\nb\na\n', 'a\nb\na\n');
  assert.deepEqual(trimmed.summary, { added: 0, removed: 2, unchanged: 3 });
  assert.equal(trimmed.unified, `${HEADERS}@@ -1,5 +1,3 @@\n a\n b\n a\n-b\n-a\n`);
  assertUnifiedShape(trimmed, 'a\nb\na\nb\na\n', 'a\nb\na\n');

  const fourToTwo = compareTexts('x\nx\nx\nx\n', 'x\nx\n');
  assert.deepEqual(fourToTwo.summary, { added: 0, removed: 2, unchanged: 2 });
  assert.equal(fourToTwo.unified, `${HEADERS}@@ -1,4 +1,2 @@\n x\n x\n-x\n-x\n`);

  const threeToTwo = compareTexts('x\nx\nx\n', 'x\nx\n');
  assert.equal(threeToTwo.unified, `${HEADERS}@@ -1,3 +1,2 @@\n x\n x\n-x\n`);

  const duplicateInsert = compareTexts('red\nfox\nfox\nblue\n', 'red\nfox\nfox\nfox\nblue\n');
  assert.deepEqual(duplicateInsert.summary, { added: 1, removed: 0, unchanged: 4 });
  assert.equal(duplicateInsert.unified, `${HEADERS}@@ -1,4 +1,5 @@\n red\n fox\n fox\n+fox\n blue\n`);
  assertUnifiedShape(duplicateInsert, 'red\nfox\nfox\nblue\n', 'red\nfox\nfox\nfox\nblue\n');

  const swappedOld = 'a\nb\na\nb\n';
  const swappedNew = 'b\na\nb\na\n';
  const swapped = compareTexts(swappedOld, swappedNew);
  assert.deepEqual(swapped.summary, { added: 1, removed: 1, unchanged: 3 });
  assertUnifiedShape(swapped, swappedOld, swappedNew);

  assert.deepEqual(compareTexts(swappedOld, swappedNew), swapped);
  assert.deepEqual(compareTexts('a\nb\na\nb\na\n', 'a\nb\na\n'), trimmed);
  assert.deepEqual(
    diffLines(['a', 'b', 'a', 'b', 'a'], ['a', 'b', 'a']),
    trimmed.ops,
  );
});

test('agrees with a brute-force LCS on generated texts', () => {
  const alphabet = ['a', 'b', 'c', 'a', 'a ', 'b\t', 'x y', '😀', '<b>'];
  let state = 0x9e3779b9;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const pick = (list) => list[Math.floor(next() * list.length)];
  const makeText = () => {
    const count = Math.floor(next() * 10);
    const lines = Array.from({ length: count }, () => pick(alphabet));
    return textOf(lines, count > 0 && next() < 0.7);
  };
  const keysFor = (text, strip) => {
    const { lines, trailingNewline } = splitLines(text);
    return lines.map((line, index) => {
      const value = strip ? line.replace(/[ \t]+$/, '') : line;
      return index === lines.length - 1 && !trailingNewline ? value : `${value}\n`;
    });
  };
  const lcsLength = (a, b) => {
    const width = b.length;
    let previous = new Array(width + 1).fill(0);
    for (const itemA of a) {
      const current = new Array(width + 1).fill(0);
      for (let j = 1; j <= width; j += 1) {
        current[j] = itemA === b[j - 1] ? previous[j - 1] + 1 : Math.max(previous[j], current[j - 1]);
      }
      previous = current;
    }
    return previous[width];
  };

  for (let trial = 0; trial < 160; trial += 1) {
    const oldText = makeText();
    const newText = makeText();
    const strip = next() < 0.4;
    const result = compareTexts(oldText, newText, { ignoreTrailingWhitespace: strip });
    const oldKeys = keysFor(oldText, strip);
    const newKeys = keysFor(newText, strip);
    const lcs = lcsLength(oldKeys, newKeys);
    assert.deepEqual(result.summary, {
      added: newKeys.length - lcs,
      removed: oldKeys.length - lcs,
      unchanged: lcs,
    });
    assert.equal(result.changed, newKeys.length - lcs + oldKeys.length - lcs > 0);
    assertUnifiedShape(result, oldText, newText, strip);
    assert.equal(compareTexts(oldText, newText, { ignoreTrailingWhitespace: strip }).unified, result.unified);
  }
});

test('keeps Unicode and emoji lines intact', () => {
  const oldText = 'café ☕\nnaïve\n';
  const newText = 'café ☕\nnaïve 😀\n';
  const accented = compareTexts(oldText, newText);
  assert.deepEqual(accented.summary, { added: 1, removed: 1, unchanged: 1 });
  assert.equal(accented.unified, `${HEADERS}@@ -1,2 +1,2 @@\n café ☕\n-naïve\n+naïve 😀\n`);
  assertUnifiedShape(accented, oldText, newText);

  const emoji = compareTexts('😀\n😀\n', '😀\n😀\n😀\n');
  assert.deepEqual(emoji.summary, { added: 1, removed: 0, unchanged: 2 });
  assert.equal(emoji.unified, `${HEADERS}@@ -1,2 +1,3 @@\n 😀\n 😀\n+😀\n`);

  const crlf = compareTexts('café\r\n', 'café\r\n😀\r\n');
  assert.equal(crlf.unified, `${HEADERS}@@ -1 +1,2 @@\n café\n+😀\n`);
  assert.ok(!crlf.unified.includes('\r'));
});

test('normalizes CRLF and CR during comparison and emits LF only', () => {
  const expected = `${HEADERS}@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n`;
  const crlf = compareTexts('a\r\nb\r\nc\r\n', 'a\r\nB\r\nc\r\n');
  const cr = compareTexts('a\rb\rc\r', 'a\r\nB\r\nc\r\n');
  const mixed = compareTexts('a\r\nb\nc\r', 'a\rB\r\nc\n');
  for (const result of [crlf, cr, mixed]) {
    assert.deepEqual(result.summary, { added: 1, removed: 1, unchanged: 2 });
    assert.equal(result.unified, expected);
    assert.ok(!result.unified.includes('\r'));
  }
});

test('ignores only trailing spaces and tabs when the option is requested', () => {
  const oldText = 'alpha  \nbeta\t\n';
  const plainNew = 'alpha\nbeta\n';
  const strict = compareTexts(oldText, plainNew);
  assert.deepEqual(strict.summary, { added: 2, removed: 2, unchanged: 0 });
  assert.equal(strict.unified, `${HEADERS}@@ -1,2 +1,2 @@\n-alpha  \n-beta\t\n+alpha\n+beta\n`);

  const ignored = compareTexts(oldText, plainNew, { ignoreTrailingWhitespace: true });
  assert.equal(ignored.ok, true);
  assert.equal(ignored.changed, false);
  assert.deepEqual(ignored.summary, { added: 0, removed: 0, unchanged: 2 });
  assert.equal(ignored.unified, '');

  const withAddition = compareTexts(oldText, 'alpha\nbeta\ngamma\n', { ignoreTrailingWhitespace: true });
  assert.deepEqual(withAddition.summary, { added: 1, removed: 0, unchanged: 2 });
  assert.equal(withAddition.unified, `${HEADERS}@@ -1,2 +1,3 @@\n alpha\n beta\n+gamma\n`);
  assert.equal(withAddition.ops[0].text, 'alpha');
  assert.equal(withAddition.ops[1].text, 'beta');

  const blankLine = compareTexts('   \n', '\n', { ignoreTrailingWhitespace: true });
  assert.equal(blankLine.changed, false);
  assert.deepEqual(blankLine.summary, { added: 0, removed: 0, unchanged: 1 });
  const blankLineStrict = compareTexts('   \n', '\n');
  assert.deepEqual(blankLineStrict.summary, { added: 1, removed: 1, unchanged: 0 });

  const leading = compareTexts(' a\n', 'a\n', { ignoreTrailingWhitespace: true });
  assert.deepEqual(leading.summary, { added: 1, removed: 1, unchanged: 0 });
  const internal = compareTexts('a b\n', 'a  b\n', { ignoreTrailingWhitespace: true });
  assert.deepEqual(internal.summary, { added: 1, removed: 1, unchanged: 0 });

  const newlineOnly = compareTexts('a', 'a\n', { ignoreTrailingWhitespace: true });
  assert.deepEqual(newlineOnly.summary, { added: 1, removed: 1, unchanged: 0 });
  assert.equal(newlineOnly.unified, `${HEADERS}@@ -1 +1 @@\n-a\n${NO_NEWLINE_MARKER}\n+a\n`);
});

test('places no-newline markers only on affected final lines', () => {
  const sharedLast = compareTexts('x\na', 'y\na');
  assert.deepEqual(sharedLast.summary, { added: 1, removed: 1, unchanged: 1 });
  assert.equal(sharedLast.unified, `${HEADERS}@@ -1,2 +1,2 @@\n-x\n+y\n a\n${NO_NEWLINE_MARKER}\n`);

  const outsideHunkOld = 'x\na\nb\nc\nd\ne';
  const outsideHunkNew = 'y\na\nb\nc\nd\ne';
  const outside = compareTexts(outsideHunkOld, outsideHunkNew);
  assert.equal(outside.hunks[0].header, '@@ -1,4 +1,4 @@');
  assert.ok(!outside.unified.includes(NO_NEWLINE_MARKER));
  assert.equal(outside.unified, `${HEADERS}@@ -1,4 +1,4 @@\n-x\n+y\n a\n b\n c\n`);

  const lastDeleted = compareTexts('a\nb\nc\nd\ne', 'a\nb\nc\nd\n');
  assert.ok(lastDeleted.unified.endsWith(`-e\n${NO_NEWLINE_MARKER}\n`));
  assert.equal(lastDeleted.unified.match(/No newline at end of file/g).length, 1);

  const bothChanged = compareTexts('a\nb', 'a\nc');
  assert.equal(bothChanged.unified, `${HEADERS}@@ -1,2 +1,2 @@\n a\n-b\n${NO_NEWLINE_MARKER}\n+c\n${NO_NEWLINE_MARKER}\n`);
});

test('enforces character and line limits per side after normalization', () => {
  assert.equal(MAX_CHARS, 200000);
  assert.equal(MAX_LINES, 5000);

  const maxChars = 'a'.repeat(MAX_CHARS);
  const atLimit = compareTexts(maxChars, '');
  assert.equal(atLimit.ok, true);
  assert.deepEqual(atLimit.summary, { added: 0, removed: 1, unchanged: 0 });
  assert.equal(atLimit.unified, `${HEADERS}@@ -1 +0,0 @@\n-${maxChars}\n${NO_NEWLINE_MARKER}\n`);

  assert.deepEqual(compareTexts('a'.repeat(MAX_CHARS + 1), ''), {
    ok: false,
    errors: ['Old text is too long: 200,001 characters (limit 200,000).'],
  });

  const maxLines = 'x\n'.repeat(MAX_LINES);
  const linesAtLimit = compareTexts(maxLines, maxLines);
  assert.equal(linesAtLimit.ok, true);
  assert.deepEqual(linesAtLimit.summary, { added: 0, removed: 0, unchanged: 5000 });
  assert.equal(linesAtLimit.changed, false);

  assert.deepEqual(compareTexts('x\n'.repeat(MAX_LINES + 1), ''), {
    ok: false,
    errors: ['Old text has too many lines: 5,001 (limit 5,000).'],
  });

  assert.deepEqual(compareTexts('a'.repeat(MAX_CHARS + 1), 'line\n'.repeat(MAX_LINES + 3)), {
    ok: false,
    errors: [
      'Old text is too long: 200,001 characters (limit 200,000).',
      'New text has too many lines: 5,003 (limit 5,000).',
    ],
  });

  assert.deepEqual(compareTexts('b\n'.repeat(MAX_LINES + 1), 'c'.repeat(MAX_CHARS + 1)), {
    ok: false,
    errors: [
      'Old text has too many lines: 5,001 (limit 5,000).',
      'New text is too long: 200,001 characters (limit 200,000).',
    ],
  });

  // CRLF counts as one line break and one character when limits are checked.
  const crlfLines = ('a'.repeat(39) + '\r\n').repeat(MAX_LINES);
  assert.equal(crlfLines.length, 205000);
  const crlfAtLimit = compareTexts(crlfLines, '');
  assert.equal(crlfAtLimit.ok, true);
  assert.deepEqual(crlfAtLimit.summary, { added: 0, removed: 5000, unchanged: 0 });

  assert.deepEqual(compareTexts(crlfLines + 'b', ''), {
    ok: false,
    errors: [
      'Old text is too long: 200,001 characters (limit 200,000).',
      'Old text has too many lines: 5,001 (limit 5,000).',
    ],
  });

  // Characters are Unicode code points: 200,000 emoji fit, 200,001 do not.
  const emojiAtLimit = '😀'.repeat(MAX_CHARS);
  assert.equal(emojiAtLimit.length, 400000);
  assert.equal(compareTexts(emojiAtLimit, '').ok, true);
  assert.deepEqual(compareTexts(`${emojiAtLimit}x`, '').errors, ['Old text is too long: 200,001 characters (limit 200,000).']);

  assert.deepEqual(compareTexts(null, ''), { ok: false, errors: ['Old text must be a string.'] });
  assert.deepEqual(validateInputs('a', 5), ['New text must be a string.']);
  assert.deepEqual(validateInputs('a', 'b'), []);
});

test('ships a fictional example with a stable unified diff', () => {
  assert.equal(EXAMPLE_OLD.endsWith('\n'), true);
  assert.equal(EXAMPLE_NEW.endsWith('\n'), true);
  const example = compareTexts(EXAMPLE_OLD, EXAMPLE_NEW);
  assertUnifiedShape(example, EXAMPLE_OLD, EXAMPLE_NEW);
  assert.deepEqual(example.summary, { added: 4, removed: 3, unchanged: 7 });
  assert.equal(example.changed, true);
  assert.equal(example.hunks.length, 1);
  assert.equal(example.hunks[0].header, '@@ -1,10 +1,11 @@');
  assert.ok(!example.unified.includes(NO_NEWLINE_MARKER));
  assert.equal(example.unified, [
    '--- old',
    '+++ new',
    '@@ -1,10 +1,11 @@',
    ' Harbor Lights Festival — volunteer notes',
    '-Version 1 · Saturday crew',
    '+Version 2 · Saturday crew',
    ' ',
    ' 08:00  Open the east gate',
    ' 08:30  Test the string lights',
    '-09:00  Brief volunteers at the kiosk',
    '+08:45  Test the back-up generator',
    ' 09:30  Brief volunteers at the kiosk',
    ' 12:00  Soup and bread in the boathouse',
    '-17:45  Lock the ticket tin',
    '+17:55  Lock the ticket tin and key cabinet',
    ' 18:00  Close the east gate',
    '+18:15  Walk the lantern path one last time',
    '',
  ].join('\n'));
  const ignored = compareTexts(EXAMPLE_OLD, EXAMPLE_NEW, { ignoreTrailingWhitespace: true });
  assert.equal(ignored.ignoreTrailingWhitespace, true);
  assert.deepEqual(ignored.summary, example.summary);
  assert.deepEqual(ignored.ops, example.ops);
  assert.equal(ignored.unified, example.unified);
  assert.equal(
    formatUnifiedDiff(example.ops, example.oldLineCount, example.newLineCount, example.oldTrailingNewline, example.newTrailingNewline),
    example.unified,
  );
});

test('stays bounded and consistent on full-size inputs', () => {
  const oldLines = Array.from({ length: MAX_LINES }, (_, index) => `old line ${index + 1}`);
  const newLines = Array.from({ length: MAX_LINES }, (_, index) => `new line ${index + 1}`);
  const oldText = textOf(oldLines);
  const newText = textOf(newLines);
  const whole = compareTexts(oldText, newText);
  assert.equal(whole.ok, true);
  assert.deepEqual(whole.summary, { added: 5000, removed: 5000, unchanged: 0 });
  assert.equal(whole.hunks.length, 1);
  assert.equal(whole.hunks[0].header, '@@ -1,5000 +1,5000 @@');
  const outputLines = whole.unified.split('\n');
  assert.equal(outputLines[0], '--- old');
  assert.equal(outputLines[1], '+++ new');
  assert.equal(outputLines[2], '@@ -1,5000 +1,5000 @@');
  assert.equal(outputLines[3], '-old line 1');
  assert.equal(outputLines[5002], '-old line 5000');
  assert.equal(outputLines[5003], '+new line 1');
  assert.equal(outputLines[10002], '+new line 5000');
  assert.equal(outputLines[10003], '');
  assert.equal(outputLines.length, 10004);

  const middleNew = textOf(oldLines.map((line, index) => (index === 2499 ? 'changed at 2500' : line)));
  const middle = compareTexts(oldText, middleNew);
  assert.equal(middle.hunks.length, 1);
  assert.equal(middle.hunks[0].header, '@@ -2497,7 +2497,7 @@');
  assert.deepEqual(middle.summary, { added: 1, removed: 1, unchanged: 4999 });
  assertUnifiedShape(middle, oldText, middleNew);
});
