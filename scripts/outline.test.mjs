import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  OUTLINE_MAX_CHARS,
  OUTLINE_MAX_LINES,
  OUTLINE_SLUG_FALLBACK,
  OUTLINE_EXAMPLE,
  extractHeading,
  slugify,
  escapeLabel,
  buildOutline,
} = require('../outline.js');

test('slugify lowercases, trims, removes punctuation and turns spaces into hyphens', () => {
  assert.equal(slugify('  Hello, World!  '), 'hello-world');
  assert.equal(slugify("What's New? (v2.0)"), 'whats-new-v20');
  assert.equal(slugify('C++ & C#'), 'c--c');
  assert.equal(slugify('A - B'), 'a---b');
  assert.equal(slugify('UPPER 2'), 'upper-2');
});

test('slugify keeps hyphens and underscores and falls back when nothing remains', () => {
  assert.equal(slugify('snake_case and kebab-case'), 'snake_case-and-kebab-case');
  assert.equal(slugify('foo/bar'), 'foobar');
  assert.equal(OUTLINE_SLUG_FALLBACK, 'section');
  assert.equal(slugify('!!!'), 'section');
  assert.equal(slugify('— —'), 'section');
  assert.equal(slugify('###'), 'section');
  assert.equal(slugify(''), 'section');
});

test('slugify supports Unicode letters and marks without transliteration or normalization', () => {
  assert.equal(slugify('Привет, мир!'), 'привет-мир');
  assert.equal(slugify('Café ☕ Guide'), 'café--guide');
  assert.equal(slugify('日本語 見出し'), '日本語-見出し');
  assert.equal(slugify('Cafe\u0301'), 'cafe\u0301');
  assert.notEqual(slugify('Cafe\u0301'), slugify('Café'));
  assert.equal(slugify('İSTANBUL'), 'i\u0307stanbul');
  assert.equal(slugify('Straße'), 'straße');
  assert.equal(slugify('🚀 Launch'), 'launch');
  assert.equal(slugify('— Overview —'), 'overview');
});

test('extractHeading accepts only ATX headings at line start', () => {
  assert.deepEqual(extractHeading('# Title'), { level: 1, text: 'Title' });
  assert.deepEqual(extractHeading('###### Deep'), { level: 6, text: 'Deep' });
  assert.deepEqual(extractHeading('#\tTabbed   text'), { level: 1, text: 'Tabbed text' });
  assert.deepEqual(extractHeading('##   Spaced   out  '), { level: 2, text: 'Spaced out' });
  assert.deepEqual(extractHeading('#'), { level: 1, text: '' });
  assert.deepEqual(extractHeading('###   '), { level: 3, text: '' });
  for (const line of [' # Indented', '\t# Tabbed', '#NoSpace', '####### Seven', 'Setext', '=======', '---']) {
    assert.equal(extractHeading(line), null, line);
  }
});

test('ATX trailer hashes are stripped only when they form a closing sequence', () => {
  const headingOf = (line) => {
    const heading = extractHeading(line);
    return { ...heading, slug: slugify(heading.text) };
  };
  assert.deepEqual(headingOf('## Title ##'), { level: 2, text: 'Title', slug: 'title' });
  assert.deepEqual(headingOf('### Trailing ###   '), { level: 3, text: 'Trailing', slug: 'trailing' });
  assert.deepEqual(headingOf('## C#'), { level: 2, text: 'C#', slug: 'c' });
  assert.deepEqual(headingOf('## Title#'), { level: 2, text: 'Title#', slug: 'title' });
  assert.deepEqual(headingOf('## ###'), { level: 2, text: '', slug: 'section' });
  assert.deepEqual(headingOf('## # not closing'), { level: 2, text: '# not closing', slug: 'not-closing' });
  assert.equal(extractHeading('# Title # not closing').text, 'Title # not closing');
  assert.equal(slugify(extractHeading('# Title # not closing').text), 'title--not-closing');
});

