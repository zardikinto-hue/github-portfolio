export default async function cronwellBrowser(page, { check, wait } = {}) {
  const verify = check ?? ((condition, label) => { if (!condition) throw new Error(label); });
  const settle = wait ?? ((target, fn, ...args) => target.waitForFunction(fn, { polling: 50, timeout: 3500 }, ...args));
  const waitState = (state) => settle(page, (expected) => document.querySelector('#form-status')?.dataset.state === expected, state);
  const replace = async (selector, value) => {
    await page.focus(selector);
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.type(value);
  };

  await verify(await page.$eval('#timezone-label', (node) => node.textContent.trim().length > 0), 'cronwell-timezone-label');
  await verify(await page.$eval('.reference-grid', (node) => {
    const text = node.textContent;
    return ['minute', 'hour', 'day-of-month', 'month', 'day-of-week', '0', '7', 'OR', 'month names', 'weekday names'].every((part) => text.toLowerCase().includes(part.toLowerCase()));
  }), 'cronwell-field-and-rule-guide');
  await verify(await page.$$eval('.example-button', (nodes) => nodes.length >= 4), 'cronwell-examples-present');
  await verify(await page.$eval('#cron-expression', (node) => node.labels.length === 1 && node.getAttribute('aria-describedby') === 'expression-help'), 'cronwell-input-label-and-help');
  await verify(await page.$eval('#result-panel', (node) => node.hidden), 'cronwell-starts-empty');

  await page.click('.example-button');
  await verify(await page.$eval('#cron-expression', (node) => node.value === '*/15 9-17 * * 1-5'), 'cronwell-example-fills-expression');
  await page.click('#run-button');
  await waitState('ready');
  await verify(await page.$eval('#result-panel', (node) => !node.hidden), 'cronwell-valid-result-visible');
  await verify(await page.$eval('#field-breakdown', (node) => node.children.length === 5), 'cronwell-explains-five-fields');
  await verify(await page.$eval('#run-list', (node) => node.children.length === 5), 'cronwell-renders-five-runs');
  const counterRules = await page.evaluate(() => ({
    reset: getComputedStyle(document.querySelector('#run-list')).counterReset,
    increments: [...document.querySelectorAll('#run-list li')].map((node) => getComputedStyle(node).counterIncrement),
    content: [...document.querySelectorAll('#run-list li')].map((node) => getComputedStyle(node, '::before').content),
  }));
  await verify(counterRules.reset === 'run 0' && counterRules.increments.length === 5 &&
    counterRules.increments.every((value) => value === 'run 1') &&
    counterRules.content.every((value) => value === 'counter(run, decimal-leading-zero)'), 'cronwell-run-order-counter-rules');
  await verify(await page.$eval('#run-zone', (node) => node.textContent.trim().length > 0), 'cronwell-result-timezone');
  const validRuns = await page.evaluate(() => {
    const schedule = window.Cronwell.parseCron(document.querySelector('#cron-expression').value);
    const values = [...document.querySelectorAll('#run-list time')].map((node) => new Date(node.dateTime));
    return values.every((date, index) => Number.isFinite(date.getTime())
      && window.Cronwell.matchesCron(schedule, date)
      && (index === 0 || date.getTime() > values[index - 1].getTime()));
  });
  await verify(validRuns, 'cronwell-results-match-expression-and-increase');
  await verify(await page.$eval('#day-rule', (node) => node.textContent.includes('both day fields must match (AND)')), 'cronwell-rule-summary-visible');

  await replace('#cron-expression', '0 * * * *');
  await page.keyboard.press('Tab');
  await verify(await page.evaluate(() => document.activeElement?.id === 'run-button'), 'cronwell-keyboard-tab-reaches-run');
  await page.keyboard.press('Enter');
  await waitState('ready');
  await verify(await page.$eval('#result-expression', (node) => node.textContent === '0 * * * *'), 'cronwell-keyboard-submits-new-expression');
  await verify(await page.$eval('#run-list', (node) => node.children.length === 5), 'cronwell-keyboard-result-runs');

  await replace('#cron-expression', '60 * * * *');
  await page.click('#run-button');
  await waitState('error');
  await verify(await page.$eval('#cron-expression', (node) => node.getAttribute('aria-invalid') === 'true'), 'cronwell-invalid-expression-marked');
  await verify(await page.$eval('#result-panel', (node) => node.hidden && document.querySelector('#empty-panel').hidden === false), 'cronwell-invalid-result-cleared');
  await verify(await page.$eval('#form-status', (node) => node.textContent.includes('outside 0–59')), 'cronwell-range-error-explained');

  await replace('#cron-expression', '<img src=x onerror="window.__cronwellXss=1">');
  await page.click('#run-button');
  await waitState('error');
  await verify(await page.evaluate(() => window.__cronwellXss === undefined && document.querySelector('#form-status img') === null), 'cronwell-error-is-safe-text');

  await page.click('.example-button');
  await page.click('#run-button');
  await waitState('ready');
  await verify(await page.$eval('#result-expression', (node) => node.textContent === '*/15 9-17 * * 1-5') &&
    await page.$eval('#run-list', (node) => node.children.length === 5), 'cronwell-restores-valid-example-for-review');

  const originalViewport = page.viewport();
  await page.setViewport({ width: 360, height: 820 });
  await verify(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'cronwell-mobile-no-horizontal-overflow');
  await verify(await page.$eval('.input-panel', (node) => node.getBoundingClientRect().width <= window.innerWidth), 'cronwell-mobile-input-fits');
  if (originalViewport) await page.setViewport(originalViewport);
}
