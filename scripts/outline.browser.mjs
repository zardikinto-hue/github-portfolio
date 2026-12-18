const EXAMPLE_TOC = [
  '- [Harbor Survey](#harbor-survey)',
  '  - [Equipment](#equipment)',
  '  - [Reading the Tide](#reading-the-tide)',
  '    - [Morning](#morning)',
  '    - [Evening](#evening)',
  '  - [Reading the Tide](#reading-the-tide-1)',
  '  - [Equipment](#equipment-1)',
  '    - [Notes on visibility](#notes-on-visibility)',
  '  - [Summary](#summary)',
].join('\n');

const WARNINGS_TOC = [
  '- [First Title](#first-title)',
  '- [Second Title](#second-title)',
  '  - [Section](#section)',
  '    - [Deep](#deep)',
  '      - [Jump](#jump)',
  '  - [Section](#section-1)',
].join('\n');

const UNICODE_TOC = [
  '- [Café ☕ Guide](#café--guide)',
  '  - [Повтор](#повтор)',
  '  - [Повтор](#повтор-1)',
  '- [C#](#c)',
].join('\n');

export default async function outlineBrowser(page, { check, wait }) {
  const waitStatus = (expected) => wait(
    page,
    (selector, value) => document.querySelector(selector)?.textContent === value,
    '#outline-status',
    expected,
  );
  const expectText = async (selector, expected, label) => {
    check(await page.$eval(selector, (node, value) => node.textContent === value, expected), label);
  };
  const expectAttr = async (selector, name, expected, label) => {
    check(await page.$eval(selector, (node, key, value) => node.getAttribute(key) === value, name, expected), label);
  };
  const expectDisabled = async (selector, expected, label) => {
    check(await page.$eval(selector, (node, value) => node.disabled === value, expected), label);
  };
  const replaceSource = async (text) => {
    await page.click('#markdown-input');
    await page.keyboard.down('Control');
    await page.keyboard.press('A');
    await page.keyboard.up('Control');
    await page.keyboard.sendCharacter(text);
  };

  check(await page.$eval('#page-title', (node) => node.textContent === 'Outline'), 'outline-title');
  check(await page.$eval('html', (node) => node.lang === 'en'), 'outline-lang');
  check(await page.$eval('link[rel="icon"]', (node) => node.getAttribute('href') === 'favicon.svg'), 'outline-favicon');
  check(await page.$eval('meta[name="description"]', (node) => (node.content || '').length > 40), 'outline-description');
  check(await page.$eval('header nav', (node) => [...node.querySelectorAll('a')].map((link) => link.getAttribute('href')).join(',') === 'index.html,tools.html,tools-ru.html'), 'outline-local-nav');
  await waitStatus('Paste Markdown to build an outline.');
  await expectText('#toc-meta', 'No headings', 'outline-initial-meta');
  check(await page.$eval('#toc-output', (node) => node.hidden && node.textContent === ''), 'outline-initial-output-empty');
  check(await page.$eval('#toc-empty', (node) => !node.hidden && node.textContent.includes('table of contents')), 'outline-initial-empty-note');
  await expectDisabled('#copy-toc', true, 'outline-initial-copy-disabled');
  await expectDisabled('#download-toc', true, 'outline-initial-download-disabled');
  check(await page.$eval('#outline-notices', (node) => node.hidden), 'outline-initial-notices-hidden');

  await page.click('#load-example');
  await waitStatus('9 headings outlined. 1 note to review.');
  await expectAttr('#outline-status', 'data-state', 'warning', 'outline-example-status-state');
  await expectText('#toc-output', EXAMPLE_TOC, 'outline-example-toc');
  await expectText('#toc-meta', '9 headings, 2 duplicates', 'outline-example-meta');
  await expectText('#structure-meta', 'Levels H1-H4', 'outline-example-levels');
  check(await page.$eval('#toc-output', (node) => !node.hidden), 'outline-example-output-visible');
  check(await page.$eval('#toc-empty', (node) => node.hidden), 'outline-example-empty-hidden');
  check(await page.$$eval('#notices-list li', (nodes) => nodes.length === 1 && nodes[0].dataset.kind === 'jump' && nodes[0].textContent === 'Line 26: H2 to H4 skips H3.'), 'outline-example-jump-note');
  check(await page.$$eval('#structure-list .structure-row', (nodes) => nodes.length === 9), 'outline-example-row-count');
  check(await page.$$eval('#structure-list .structure-row[data-duplicate="true"]', (nodes) => nodes.length === 2 && nodes.map((node) => node.dataset.slug).join(',') === 'reading-the-tide-1,equipment-1'), 'outline-example-duplicates');
  check(await page.$eval('#structure-list .structure-row[data-jump="true"]', (node) => node.dataset.level === '4' && node.dataset.slug === 'notes-on-visibility' && node.textContent.includes('level jump') && node.textContent.includes('Notes on visibility') && node.textContent.includes('#notes-on-visibility')), 'outline-example-jump-row');
  check(await page.$eval('#structure-list .structure-row[data-slug="equipment-1"] .row-text', (node) => node.textContent === 'Equipment'), 'outline-example-trailer-hash-stripped');
  check(await page.$eval('#structure-list .structure-row[data-slug="harbor-survey"]', (node) => node.dataset.depth === '0' && node.dataset.line === '3'), 'outline-example-depth-and-line');
  check(await page.$eval('#structure-list .structure-row[data-slug="morning"]', (node) => node.dataset.depth === '2'), 'outline-example-nested-depth');
  await expectDisabled('#copy-toc', false, 'outline-example-copy-enabled');
  await expectDisabled('#download-toc', false, 'outline-example-download-enabled');

  await replaceSource(['# First Title', 'Preamble text is skipped.', '# Second Title', '## Section', '### Deep', '##### Jump', '## Section'].join('\n'));
  await waitStatus('6 headings outlined. 2 notes to review.');
  await expectAttr('#outline-status', 'data-state', 'warning', 'outline-typed-status-state');
  await expectText('#toc-output', WARNINGS_TOC, 'outline-typed-toc');
  await expectText('#toc-meta', '6 headings, 1 duplicate', 'outline-typed-meta');
  await expectText('#structure-meta', 'Levels H1-H5', 'outline-typed-levels');
  check(await page.$$eval('#notices-list li', (nodes) => nodes.length === 2 && nodes[0].dataset.kind === 'h1' && nodes[1].dataset.kind === 'jump'), 'outline-typed-note-kinds');
  await expectText('#notices-list li:first-child', '2 H1 headings found. Most documents keep a single top-level title.', 'outline-typed-h1-note');
  await expectText('#notices-list li:last-child', 'Line 6: H3 to H5 skips H4.', 'outline-typed-jump-note');
  check(await page.$eval('#structure-list .structure-row[data-slug="section-1"]', (node) => node.dataset.duplicate === 'true' && node.dataset.jump === undefined), 'outline-typed-duplicate-row');

  await replaceSource([
    '## Café ☕ Guide ##',
    '```text',
    '# hidden inside backticks',
    '```',
    '~~~',
    '# hidden inside tildes',
    '~~~',
    '### Повтор',
    '### Повтор',
    '## C#',
  ].join('\n'));
  await waitStatus('4 headings outlined.');
  await expectAttr('#outline-status', 'data-state', 'ready', 'outline-unicode-status-state');
  await expectText('#toc-output', UNICODE_TOC, 'outline-unicode-toc');
  await expectText('#toc-meta', '4 headings, 1 duplicate', 'outline-unicode-meta');
  await expectText('#structure-meta', 'Levels H2-H3', 'outline-unicode-levels');
  check(await page.$$eval('#structure-list .structure-row', (nodes) => nodes.length === 4 && nodes.map((node) => node.dataset.slug).join(',') === 'café--guide,повтор,повтор-1,c'), 'outline-unicode-slugs');
  check(await page.$eval('#structure-list .structure-row[data-duplicate="true"]', (node) => node.dataset.slug === 'повтор-1' && node.querySelector('.row-badge')?.textContent === 'duplicate'), 'outline-unicode-duplicate-row');
  check(await page.$$eval('#structure-list .structure-row[data-jump="true"]', (nodes) => nodes.length === 0), 'outline-unicode-no-jumps');
  check(await page.$eval('#outline-notices', (node) => node.hidden), 'outline-fences-no-notes');

  await page.evaluate(() => {
    window.__outlineCopied = null;
    window.__outlineDownloads = [];
    window.__outlineDownloadNames = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value) => { window.__outlineCopied = value; } },
    });
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      window.__outlineDownloads.push(blob);
      return create(blob);
    };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function captureDownload() {
      if (this.download) {
        window.__outlineDownloadNames.push(this.download);
        return;
      }
      return click.call(this);
    };
  });
  await page.click('#copy-toc');
  await waitStatus('Table of contents copied as Markdown.');
  await expectAttr('#outline-status', 'data-state', 'ready', 'outline-copy-status-state');
  check(await page.evaluate((expected) => window.__outlineCopied === expected, UNICODE_TOC), 'outline-copy-exact-markdown');

  await page.click('#download-toc');
  await waitStatus('Markdown download prepared: table-of-contents.md.');
  check(await page.evaluate(async (expected) => {
    const blob = window.__outlineDownloads[0];
    return window.__outlineDownloads.length === 1 &&
      window.__outlineDownloadNames[0] === 'table-of-contents.md' &&
      blob.type.startsWith('text/markdown') &&
      await blob.text() === expected;
  }, UNICODE_TOC), 'outline-download-exact-markdown');
  await expectDisabled('#copy-toc', false, 'outline-download-keeps-copy-enabled');
  await expectDisabled('#download-toc', false, 'outline-download-keeps-download-enabled');

  await replaceSource('## <img src=x onerror=alert(1)>');
  await waitStatus('1 heading outlined.');
  await expectText('#toc-output', '- [\\<img src=x onerror=alert(1)\\>](#img-srcx-onerroralert1)', 'outline-html-escaped-in-markdown');
  check(await page.$eval('#structure-list .row-text', (node) => node.textContent === '<img src=x onerror=alert(1)>' && node.children.length === 0), 'outline-html-literal-in-structure');
  check(await page.$$eval('main img', (nodes) => nodes.length === 0), 'outline-no-html-elements-created');
  check(await page.$$eval('#outline-notices', (nodes) => nodes.every((node) => node.hidden)), 'outline-html-no-notes');

  await replaceSource('a'.repeat(200001));
  await waitStatus('Markdown is too long. Use at most 200,000 characters.');
  await expectAttr('#outline-status', 'data-state', 'error', 'outline-limit-status-state');
  await expectAttr('#markdown-input', 'aria-invalid', 'true', 'outline-limit-aria-invalid');
  await expectText('#toc-meta', 'No outline', 'outline-limit-meta');
  await expectText('#toc-empty', 'Input is over the limit, so there is no outline to show.', 'outline-limit-empty-note');
  await expectText('#structure-empty', 'Heading structure is unavailable until the input fits the limit.', 'outline-limit-structure-note');
  check(await page.$eval('#toc-output', (node) => node.hidden && node.textContent === ''), 'outline-limit-clears-output');
  check(await page.$$eval('#structure-list .structure-row', (nodes) => nodes.length === 0), 'outline-limit-clears-structure');
  check(await page.$$eval('#notices-list li', (nodes) => nodes.length === 0) && await page.$eval('#outline-notices', (node) => node.hidden), 'outline-limit-clears-notices');
  await expectDisabled('#copy-toc', true, 'outline-limit-copy-disabled');
  await expectDisabled('#download-toc', true, 'outline-limit-download-disabled');
  await expectText('#export-note', 'Exports unlock when there is at least one heading.', 'outline-limit-export-note');

  await replaceSource('Just a paragraph.\nStill no heading.');
  await waitStatus('No headings found. Start a line with # followed by a space.');
  await expectAttr('#outline-status', 'data-state', 'empty', 'outline-prose-status-state');
  check(await page.$eval('#markdown-input', (node) => node.getAttribute('aria-invalid') === null), 'outline-prose-not-invalid');
  await expectText('#toc-empty', 'No headings found. Start a line with # followed by a space.', 'outline-prose-empty-note');
  await expectText('#structure-empty', 'No headings found in this Markdown.', 'outline-prose-structure-empty');
  await expectText('#toc-meta', 'No headings', 'outline-prose-meta');
  check(await page.$eval('#toc-output', (node) => node.hidden && node.textContent === ''), 'outline-prose-output-hidden');
  check(await page.$eval('#outline-notices', (node) => node.hidden), 'outline-prose-notices-hidden');
  await expectDisabled('#copy-toc', true, 'outline-prose-copy-disabled');
  await expectDisabled('#download-toc', true, 'outline-prose-download-disabled');

  await page.click('#clear-input');
  await waitStatus('Paste Markdown to build an outline.');
  await expectAttr('#outline-status', 'data-state', 'empty', 'outline-clear-status-state');
  check(await page.$eval('#markdown-input', (node) => node.value === '' && node === document.activeElement), 'outline-clear-empties-and-focuses');
  await expectText('#toc-empty', 'Paste Markdown with headings to build a table of contents.', 'outline-clear-empty-note');
  await expectText('#structure-empty', 'Headings appear here with their level, text and anchor.', 'outline-clear-structure-note');
  await expectDisabled('#copy-toc', true, 'outline-clear-copy-disabled');
  await expectDisabled('#download-toc', true, 'outline-clear-download-disabled');

  const longTitle = 'LongUnbrokenHeading'.repeat(8);
  const longSlug = 'longunbrokenheading'.repeat(8);
  await replaceSource(`## ${longTitle}\n### next`);
  await waitStatus('2 headings outlined.');
  await expectText('#toc-output', `- [${longTitle}](#${longSlug})\n  - [next](#next)`, 'outline-long-heading-toc');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1), 'outline-long-heading-no-page-overflow');
  check(await page.$$eval('main button', (nodes) => nodes.every((node) => {
    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.left >= -1 && rect.right <= innerWidth + 1;
  })), 'outline-buttons-within-viewport');
  check(await page.$$eval('#structure-list .structure-row', (nodes) => nodes.every((node) => {
    const row = node.getBoundingClientRect();
    const list = node.parentElement.getBoundingClientRect();
    return row.left >= list.left - 1 && row.right <= list.right + 1;
  })), 'outline-long-heading-rows-fit');

  await page.click('#load-example');
  await waitStatus('9 headings outlined. 1 note to review.');
  await expectText('#toc-output', EXAMPLE_TOC, 'outline-example-restored');
  check(await page.$eval('#markdown-input', (node) => node.getAttribute('aria-invalid') === null), 'outline-example-clears-invalid');
}