test('duplicate headings receive -1, -2 in order and skip slugs already in use', () => {
  const repeated = buildOutline('# Intro\n## Intro\n# Intro');
  assert.deepEqual(repeated.headings.map((heading) => [heading.slug, heading.duplicate]), [['intro', false], ['intro-1', true], ['intro-2', true]]);
  assert.equal(repeated.stats.duplicates, 2);
  assert.equal(repeated.markdown, '- [Intro](#intro)\n  - [Intro](#intro-1)\n- [Intro](#intro-2)');

  const collision = buildOutline('# Foo\n# Foo 1\n# Foo\n# Foo 1');
  assert.deepEqual(collision.headings.map((heading) => heading.slug), ['foo', 'foo-1', 'foo-2', 'foo-1-1']);
  assert.deepEqual(collision.headings.map((heading) => heading.duplicate), [false, false, true, true]);

  const mixed = buildOutline('# H\n# H\n# H 1\n# H');
  assert.deepEqual(mixed.headings.map((heading) => heading.slug), ['h', 'h-1', 'h-1-1', 'h-2']);
});

test('empty headings use the section fallback and still receive suffixes', () => {
  const empty = buildOutline('#\n## ###\n#');
  assert.deepEqual(empty.headings.map((heading) => [heading.text, heading.slug, heading.duplicate]), [['', 'section', false], ['', 'section-1', true], ['', 'section-2', true]]);
  assert.equal(empty.markdown, '- [](#section)\n  - [](#section-1)\n- [](#section-2)');
});

test('fenced code blocks hide headings for matching backtick and tilde fences', () => {
  const backticks = buildOutline('# Before\n```js\n# Hidden\n~~~\n# Still hidden\n```\n# After');
  assert.deepEqual(backticks.headings.map((heading) => [heading.text, heading.line]), [['Before', 1], ['After', 7]]);
  const tildes = buildOutline('# Before\n~~~\n# Hidden\n```\n# Still hidden\n~~~\n# After');
  assert.deepEqual(tildes.headings.map((heading) => [heading.text, heading.line]), [['Before', 1], ['After', 7]]);
});

test('fence length, info strings, trailing text and unclosed fences are handled deterministically', () => {
  const longFence = buildOutline('# Before\n````md\n```\n# Hidden\n```\n# Still hidden\n````\n# After');
  assert.deepEqual(longFence.headings.map((heading) => heading.text), ['Before', 'After']);

  const mismatch = buildOutline('# Before\n````\n# Hidden\n~~~~\n# Still hidden\n```\n# Still hidden too\n````   \n# After');
  assert.deepEqual(mismatch.headings.map((heading) => heading.text), ['Before', 'After']);

  const trailingText = buildOutline('# A\n```\n# H1\n``` not a close\n# H2\n```\n# B');
  assert.deepEqual(trailingText.headings.map((heading) => heading.text), ['A', 'B']);

  const unclosed = buildOutline('# Visible\n```\n# Hidden\n## Also hidden\n### Still hidden');
  assert.deepEqual(unclosed.headings.map((heading) => heading.text), ['Visible']);

  const infoWithBacktick = buildOutline('```a`b\n# Visible');
  assert.deepEqual(infoWithBacktick.headings.map((heading) => heading.text), ['Visible']);

  const tildeInfo = buildOutline('~~~ python `ok`\n# Hidden\n~~~\n# Visible');
  assert.deepEqual(tildeInfo.headings.map((heading) => heading.text), ['Visible']);

  const indentedFence = buildOutline('# A\n  ```\n# Visible\n  ```\n# B');
  assert.deepEqual(indentedFence.headings.map((heading) => heading.text), ['A', 'Visible', 'B']);

  const beforeFirst = buildOutline('```\n# Hidden\n```\n## First\n### Second');
  assert.equal(beforeFirst.markdown, '- [First](#first)\n  - [Second](#second)');
  assert.deepEqual(beforeFirst.headings.map((heading) => heading.line), [4, 5]);
});

