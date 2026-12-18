import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { CODEPOINT_EXAMPLE, inspectText } = require('../codepoint.js');
const example = inspectText(CODEPOINT_EXAMPLE);
const invalidText = 'A\uD800B\uDC00';
const invalid = inspectText(invalidText);

const text = (page, selector) => page.$eval(selector, (node) => node.textContent);
const value = (page, selector) => page.$eval(selector, (node) => node.value);
const disabled = (page, selector) => page.$eval(selector, (node) => node.disabled);

export default async function codepoint(page, { check, wait }) {
  check(await text(page, '#page-title') === 'Codepoint', 'codepoint-title');
  check(await page.$eval('html', (node) => node.lang) === 'en', 'codepoint-language');
  check(await value(page, '#text-input') === CODEPOINT_EXAMPLE, 'codepoint-example-input');
  check(await text(page, '#metric-codepoints') === '25', 'codepoint-example-codepoints');
  check(await text(page, '#metric-utf16') === '26', 'codepoint-example-utf16');
  check(await text(page, '#metric-utf8') === '36', 'codepoint-example-utf8');
  check(await text(page, '#metric-status') === 'Valid Unicode', 'codepoint-example-valid');
  check(await text(page, '#input-counter') === '26 / 5,000 code units', 'codepoint-example-counter');
  check(await page.$eval('#format-select', (node) => node.value) === 'utf8', 'codepoint-default-format');
  check(await value(page, '#output-text') === example.encodings.utf8, 'codepoint-example-utf8-output');
  check(await text(page, '#output-format-label') === 'UTF-8 hex bytes', 'codepoint-example-output-label');
  check(await text(page, '#output-size') === `${[...example.encodings.utf8].length} output code points`, 'codepoint-example-output-size');
  check(!(await disabled(page, '#output-text')) && !(await disabled(page, '#copy-output')) && !(await disabled(page, '#download-output')), 'codepoint-example-exports-enabled');
  check(await page.$eval('#unicode-alert', (node) => node.hidden && node.textContent === ''), 'codepoint-example-alert-hidden');
  check(await page.$$eval('#codepoint-rows tr', (rows) => rows.length) === 25, 'codepoint-example-table-rows');
  check(await text(page, '#table-note') === 'Showing all 25 code points.', 'codepoint-example-table-note');
  check(await page.$$eval('#codepoint-rows .cp-row-unpaired', (rows) => rows.length) === 0, 'codepoint-example-no-unpaired');
  check(await page.$eval('#codepoint-rows tr:nth-child(13)', (row) => [...row.cells].map((cell) => cell.textContent).join('|')) === '12|🌍|U+1F30D|f0 9f 8c 8d|D83C DF0D', 'codepoint-example-emoji-row');
  check(await page.$eval('#codepoint-rows tr:nth-child(14)', (row) => [...row.cells].map((cell) => cell.textContent).join('|')) === '13|␊|U+000A|0a|000A', 'codepoint-example-newline-row');
  check(await page.$eval('#codepoint-rows tr:nth-child(7)', (row) => [...row.cells].map((cell) => cell.textContent).join('|')) === '6|␠|U+0020|20|0020', 'codepoint-example-space-row');

  const formats = [['base64', 'Base64'], ['url', 'URL percent-encoding'], ['json', 'JSON escaped string'], ['points', 'Code point list (TSV)']];
  for (const [format, label] of formats) {
    await page.select('#format-select', format);
    const expected = example.encodings[format];
    await wait(page, (want, wantLabel) => {
      const output = document.querySelector('#output-text');
      return output.value === want && !output.disabled && document.querySelector('#output-format-label').textContent === wantLabel;
    }, expected, label);
    check(await value(page, '#output-text') === expected, `codepoint-${format}-exact`);
    check(await text(page, '#output-format-label') === label, `codepoint-${format}-label`);
    check(await text(page, '#output-size') === `${[...expected].length} output code points`, `codepoint-${format}-size`);
    check(await page.$eval('#format-select', (node) => node.options[node.selectedIndex].textContent) === label, `codepoint-${format}-selected`);
    if (format === 'url') check(await page.$eval('#format-hint', (node) => node.textContent.includes('encodeURIComponent')), 'codepoint-url-hint');
    if (format === 'points') check(await page.$eval('#format-hint', (node) => node.textContent.includes('Tab-separated')), 'codepoint-points-hint');
  }
  await page.select('#format-select', 'utf8');
  await wait(page, (expected) => document.querySelector('#output-text').value === expected && document.querySelector('#output-format-label').textContent === 'UTF-8 hex bytes', example.encodings.utf8);
  check(await page.$eval('#format-hint', (node) => node.textContent.includes('Lowercase hex byte pairs')), 'codepoint-utf8-hint');

  const stubReady = await page.evaluate(() => {
    window.__codepointCopied = null;
    const clipboard = { writeText: (content) => { window.__codepointCopied = content; return Promise.resolve(); } };
    try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard }); } catch { /* fall back to the prototype below */ }
    if (navigator.clipboard !== clipboard) Object.defineProperty(Object.getPrototypeOf(navigator), 'clipboard', { configurable: true, get: () => clipboard });
    return navigator.clipboard === clipboard;
  });
  check(stubReady === true, 'codepoint-copy-stub');
  await page.click('#copy-output');
  await wait(page, (expected) => window.__codepointCopied === expected && document.querySelector('#codepoint-status').textContent === 'UTF-8 hex bytes copied to the clipboard.', example.encodings.utf8);
  check(await text(page, '#codepoint-status') === 'UTF-8 hex bytes copied to the clipboard.', 'codepoint-copy-status');

  await page.evaluate(() => {
    window.__codepointDownloads = [];
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      window.__codepointDownloads.push({ url, blob });
      return url;
    };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (!this.download) return click.call(this);
      const file = window.__codepointDownloads.find((entry) => entry.url === this.href);
      if (file) file.name = this.download;
    };
  });
  for (const [format, name, type] of [
    ['utf8', 'codepoint-utf8.txt', 'text/plain'],
    ['base64', 'codepoint-base64.txt', 'text/plain'],
    ['url', 'codepoint-url.txt', 'text/plain'],
    ['json', 'codepoint.json', 'application/json'],
    ['points', 'codepoint-points.tsv', 'text/tab-separated-values'],
  ]) {
    await page.select('#format-select', format);
    await page.click('#download-output');
    const downloaded = await page.evaluate(async () => {
      const entry = window.__codepointDownloads.at(-1);
      return { name: entry.name, type: entry.blob.type, text: await entry.blob.text() };
    });
    check(downloaded.name === name && downloaded.type === `${type};charset=utf-8` && downloaded.text === example.encodings[format], `codepoint-${format}-download`);
  }
  await page.select('#format-select', 'utf8');

  await page.evaluate(() => {
    navigator.clipboard.writeText = () => new Promise((resolve) => { window.__codepointResolveCopy = resolve; });
  });
  await page.click('#copy-output');
  await page.select('#format-select', 'json');
  await page.evaluate(async () => { window.__codepointResolveCopy(); await Promise.resolve(); });
  check(await text(page, '#codepoint-status') === 'JSON escaped string output ready.', 'codepoint-copy-format-stale-status');
  await page.click('#copy-output');
  await page.click('#clear-text');
  await page.evaluate(async () => { window.__codepointResolveCopy(); await Promise.resolve(); });
  check(await text(page, '#codepoint-status') === 'Text cleared. Enter or paste text to inspect.', 'codepoint-copy-clear-stale-status');
  await page.click('#load-example');
  await page.select('#format-select', 'utf8');

  await page.$eval('#text-input', (node) => { node.focus(); node.select(); });
  await page.keyboard.press('Backspace');
  await wait(page, () => document.querySelector('#text-input').value === '' && document.querySelector('#output-text').disabled && document.querySelector('#metric-status').textContent === 'No text');
  await page.$eval('#text-input', (node) => { node.focus(); });
  await page.keyboard.sendCharacter('A😀е');
  await wait(page, () => document.querySelector('#text-input').value === 'A😀е' && document.querySelector('#output-text').value === '41 f0 9f 98 80 d0 b5');
  check(await text(page, '#metric-codepoints') === '3', 'codepoint-typed-codepoints');
  check(await text(page, '#metric-utf16') === '4', 'codepoint-typed-utf16');
  check(await text(page, '#metric-utf8') === '7', 'codepoint-typed-utf8');
  check(await text(page, '#metric-status') === 'Valid Unicode', 'codepoint-typed-valid');
  check(await value(page, '#output-text') === '41 f0 9f 98 80 d0 b5', 'codepoint-typed-utf8-output');
  check(!(await disabled(page, '#copy-output')) && !(await disabled(page, '#download-output')), 'codepoint-typed-exports-enabled');
  const typedRows = await page.$$eval('#codepoint-rows tr', (rows) => rows.map((row) => [...row.cells].map((cell) => cell.textContent).join('|')));
  check(typedRows.join('\n') === ['0|A|U+0041|41|0041', '1|😀|U+1F600|f0 9f 98 80|D83D DE00', '2|е|U+0435|d0 b5|0435'].join('\n'), 'codepoint-typed-table');
  check(await text(page, '#table-note') === 'Showing all 3 code points.', 'codepoint-typed-table-note');
  check(await page.$eval('#unicode-alert', (node) => node.hidden), 'codepoint-typed-alert-hidden');

  await page.evaluate((content) => {
    const input = document.querySelector('#text-input');
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(input, content);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, invalidText);
  await wait(page, () => !document.querySelector('#unicode-alert').hidden && document.querySelector('#output-text').disabled && document.querySelector('#metric-status').textContent === 'Unpaired surrogate');
  check(await value(page, '#text-input') === invalidText, 'codepoint-unpaired-input-preserved');
  check(await text(page, '#unicode-alert') === invalid.error, 'codepoint-unpaired-alert');
  check(await page.$eval('#unicode-alert', (node, expected) => node.textContent.includes('code point #1 (UTF-16 index 1, U+D800)') && node.textContent.includes('code point #3 (UTF-16 index 3, U+DC00)') && node.textContent.includes('U+FFFD'), invalid.error), 'codepoint-unpaired-alert-indices');
  check(await text(page, '#metric-codepoints') === '4', 'codepoint-unpaired-codepoints');
  check(await text(page, '#metric-utf16') === '4', 'codepoint-unpaired-utf16');
  check(await text(page, '#metric-utf8') === '—', 'codepoint-unpaired-utf8-unavailable');
  check(await text(page, '#metric-status') === 'Unpaired surrogate', 'codepoint-unpaired-status-metric');
  check(await text(page, '#codepoint-status') === 'Unpaired surrogate found. Encoded outputs are disabled; read the Unicode alert for the affected indices.', 'codepoint-unpaired-status');
  check(await text(page, '#input-counter') === '4 / 5,000 code units', 'codepoint-unpaired-counter');
  check(await page.$eval('#text-input', (node) => node.getAttribute('aria-invalid') === 'true'), 'codepoint-unpaired-aria-invalid');
  check(await value(page, '#output-text') === '' && await disabled(page, '#output-text'), 'codepoint-unpaired-output-disabled');
  check(await text(page, '#output-size') === 'No output', 'codepoint-unpaired-output-size');
  check(await disabled(page, '#copy-output') && await disabled(page, '#download-output'), 'codepoint-unpaired-exports-disabled');
  const unpairedRows = await page.$$eval('#codepoint-rows tr', (rows) => rows.map((row) => [row.cells[0].textContent, row.cells[1].textContent, row.cells[2].querySelector('.cp-uplus')?.textContent, row.cells[2].querySelector('.cp-flag')?.textContent ?? null, row.cells[3].textContent, row.cells[4].textContent, row.classList.contains('cp-row-unpaired')]));
  check(JSON.stringify(unpairedRows) === JSON.stringify([
    ['0', 'A', 'U+0041', null, '41', '0041', false],
    ['1', '�', 'U+D800', 'unpaired high', '—', 'D800', true],
    ['2', 'B', 'U+0042', null, '42', '0042', false],
    ['3', '�', 'U+DC00', 'unpaired low', '—', 'DC00', true],
  ]), 'codepoint-unpaired-table-rows');
  check(await text(page, '#table-note') === 'Showing the first 4 of 4 entries; unpaired rows are marked.', 'codepoint-unpaired-table-note');
  check(await page.$$eval('#codepoint-rows .cp-row-unpaired', (rows) => rows.length) === 2, 'codepoint-unpaired-row-count');

  await page.select('#format-select', 'base64');
  check(await page.$eval('#format-select', (node) => node.value) === 'base64', 'codepoint-invalid-format-change');
  check(await text(page, '#output-format-label') === 'Base64', 'codepoint-invalid-format-label');
  check(await page.$eval('#format-hint', (node) => node.textContent.includes('RFC 4648')), 'codepoint-invalid-format-hint');
  check(await value(page, '#output-text') === '' && await disabled(page, '#output-text'), 'codepoint-invalid-output-stays-disabled');
  check(await disabled(page, '#copy-output') && await disabled(page, '#download-output'), 'codepoint-invalid-exports-stay-disabled');
  check(await page.$$eval('#codepoint-rows tr', (rows) => rows.length) === 4, 'codepoint-invalid-rows-stay-visible');
  check(await text(page, '#codepoint-status') === 'Unpaired surrogate found. Encoded outputs are disabled; read the Unicode alert for the affected indices.', 'codepoint-invalid-format-status');
  await page.select('#format-select', 'utf8');
  check(await value(page, '#output-text') === '' && await disabled(page, '#output-text'), 'codepoint-invalid-utf8-stays-disabled');

  await page.evaluate(() => {
    const input = document.querySelector('#text-input');
    input.value = '😀'.repeat(201);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  check(await page.$$eval('#codepoint-rows tr', (rows) => rows.length) === 200, 'codepoint-table-limit');
  check(await text(page, '#table-note') === 'Showing the first 200 of 201 code points. 1 more are not listed here.', 'codepoint-table-truncated-note');
  await page.select('#format-select', 'json');
  check(await text(page, '#output-size') === '203 output code points', 'codepoint-emoji-output-count');
  check(await value(page, '#output-text') === JSON.stringify('😀'.repeat(201)), 'codepoint-truncated-table-full-output');
  await page.select('#format-select', 'utf8');

  const overText = 'a'.repeat(5001);
  await page.evaluate((content) => {
    const input = document.querySelector('#text-input');
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(input, content);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, overText);
  await wait(page, () => document.querySelector('#metric-status').textContent === 'Over limit' && !document.querySelector('#unicode-alert').hidden);
  check(await page.$eval('#text-input', (node) => node.value.length) === 5001, 'codepoint-over-input-kept');
  check(await text(page, '#codepoint-status') === 'Over the 5,000 code-unit limit. Shorten the text to inspect it.', 'codepoint-over-status');
  check(await text(page, '#unicode-alert') === 'Text has 5,001 UTF-16 code units; the limit is 5,000. Shorten the text to inspect it.', 'codepoint-over-alert');
  check(await text(page, '#input-counter') === '5,001 / 5,000 code units', 'codepoint-over-counter');
  check(await page.$eval('#input-counter', (node) => node.classList.contains('is-over')), 'codepoint-over-counter-class');
  check(await text(page, '#metric-codepoints') === '—' && await text(page, '#metric-utf16') === '5,001' && await text(page, '#metric-utf8') === '—', 'codepoint-over-metrics');
  check(await page.$eval('#text-input', (node) => node.getAttribute('aria-invalid') === 'true'), 'codepoint-over-aria-invalid');
  check(await value(page, '#output-text') === '' && await disabled(page, '#output-text') && await disabled(page, '#copy-output') && await disabled(page, '#download-output'), 'codepoint-over-exports-disabled');
  check(await text(page, '#output-size') === 'No output', 'codepoint-over-output-size');
  check(await page.$$eval('#codepoint-rows tr', (rows) => rows.length) === 0, 'codepoint-over-rows-cleared');
  check(await page.$eval('#table-wrap', (node) => node.hidden) && await page.$eval('#table-empty', (node) => !node.hidden && node.textContent.includes('over the limit')), 'codepoint-over-table-empty');

  await page.click('#clear-text');
  await wait(page, () => document.querySelector('#text-input').value === '' && document.querySelector('#metric-status').textContent === 'No text');
  check(await text(page, '#codepoint-status') === 'Text cleared. Enter or paste text to inspect.', 'codepoint-clear-status');
  check(await text(page, '#input-counter') === '0 / 5,000 code units' && await page.$eval('#input-counter', (node) => !node.classList.contains('is-over')), 'codepoint-clear-counter');
  check(await text(page, '#metric-codepoints') === '0' && await text(page, '#metric-utf16') === '0' && await text(page, '#metric-utf8') === '0', 'codepoint-clear-metrics');
  check(await value(page, '#output-text') === '' && await disabled(page, '#output-text') && await disabled(page, '#copy-output') && await disabled(page, '#download-output'), 'codepoint-clear-exports-disabled');
  check(await page.$eval('#unicode-alert', (node) => node.hidden && node.textContent === ''), 'codepoint-clear-alert-hidden');
  check(await page.$eval('#text-input', (node) => !node.hasAttribute('aria-invalid')), 'codepoint-clear-aria-clean');
  check(await page.$$eval('#codepoint-rows tr', (rows) => rows.length) === 0 && await page.$eval('#table-wrap', (node) => node.hidden) && await page.$eval('#table-empty', (node) => !node.hidden), 'codepoint-clear-table-empty');
  check(await page.$eval('#text-input', (node) => node === document.activeElement), 'codepoint-clear-focus-input');

  await page.click('#load-example');
  await wait(page, (expected) => document.querySelector('#text-input').value === expected && !document.querySelector('#output-text').disabled, CODEPOINT_EXAMPLE);
  check(await text(page, '#codepoint-status') === 'Example text loaded.', 'codepoint-example-restored-status');
  check(await page.$eval('#format-select', (node) => node.value) === 'utf8', 'codepoint-example-restored-format');
  check(await value(page, '#output-text') === example.encodings.utf8, 'codepoint-example-restored-output');
  check(await text(page, '#metric-codepoints') === '25' && await text(page, '#metric-utf16') === '26' && await text(page, '#metric-utf8') === '36' && await text(page, '#metric-status') === 'Valid Unicode', 'codepoint-example-restored-metrics');
  check(await text(page, '#input-counter') === '26 / 5,000 code units', 'codepoint-example-restored-counter');
  check(!(await disabled(page, '#copy-output')) && !(await disabled(page, '#download-output')), 'codepoint-example-restored-exports');
  check(await page.$eval('#unicode-alert', (node) => node.hidden && node.textContent === ''), 'codepoint-example-restored-alert');
  check(await page.$$eval('#codepoint-rows tr', (rows) => rows.length) === 25, 'codepoint-example-restored-rows');
  check(await text(page, '#table-note') === 'Showing all 25 code points.', 'codepoint-example-restored-table-note');

  await page.click('#inspect-text');
  await wait(page, (expected) => document.querySelector('#codepoint-status').textContent.startsWith('Ready: 25 code points.') && document.querySelector('#output-text').value === expected, example.encodings.utf8);
  check(await text(page, '#metric-status') === 'Valid Unicode', 'codepoint-submit-keeps-valid');
}
