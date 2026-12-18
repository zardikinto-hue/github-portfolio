export default async function scopepadBrowser(page, { check, wait }) {
  async function selectInput(selector) {
    await page.$eval(selector, (node) => { node.focus(); node.select(); });
  }

  check(await page.$('#matrix-table-wrap'), 'scopepad-matrix-missing');
  check(await page.$('#load-example'), 'scopepad-example-control-missing');
  check(await page.$('#export-markdown') && await page.$('#export-json'), 'scopepad-export-controls-missing');

  await page.click('#load-example');
  await wait(page, () => document.querySelector('#matrix-status')?.textContent.includes('All scores are complete'));
  check(await page.$eval('#ranking-list', (node) => node.textContent.includes('Lumen Desk')), 'scopepad-example-ranking');
  check(await page.$$eval('[data-role="score"]', (nodes) => nodes.length === 15), 'scopepad-example-score-count');

  const firstWeight = '[data-role="criterion-weight"]';
  await selectInput(firstWeight);
  await page.keyboard.type('40');
  await wait(page, () => document.querySelector('#weight-total')?.textContent === '115');
  check(await page.$eval(firstWeight, (node) => node.getAttribute('aria-invalid') === 'false'), 'scopepad-valid-weight');

  const firstScore = '[data-role="score"]';
  const initialResult = await page.$eval('tbody tr:first-child .result-cell', (node) => node.textContent);
  await selectInput(firstScore);
  await page.keyboard.type('0');
  await wait(page, (selector) => document.querySelector(selector)?.value === '0', firstScore);
  check(await page.$eval('#ranking-list', (node) => node.textContent.includes('Lumen Desk')), 'scopepad-score-edit');
  check(await page.$eval('tbody tr:first-child .result-cell', (node, previous) => node.textContent !== previous, initialResult), 'scopepad-score-recalculates');

  await selectInput(firstScore);
  await page.keyboard.press('Backspace');
  await wait(page, () => document.querySelector('#matrix-status')?.textContent.includes('incomplete'));
  check(await page.$eval('#ranking-list', (node) => node.textContent.includes('Incomplete')), 'scopepad-missing-score');

  await selectInput(firstScore);
  await page.keyboard.type('9');
  await wait(page, (selector) => document.querySelector(selector)?.getAttribute('aria-invalid') === 'true', firstScore);
  check(await page.$eval('#matrix-status', (node) => node.textContent.includes('0 to 5')), 'scopepad-invalid-score');
  await selectInput(firstScore);
  await page.keyboard.type('4');

  const beforeOptions = await page.$$eval('tbody tr', (rows) => rows.length);
  await page.click('#add-option');
  check(await page.$$eval('tbody tr', (rows) => rows.length === 4), 'scopepad-add-option');
  check(await page.$$eval('[data-role="option-name"]', (nodes) => document.activeElement === nodes.at(-1)), 'scopepad-add-option-focus');
  const addedOption = await page.$eval('tbody tr:last-child [data-action="remove-option"]', (node) => node.dataset.id);
  await page.click(`button[data-action="remove-option"][data-id="${addedOption}"]`);
  check(await page.$$eval('tbody tr', (rows, count) => rows.length === count, beforeOptions), 'scopepad-remove-option');

  const beforeCriteria = await page.$$eval('[data-role="criterion-name"]', (nodes) => nodes.length);
  await page.click('#add-criterion');
  check(await page.$$eval('[data-role="criterion-name"]', (nodes, count) => nodes.length === count + 1, beforeCriteria), 'scopepad-add-criterion');
  check(await page.$$eval('[data-role="criterion-name"]', (nodes) => document.activeElement === nodes.at(-1)), 'scopepad-add-criterion-focus');
  const addedCriterion = await page.$$eval('thead [data-action="remove-criterion"]', (nodes) => nodes.at(-1).dataset.id);
  await page.click(`button[data-action="remove-criterion"][data-id="${addedCriterion}"]`);
  check(await page.$$eval('[data-role="criterion-name"]', (nodes, count) => nodes.length === count, beforeCriteria), 'scopepad-remove-criterion');

  await page.click('#export-markdown');
  check(await page.$eval('#scopepad-status', (node) => node.textContent.includes('Markdown export')), 'scopepad-markdown-export');
  await page.click('#export-json');
  check(await page.$eval('#scopepad-status', (node) => node.textContent.includes('JSON export')), 'scopepad-json-export');

  await page.click('#clear-matrix');
  check(await page.$eval('#scopepad-status', (node) => node.textContent.includes('Matrix cleared')), 'scopepad-clear');
}