test('hierarchy becomes a nested Markdown list indented two spaces per level', () => {
  const nested = buildOutline('# A\n## B\n### C\n## D\n### E\n## F');
  assert.equal(nested.markdown, ['- [A](#a)', '  - [B](#b)', '    - [C](#c)', '  - [D](#d)', '    - [E](#e)', '  - [F](#f)'].join('\n'));
  assert.equal(nested.warnings.length, 0);
  assert.deepEqual(nested.headings.map((heading) => heading.jump), [false, false, false, false, false, false]);
  assert.deepEqual([nested.stats.minLevel, nested.stats.maxLevel], [1, 3]);
});

test('preamble before the first heading is skipped and line numbers stay accurate', () => {
  const preamble = buildOutline('Intro text\n\n## Start\n### Child');
  assert.equal(preamble.markdown, '- [Start](#start)\n  - [Child](#child)');
  assert.deepEqual(preamble.headings.map((heading) => [heading.text, heading.line]), [['Start', 3], ['Child', 4]]);
  assert.equal(preamble.stats.minLevel, 2);
});

test('skipped heading levels add informational notes without blocking the list', () => {
  const skipped = buildOutline('# A\n### C\n## B\n##### F');
  assert.equal(skipped.markdown, '- [A](#a)\n  - [C](#c)\n  - [B](#b)\n    - [F](#f)');
  assert.deepEqual(skipped.headings.map((heading) => [heading.text, heading.jump]), [['A', false], ['C', true], ['B', false], ['F', true]]);
  assert.deepEqual(skipped.warnings, [
    { kind: 'jump', line: 2, from: 1, to: 3, message: 'Line 2: H1 to H3 skips H2.' },
    { kind: 'jump', line: 4, from: 2, to: 5, message: 'Line 4: H2 to H5 skips H3-H4.' },
  ]);
  assert.equal(skipped.stats.jumps, 2);
});

test('more than one H1 adds an informational note before level-jump notes', () => {
  const twoH1 = buildOutline('# One\n## Part\n# Two\n### Deep');
  assert.deepEqual(twoH1.warnings.map((warning) => warning.kind), ['h1', 'jump']);
  assert.deepEqual(twoH1.warnings[0], { kind: 'h1', count: 2, message: '2 H1 headings found. Most documents keep a single top-level title.' });
  assert.equal(twoH1.warnings[1].message, 'Line 4: H1 to H3 skips H2.');
  assert.equal(twoH1.stats.h1, 2);
  assert.equal(twoH1.markdown, '- [One](#one)\n  - [Part](#part)\n- [Two](#two)\n  - [Deep](#deep)');
});

test('a single H1, upward returns and a first heading below H2 produce no notes', () => {
  assert.deepEqual(buildOutline('# Title\n## A\n### B\n## C').warnings, []);
  assert.deepEqual(buildOutline('# One\n# Two').warnings.map((warning) => warning.kind), ['h1']);
  const deepStart = buildOutline('### Start\n#### Next\n## Up');
  assert.deepEqual(deepStart.warnings, []);
  assert.equal(deepStart.markdown, '- [Start](#start)\n  - [Next](#next)\n- [Up](#up)');
  assert.deepEqual([deepStart.stats.minLevel, deepStart.stats.maxLevel], [2, 4]);
});

test('link labels escape Markdown-significant characters while slugs drop them', () => {
  const source = '## Use [brackets] & <angle> *stars* _under_ ~tilde~ `tick`';
  const escaped = buildOutline(source);
  assert.equal(escaped.headings[0].text, 'Use [brackets] & <angle> *stars* _under_ ~tilde~ `tick`');
  assert.equal(escaped.markdown, '- [Use \\[brackets\\] \\& \\<angle\\> \\*stars\\* \\_under\\_ \\~tilde\\~ \\`tick\\`](#use-brackets--angle-stars-_under_-tilde-tick)');
  assert.equal(escapeLabel('a\\b'), 'a\\\\b');
  assert.equal(escapeLabel('plain text'), 'plain text');
});

