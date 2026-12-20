export default async function specwiseBrowser(page, { check, wait }) {
  check(await page.$('#specwise-form'), 'specwise-form-missing');
  check(await page.$('#selector-input') && await page.$('#specificity-rows'), 'specwise-analyzer-missing');
  check(await page.$eval('#selector-input', (node) => node.getAttribute('maxlength') === '12000'), 'specwise-input-bound-missing');
  check(await page.$eval('#analysis-status', (node) => node.getAttribute('role') === 'status'), 'specwise-status-live-region-missing');

  await wait(page, () => document.querySelectorAll('#specificity-rows tr').length === 4);
  check(await page.$eval('#analysis-status', (node) => node.dataset.state === 'ready' && node.textContent.includes('4 selectors')), 'specwise-default-analysis');
  check(await page.$$eval('#specificity-rows tr', (rows) => rows.map((row) => [...row.querySelectorAll('td')].map((cell) => String(Number.parseInt(cell.textContent, 10))).join(',')), )
    .then((values) => values[0] === '0,1,0' && values[3] === '1,1,0'), 'specwise-default-tuples');
  check(await page.$eval('#winner-readout', (node) => node.textContent.includes('(1, 1, 0)')), 'specwise-winner-readout');

  await page.click('#clear-selectors');
  check(await page.$$eval('#specificity-rows tr', (rows) => rows.length === 0), 'specwise-clear-results');
  check(await page.$eval('#analysis-status', (node) => node.textContent.includes('cleared')), 'specwise-clear-status');
  check(await page.$eval('#sort-selectors', (node) => node.disabled), 'specwise-clear-sort-state');

  const input = '#selector-input';
  await page.click(input);
  await page.keyboard.type('#one');
  await page.keyboard.press('Enter');
  await page.keyboard.type('#two');
  await page.click('#specwise-form button[type="submit"]');
  await wait(page, () => document.querySelectorAll('#specificity-rows tr').length === 2);
  check(await page.$$eval('#specificity-rows tr th', (cells) => cells.map((cell) => cell.textContent.trim()).join('|') === '#one|#two'), 'specwise-line-separated-selectors');
  await page.click('#clear-selectors');
  await page.click(input);
  await page.keyboard.type('a,');
  await page.click('#specwise-form button[type="submit"]');
  check(await page.$eval(input, (node) => node.getAttribute('aria-invalid') === 'true'), 'specwise-invalid-input-state');
  check(await page.$eval('#analysis-status', (node) => node.dataset.state === 'error' && node.textContent.includes('Position')), 'specwise-invalid-status');
  check(await page.$$eval('#specificity-rows tr', (rows) => rows.length === 0), 'specwise-error-clears-stale-table');

  await page.focus(input);
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await page.keyboard.type('.low, #high, main .middle');
  await page.click('#specwise-form button[type="submit"]');
  await wait(page, () => document.querySelectorAll('#specificity-rows tr').length === 3);
  check(await page.$eval('#specificity-rows tr:first-child th', (node) => node.textContent.includes('.low')), 'specwise-input-order');
  await page.click('#sort-selectors');
  check(await page.$eval('#specificity-rows tr:first-child th', (node) => node.textContent.includes('#high')), 'specwise-specificity-sort');
  check(await page.$eval('#sort-selectors', (node) => node.getAttribute('aria-pressed') === 'true'), 'specwise-sort-pressed-state');

  await page.focus(input);
  await page.keyboard.press('Tab');
  check(await page.evaluate(() => document.activeElement?.classList.contains('specwise-button-primary')), 'specwise-keyboard-focus-order');

  const supports = await page.evaluate(() => [
    '#app .card:hover',
    ':is(#app, .card) > button',
    ':where(#app) .card',
    'li:nth-child(2n + 1 of .row)',
    '[data-label="a,b"]::before',
  ].every((selector) => CSS.supports(`selector(${selector})`)));
  check(supports, 'specwise-browser-selector-support');

  await page.setViewport({ width: 360, height: 900, deviceScaleFactor: 1 });
  check(await page.evaluate(() => {
    const columns = getComputedStyle(document.querySelector('.specwise-workspace')).gridTemplateColumns;
    return columns.split(' ').length === 1 && document.documentElement.scrollWidth <= innerWidth + 1;
  }), 'specwise-phone-stack-or-overflow');
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  check(await page.evaluate(() => getComputedStyle(document.querySelector('.specwise-workspace')).gridTemplateColumns.split(' ').length === 2), 'specwise-wide-split');
}
