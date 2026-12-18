export default async function amortize(page, { check, wait }) {
  const replace = async (selector, text) => {
    await page.focus(selector);
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');
    await page.keyboard.type(text);
  };

  check(await page.$eval('#page-title', (node) => node.textContent === 'Amortize'), 'amortize-title');
  check(await page.$eval('#principal', (node) => node.value === '120000' && node.getAttribute('aria-invalid') === null), 'amortize-default-principal');
  check(await page.$eval('#term-mode', (node) => node.value === 'ym'), 'amortize-default-term-mode');
  check(await page.$eval('#term-years-field', (node) => node.hidden === false), 'amortize-default-years-visible');
  check(await page.$eval('#term-months-label', (node) => node.textContent === 'Additional months'), 'amortize-default-months-label');

  // Initial example: 120,000 at 6% over 20 years with 100 extra each month.
  check(await page.$eval('#out-payment', (node) => node.textContent === '859.72'), 'amortize-example-payment');
  check(await page.$eval('#out-interest', (node) => node.textContent === '68,828.65'), 'amortize-example-interest');
  check(await page.$eval('#out-total', (node) => node.textContent === '188,828.65'), 'amortize-example-total');
  check(await page.$eval('#out-months', (node) => node.textContent === '197'), 'amortize-example-months');
  check(await page.$eval('#out-payment-note', (node) => node.textContent.includes('723.53')), 'amortize-example-final-payment-note');
  check(await page.$eval('#savings-note', (node) => node.textContent.includes('43 months') && node.textContent.includes('17,502.82')), 'amortize-example-savings');
  check(await page.$eval('#baseline-note', (node) => node.textContent.includes('240 months') && node.textContent.includes('86,331.47')), 'amortize-example-baseline');
  check(await page.$eval('#form-status', (node) => node.dataset.state === 'valid' && node.textContent.startsWith('Schedule ready')), 'amortize-example-status');
  check(await page.$eval('#download-csv', (node) => !node.disabled), 'amortize-example-csv-enabled');
  check(await page.$eval('#download-json', (node) => !node.disabled), 'amortize-example-json-enabled');
  check(await page.$eval('#schedule-body', (node) => node.children.length === 12), 'amortize-example-first-12-rows');
  check(await page.$eval('#schedule-count', (node) => node.textContent.includes('first 12 of 197')), 'amortize-example-count');
  check(await page.$eval('#toggle-rows', (node) => node.hidden === false && !node.disabled && node.textContent === 'Show all 197 months' && node.getAttribute('aria-expanded') === 'false'), 'amortize-example-toggle');
  check(JSON.stringify(await page.$$eval('#schedule-body tr:first-child > *', (cells) => cells.map((cell) => cell.textContent))) === JSON.stringify(['1', '959.72', '359.72', '600.00', '100.00', '119,640.28']), 'amortize-example-first-row');
  check(JSON.stringify(await page.$$eval('#schedule-totals > tr > *', (cells) => cells.map((cell) => cell.textContent))) === JSON.stringify(['All 197 months', '188,828.65', '120,000.00', '68,828.65', '19,600.00', '0.00']), 'amortize-example-totals');

  // Expand to every month, then collapse back to the first 12.
  await page.click('#toggle-rows');
  await wait(page, () => document.querySelector('#schedule-body').children.length === 197);
  check(await page.$eval('#toggle-rows', (node) => node.textContent === 'Show first 12 months' && node.getAttribute('aria-expanded') === 'true'), 'amortize-expanded-toggle');
  check(await page.$eval('#schedule-count', (node) => node.textContent.includes('Showing all 197 months')), 'amortize-expanded-count');
  check(JSON.stringify(await page.$$eval('#schedule-body tr:last-child > *', (cells) => cells.map((cell) => cell.textContent))) === JSON.stringify(['197', '723.53', '719.93', '3.60', '0.00', '0.00']), 'amortize-example-last-row');
  await page.click('#toggle-rows');
  await wait(page, () => document.querySelector('#schedule-body').children.length === 12);
  check(await page.$eval('#toggle-rows', (node) => node.textContent === 'Show all 197 months' && node.getAttribute('aria-expanded') === 'false'), 'amortize-collapsed-toggle');

  // Edit the extra payment to zero: the payoff stretches back to the full 240-month term.
  await replace('#extra-payment', '0');
  await wait(page, () => document.querySelector('#out-payment').textContent === '859.72' && document.querySelector('#out-months').textContent === '240' && document.querySelector('#savings-note').textContent.startsWith('No extra payment'));
  check(await page.$eval('#baseline-note', (node) => node.textContent.includes('240 months') && node.textContent.includes('86,331.47')), 'amortize-no-extra-baseline');
  check(await page.$eval('#toggle-rows', (node) => node.textContent === 'Show all 240 months'), 'amortize-no-extra-toggle');
  check(await page.$eval('#schedule-body', (node) => node.children.length === 12), 'amortize-no-extra-first-12-rows');
  check(await page.$eval('#form-status', (node) => node.textContent.includes('240 months') && node.textContent.includes('859.72')), 'amortize-recalc-status');

  // Switch to months-only and enter a zero-interest loan that needs leftover cents on the final payment.
  await page.select('#term-mode', 'months');
  check(await page.$eval('#term-years-field', (node) => node.hidden === true), 'amortize-months-hides-years');
  check(await page.$eval('#term-months-label', (node) => node.textContent === 'Term in months'), 'amortize-months-label');
  await replace('#principal', '100');
  await replace('#annual-rate', '0');
  await replace('#term-months', '3');
  await wait(page, () => document.querySelector('#out-payment').textContent === '33.33');
  check(await page.$eval('#out-interest', (node) => node.textContent === '0.00'), 'amortize-zero-interest');
  check(await page.$eval('#out-total', (node) => node.textContent === '100.00'), 'amortize-zero-total');
  check(await page.$eval('#out-months', (node) => node.textContent === '3'), 'amortize-zero-months');
  check(await page.$eval('#savings-note', (node) => node.textContent.startsWith('No extra payment')), 'amortize-zero-savings-note');
  check(JSON.stringify(await page.$$eval('#schedule-body tr', (rows) => rows.map((row) => [...row.children].map((cell) => cell.textContent)))) === JSON.stringify([
    ['1', '33.33', '33.33', '0.00', '0.00', '66.67'],
    ['2', '33.33', '33.33', '0.00', '0.00', '33.34'],
    ['3', '33.34', '33.34', '0.00', '0.00', '0.00'],
  ]), 'amortize-zero-rows');
  check(await page.$eval('#toggle-rows', (node) => node.hidden === true && node.disabled), 'amortize-short-term-toggle-hidden');
  check(await page.$eval('#schedule-count', (node) => node.textContent.includes('Showing all 3 months')), 'amortize-zero-count');
  check(JSON.stringify(await page.$$eval('#schedule-totals > tr > *', (cells) => cells.map((cell) => cell.textContent))) === JSON.stringify(['All 3 months', '100.00', '100.00', '0.00', '0.00', '0.00']), 'amortize-zero-totals');

  // Invalid extra payment clears the result, disables exports and marks the field.
  await page.click('#load-example');
  await wait(page, () => document.querySelector('#out-months').textContent === '197' && document.querySelector('#schedule-body').children.length === 12);
  check(await page.$eval('#term-mode', (node) => node.value === 'ym'), 'amortize-example-restored-mode');
  check(await page.$eval('#term-years-field', (node) => node.hidden === false), 'amortize-example-restored-years');
  await replace('#extra-payment', '-5');
  await wait(page, () => document.querySelector('#extra-payment').value === '-5' && document.querySelector('#form-status').textContent.includes('cannot be negative'));
  check(await page.$eval('#extra-payment', (node) => node.getAttribute('aria-invalid') === 'true'), 'amortize-negative-extra-invalid');
  check(await page.$eval('#annual-rate', (node) => node.getAttribute('aria-invalid') === null), 'amortize-negative-extra-only-field');
  check(await page.$eval('#download-csv', (node) => node.disabled) && await page.$eval('#download-json', (node) => node.disabled), 'amortize-invalid-disables-exports');
  check(await page.$eval('#out-payment', (node) => node.textContent === '—') && await page.$eval('#out-interest', (node) => node.textContent === '—'), 'amortize-invalid-clears-summary');
  check(await page.$eval('#out-total', (node) => node.textContent === '—') && await page.$eval('#out-months', (node) => node.textContent === '—'), 'amortize-invalid-clears-counts');
  check(await page.$eval('#schedule-body', (node) => node.children.length === 0) && await page.$eval('#schedule-totals', (node) => node.children.length === 0), 'amortize-invalid-clears-table');
  check(await page.$eval('#toggle-rows', (node) => node.hidden === true && node.disabled), 'amortize-invalid-disables-toggle');
  check(await page.$eval('#results', (node) => node.dataset.state === 'invalid') && await page.$eval('#form-status', (node) => node.dataset.state === 'invalid'), 'amortize-invalid-state');

  // Out-of-range interest rate.
  await page.click('#load-example');
  await wait(page, () => document.querySelector('#form-status').dataset.state === 'valid' && document.querySelector('#schedule-body').children.length === 12);
  await replace('#annual-rate', '101');
  await wait(page, () => document.querySelector('#annual-rate').value === '101' && document.querySelector('#form-status').textContent.includes('between 0 and 100'));
  check(await page.$eval('#annual-rate', (node) => node.getAttribute('aria-invalid') === 'true'), 'amortize-rate-invalid');
  check(await page.$eval('#extra-payment', (node) => node.getAttribute('aria-invalid') === null), 'amortize-rate-only-field');
  check(await page.$eval('#download-csv', (node) => node.disabled) && await page.$eval('#download-json', (node) => node.disabled), 'amortize-rate-disables-exports');
  check(await page.$eval('#schedule-body', (node) => node.children.length === 0) && await page.$eval('#out-payment', (node) => node.textContent === '—'), 'amortize-rate-clears-result');

  // Out-of-range term in years + months mode.
  await page.click('#load-example');
  await wait(page, () => document.querySelector('#form-status').dataset.state === 'valid' && document.querySelector('#schedule-body').children.length === 12);
  await replace('#term-months', '12');
  await wait(page, () => document.querySelector('#term-months').value === '12' && document.querySelector('#form-status').textContent.includes('between 0 and 11'));
  check(await page.$eval('#term-months', (node) => node.getAttribute('aria-invalid') === 'true'), 'amortize-term-invalid');
  check(await page.$eval('#download-csv', (node) => node.disabled) && await page.$eval('#out-months', (node) => node.textContent === '—'), 'amortize-term-invalid-clears');

  // Restore the example, then exercise both exports through real button clicks.
  await page.click('#load-example');
  await wait(page, () => document.querySelector('#form-status').dataset.state === 'valid' && document.querySelector('#out-months').textContent === '197' && document.querySelector('#schedule-body').children.length === 12);
  check(await page.$eval('#annual-rate', (node) => node.value === '6' && node.getAttribute('aria-invalid') === null), 'amortize-restored-rate');
  check(await page.$eval('#term-months', (node) => node.value === '0' && node.getAttribute('aria-invalid') === null), 'amortize-restored-months');
  check(await page.$eval('#download-csv', (node) => !node.disabled) && await page.$eval('#download-json', (node) => !node.disabled), 'amortize-restored-exports');
  check(await page.$eval('#toggle-rows', (node) => node.hidden === false && !node.disabled && node.textContent === 'Show all 197 months'), 'amortize-restored-toggle');

  await page.evaluate(() => {
    window.__amortizeDownloads = [];
    window.__amortizeDownloadNames = [];
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      window.__amortizeDownloads.push(blob);
      return create(blob);
    };
    HTMLAnchorElement.prototype.click = function captureDownload() {
      if (this.download) {
        window.__amortizeDownloadNames.push(this.download);
        return;
      }
    };
  });

  await page.click('#download-csv');
  await wait(page, () => window.__amortizeDownloads.length === 1 && document.querySelector('#form-status').textContent.includes('CSV download prepared'));
  const csv = await page.evaluate(async () => ({
    name: window.__amortizeDownloadNames[0],
    type: window.__amortizeDownloads[0].type,
    text: await window.__amortizeDownloads[0].text(),
  }));
  const csvLines = csv.text.split('\r\n');
  check(csv.name === 'amortize-schedule.csv' && csv.type.startsWith('text/csv'), 'amortize-csv-download-name');
  check(csvLines.length === 199 && csvLines[0] === 'month,payment,principal,interest,extra,balance', 'amortize-csv-shape');
  check(csvLines[1] === '1,959.72,359.72,600.00,100.00,119640.28', 'amortize-csv-first-row');
  check(csvLines.at(-2) === '197,723.53,719.93,3.60,0.00,0.00' && csvLines.at(-1) === '', 'amortize-csv-last-row');

  await page.click('#download-json');
  await wait(page, () => window.__amortizeDownloads.length === 2 && document.querySelector('#form-status').textContent.includes('JSON summary download prepared'));
  const json = await page.evaluate(async () => ({
    name: window.__amortizeDownloadNames[1],
    type: window.__amortizeDownloads[1].type,
    text: await window.__amortizeDownloads[1].text(),
  }));
  const summary = JSON.parse(json.text);
  check(json.name === 'amortize-summary.json' && json.type.startsWith('application/json'), 'amortize-json-download-name');
  check(summary.tool === 'Amortize' && summary.currency === 'unspecified', 'amortize-json-header');
  check(summary.result.monthlyPayment === 859.72 && summary.result.monthsToPayoff === 197 && summary.result.totalPaid === 188828.65 && summary.result.finalBalance === 0, 'amortize-json-result');
  check(summary.baseline.monthsToPayoff === 240 && summary.savings.months === 43 && summary.savings.interest === 17502.82, 'amortize-json-savings');

  await replace('#principal', '200000');
  await replace('#annual-rate', '5');
  await replace('#extra-payment', '0.02');
  await wait(page, () => document.querySelector('#out-months').textContent === '240' && document.querySelector('#savings-note').textContent.startsWith('Extra 0.02 per month does not shorten'));
  check(await page.$eval('#savings-note', (node) => node.textContent.includes('lowers the amount paid in the final month') && !node.textContent.includes('0 months earlier')), 'amortize-no-month-savings-copy');
}