test('empty input or prose without headings produces an empty outline', () => {
  for (const source of ['', '   \n\t\n', 'Just prose.\nMore prose.']) {
    const empty = buildOutline(source);
    assert.deepEqual(empty.headings, []);
    assert.equal(empty.markdown, '');
    assert.deepEqual(empty.warnings, []);
    assert.deepEqual(empty.stats, { headings: 0, h1: 0, duplicates: 0, jumps: 0, minLevel: 0, maxLevel: 0 });
  }
});

test('CRLF and CR line endings normalize to LF for parsing and line numbers', () => {
  const crlf = buildOutline('# A\r\n## B\rC\r\n```\r\n# Hidden\r\n```\r\n# D');
  assert.deepEqual(crlf.headings.map((heading) => [heading.text, heading.line]), [['A', 1], ['B', 2], ['D', 7]]);
});

test('input limits accept the documented maximum and reject larger input', () => {
  assert.equal(OUTLINE_MAX_CHARS, 200000);
  assert.equal(OUTLINE_MAX_LINES, 5000);
  const atCharLimit = buildOutline('a'.repeat(OUTLINE_MAX_CHARS));
  assert.equal(atCharLimit.stats.headings, 0);
  assert.throws(() => buildOutline('a'.repeat(OUTLINE_MAX_CHARS + 1)), /200,000/);
  const maxLines = Array(OUTLINE_MAX_LINES).fill('line').join('\n');
  assert.equal(buildOutline(maxLines).stats.headings, 0);
  assert.equal(buildOutline(`${maxLines}\n`).stats.headings, 0);
  assert.throws(() => buildOutline(`${maxLines}\nextra`), /5,000/);
  assert.equal(buildOutline('\n'.repeat(OUTLINE_MAX_LINES)).stats.headings, 0);
  assert.throws(() => buildOutline('\n'.repeat(OUTLINE_MAX_LINES + 1)), /5,000/);
  assert.equal(buildOutline(`${'a'.repeat(OUTLINE_MAX_CHARS - 1)}\r\n`).stats.headings, 0);
  assert.equal(buildOutline('😀'.repeat(OUTLINE_MAX_CHARS)).stats.headings, 0);
  assert.throws(() => buildOutline('😀'.repeat(OUTLINE_MAX_CHARS + 1)), /200,000/);
  assert.equal(buildOutline(Array(OUTLINE_MAX_LINES).fill('# H').join('\r\n')).stats.headings, 5000);
  const thousands = buildOutline(Array(OUTLINE_MAX_LINES).fill('# H').join('\n'));
  assert.equal(thousands.headings.at(-1).slug, 'h-4999');
  assert.equal(thousands.markdown.split('\n').length, 5000);
});

test('non-string input is rejected', () => {
  for (const value of [null, undefined, 42, ['# A']]) assert.throws(() => buildOutline(value), TypeError);
  assert.equal(slugify(123), '123');
});

test('the bundled example shows duplicates, a level jump, fences and one note', () => {
  const example = buildOutline(OUTLINE_EXAMPLE);
  assert.equal(example.markdown, [
    '- [Harbor Survey](#harbor-survey)',
    '  - [Equipment](#equipment)',
    '  - [Reading the Tide](#reading-the-tide)',
    '    - [Morning](#morning)',
    '    - [Evening](#evening)',
    '  - [Reading the Tide](#reading-the-tide-1)',
    '  - [Equipment](#equipment-1)',
    '    - [Notes on visibility](#notes-on-visibility)',
    '  - [Summary](#summary)',
  ].join('\n'));
  assert.equal(example.stats.headings, 9);
  assert.equal(example.stats.duplicates, 2);
  assert.equal(example.stats.jumps, 1);
  assert.deepEqual(example.headings.filter((heading) => heading.duplicate).map((heading) => heading.slug), ['reading-the-tide-1', 'equipment-1']);
  assert.deepEqual(example.warnings, [{ kind: 'jump', line: 26, from: 2, to: 4, message: 'Line 26: H2 to H4 skips H3.' }]);
  assert.ok(!example.markdown.includes('Inside a'));
});
