export default async function splitLedger(page, { check, wait } = {}) {
  const verify = check ?? ((ok, label) => { if (!ok) throw new Error(label); });
  const settle = wait ?? ((target, fn, ...args) => target.waitForFunction(fn, { polling: 50, timeout: 3500 }, ...args));
  const overBill = `${1000000000}.01`;

  // Native selection + typing replaces the value without Control+A.
  const replace = async (selector, text) => {
    await page.$eval(selector, (node) => { node.focus(); node.select(); });
    if (text === '') await page.keyboard.press('Backspace');
    else await page.keyboard.type(text);
  };
  const expectText = async (selector, expected, label) => verify(await page.$eval(selector, (node, value) => node.textContent === value, expected), label);
  const expectValue = async (selector, expected, label) => verify(await page.$eval(selector, (node, value) => node.value === value, expected), label);
  const expectDisabled = async (selector, expected, label) => verify(await page.$eval(selector, (node, value) => node.disabled === value, expected), label);
  const expectInvalid = async (selector, expected, label) => verify(await page.$eval(selector, (node, value) => node.getAttribute('aria-invalid') === value, expected), label);
  const expectRows = async (expected, label) => verify(
    JSON.stringify(await page.$$eval('#shares-body tr', (rows) => rows.map((row) => [...row.children].map((cell) => cell.textContent)))) === JSON.stringify(expected),
    label,
  );
  const expectTotals = async (expected, label) => verify(
    JSON.stringify(await page.$$eval('#shares-totals tr > *', (cells) => cells.map((cell) => cell.textContent))) === JSON.stringify(expected),
    label,
  );
  const expectParticipants = async (expected, label) => verify(
    JSON.stringify(await page.$$eval('#participants .participant-row', (rows) => rows.map((row) => [row.querySelector('.p-name').value, row.querySelector('.p-weight').value]))) === JSON.stringify(expected),
    label,
  );
  const waitStatus = (expected) => settle(
    page,
    (value) => document.querySelector('#form-status')?.textContent === value && document.querySelector('#form-status')?.dataset.state === 'valid',
    expected,
  );
  const waitInvalid = (fragment) => settle(
    page,
    (value) => document.querySelector('#form-status')?.dataset.state === 'invalid' && (document.querySelector('#form-status')?.textContent || '').includes(value),
    fragment,
  );

  // Static frame and the default example: 240.00 + 8.25% tax + 15% tip.
  verify(await page.$eval('#page-title', (node) => node.textContent === 'Split Ledger'), 'split-title');
  verify(await page.$eval('html', (node) => node.lang === 'en'), 'split-lang');
  verify(await page.$eval('link[rel="icon"]', (node) => node.getAttribute('href') === 'favicon.svg'), 'split-favicon');
  verify(await page.$eval('meta[name="description"]', (node) => (node.content || '').length > 40), 'split-description');
  verify(await page.$eval('header nav', (node) => [...node.querySelectorAll('a')].map((link) => link.getAttribute('href')).join(',') === 'index.html,tools.html,tools-ru.html'), 'split-local-nav');
  verify(await page.$eval('.skip-link', (node) => node.getAttribute('href') === '#main'), 'split-skip-link');

  await expectValue('#bill', '240.00', 'split-default-bill');
  await expectValue('#tax-rate', '8.25', 'split-default-tax');
  await expectValue('#tip-rate', '15', 'split-default-tip');
  await expectParticipants([['Ada', '3'], ['Ben', '2'], ['Cy', '2'], ['Dee', '1']], 'split-default-participants');
  await expectText('#participants-count', '4 of 12', 'split-default-count');
  await waitStatus('Split ready: 4 people share 295.80; largest share 110.93.');
  verify(await page.$eval('#results', (node) => node.dataset.state === 'valid'), 'split-default-state');
  await expectText('#out-total', '295.80', 'split-default-total');
  await expectText('#out-total-note', '4 people; shares add up to 295.80.', 'split-default-total-note');
  await expectText('#out-bill', '240.00', 'split-default-bill-out');
  await expectText('#out-tax', '19.80', 'split-default-tax-out');
  await expectText('#out-tax-note', '8.25% of the pre-tax bill', 'split-default-tax-note');
  await expectText('#out-tip', '36.00', 'split-default-tip-out');
  await expectText('#out-tip-note', '15% of the pre-tax bill', 'split-default-tip-note');
  await expectText('#split-count', '4 people, 295.80 total', 'split-default-meta');
  await expectRows([
    ['Ada', '3', '37.50%', '110.93'],
    ['Ben', '2', '25.00%', '73.95'],
    ['Cy', '2', '25.00%', '73.95'],
    ['Dee', '1', '12.50%', '36.97'],
  ], 'split-default-rows');
  await expectTotals(['Total (4 people)', '8', '100.00%', '295.80'], 'split-default-totals');
  await expectText('#reconcile-note', 'Shares add up to 295.80, matching bill + tax + tip (295.80) to the cent. 1 rounding cent went to Ada for the largest remainder; earlier rows break ties.', 'split-default-reconcile');
  verify(await page.$eval('#split-warnings', (node) => node.hidden), 'split-default-no-warnings');
  await expectDisabled('#download-txt', false, 'split-default-txt-enabled');
  await expectDisabled('#download-csv', false, 'split-default-csv-enabled');
  await expectDisabled('#add-participant', false, 'split-default-add-enabled');
  verify(await page.$$eval('#participants .row-remove', (buttons) => buttons.length === 4 && buttons.every((button) => !button.disabled && button.textContent === 'Remove')), 'split-default-remove-enabled');

  // Tip change recomputes live; tax stays on the pre-tax bill.
  await replace('#tip-rate', '10');
  await waitStatus('Split ready: 4 people share 283.80; largest share 106.43.');
  await expectText('#out-tax', '19.80', 'split-tip10-tax-unchanged');
  await expectText('#out-tax-note', '8.25% of the pre-tax bill', 'split-tip10-tax-note');
  await expectText('#out-tip', '24.00', 'split-tip10-tip');
  await expectText('#out-tip-note', '10% of the pre-tax bill', 'split-tip10-tip-note');
  await expectText('#out-total', '283.80', 'split-tip10-total');
  await expectText('#out-total-note', '4 people; shares add up to 283.80.', 'split-tip10-total-note');
  await expectRows([
    ['Ada', '3', '37.50%', '106.43'],
    ['Ben', '2', '25.00%', '70.95'],
    ['Cy', '2', '25.00%', '70.95'],
    ['Dee', '1', '12.50%', '35.47'],
  ], 'split-tip10-rows');
  await expectTotals(['Total (4 people)', '8', '100.00%', '283.80'], 'split-tip10-totals');
  verify(await page.$eval('#reconcile-note', (node) => node.textContent.includes('1 rounding cent went to Ada for the largest remainder')), 'split-tip10-reconcile');

  // Weight change: Ada drops from 3 to 1, so every share divides evenly.
  await replace('#participant-weight-0', '1');
  await waitStatus('Split ready: 4 people share 283.80; largest share 94.60.');
  await expectRows([
    ['Ada', '1', '16.67%', '47.30'],
    ['Ben', '2', '33.33%', '94.60'],
    ['Cy', '2', '33.33%', '94.60'],
    ['Dee', '1', '16.67%', '47.30'],
  ], 'split-weight-rows');
  await expectTotals(['Total (4 people)', '6', '100.00%', '283.80'], 'split-weight-totals');
  await expectText('#reconcile-note', 'Shares add up to 283.80, matching bill + tax + tip (283.80) to the cent. Every share divided evenly, so no rounding remainder was needed.', 'split-weight-reconcile');

  // Add a fifth participant: empty name becomes Person 5 and takes focus.
  await page.click('#add-participant');
  await settle(page, () => document.querySelectorAll('#participants .participant-row').length === 5);
  await expectParticipants([['Ada', '1'], ['Ben', '2'], ['Cy', '2'], ['Dee', '1'], ['', '1']], 'split-add-rows');
  verify(await page.$eval('#participant-name-4', (node) => node === document.activeElement && node.placeholder === 'Person 5'), 'split-add-focus');
  await waitStatus('Split ready: 5 people share 283.80; largest share 81.09.');
  await expectText('#split-count', '5 people, 283.80 total', 'split-add-meta');
  await expectText('#participants-count', '5 of 12', 'split-add-count');
  await expectRows([
    ['Ada', '1', '14.28%', '40.54'],
    ['Ben', '2', '28.57%', '81.09'],
    ['Cy', '2', '28.57%', '81.09'],
    ['Dee', '1', '14.28%', '40.54'],
    ['Person 5', '1', '14.28%', '40.54'],
  ], 'split-add-shares');
  await expectTotals(['Total (5 people)', '7', '100.00%', '283.80'], 'split-add-totals');
  verify(await page.$eval('#reconcile-note', (node) => node.textContent.includes('2 rounding cents went to Ben, Cy for the largest remainders')), 'split-add-reconcile');

  // A pasted name with quotes and a comma stays literal text.
  await page.focus('#participant-name-4');
  await page.keyboard.sendCharacter('Cy "C.J.", Jr.');
  await settle(page, () => document.querySelector('#participant-name-4').value === 'Cy "C.J.", Jr.' && document.querySelector('#shares-body tr:last-child th').textContent === 'Cy "C.J.", Jr.');
  verify(await page.$eval('#shares-body tr:last-child th', (node) => node.children.length === 0), 'split-pasted-name-literal');
  verify(await page.$eval('#split-warnings', (node) => node.hidden), 'split-pasted-name-no-warning');
  verify(await page.$eval('#form-status', (node) => node.dataset.state === 'valid' && node.textContent === 'Split ready: 5 people share 283.80; largest share 81.09.'), 'split-pasted-name-still-valid');
  await expectDisabled('#download-csv', false, 'split-pasted-name-csv-enabled');

  // Duplicate names stay valid but are warned, matched case-insensitively against the first spelling.
  await replace('#participant-name-1', 'ada');
  await settle(page, () => !document.querySelector('#split-warnings').hidden && document.querySelector('#warnings-list').textContent.includes('"Ada"'));
  verify(await page.$$eval('#warnings-list li', (items) => items.length === 1 && items[0].textContent === 'Duplicate name: "Ada" is used more than once. Shares stay in row order; rename one if the export should be unambiguous.'), 'split-duplicate-warning');
  verify(await page.$eval('#form-status', (node) => node.dataset.state === 'valid' && node.textContent === 'Split ready: 5 people share 283.80; largest share 81.09.'), 'split-duplicate-still-valid');
  await expectDisabled('#download-csv', false, 'split-duplicate-csv-enabled');
  await expectRows([
    ['Ada', '1', '14.28%', '40.54'],
    ['ada', '2', '28.57%', '81.09'],
    ['Cy', '2', '28.57%', '81.09'],
    ['Dee', '1', '14.28%', '40.54'],
    ['Cy "C.J.", Jr.', '1', '14.28%', '40.54'],
  ], 'split-duplicate-row-name');
  await replace('#participant-name-1', 'Ben');
  await settle(page, () => document.querySelector('#split-warnings').hidden && document.querySelector('#participants .participant-row[data-index="1"] .p-name').value === 'Ben');
  verify(await page.$eval('#form-status', (node) => node.dataset.state === 'valid' && node.textContent === 'Split ready: 5 people share 283.80; largest share 81.09.'), 'split-duplicate-rename-restores');

  // Remove the original Cy (row 3): weights are 1 / 2 / 1 / 1, and focus moves into the row that took its place.
  await page.click('#participants .participant-row[data-index="2"] .row-remove');
  await settle(page, () => document.querySelectorAll('#participants .participant-row').length === 4);
  await expectParticipants([['Ada', '1'], ['Ben', '2'], ['Dee', '1'], ['Cy "C.J.", Jr.', '1']], 'split-remove-rows');
  verify(await page.$eval('#participant-name-2', (node) => node === document.activeElement && node.value === 'Dee'), 'split-remove-focus');
  verify(await page.$eval('#split-warnings', (node) => node.hidden), 'split-remove-no-warning');
  await waitStatus('Split ready: 4 people share 283.80; largest share 113.52.');
  await expectRows([
    ['Ada', '1', '20.00%', '56.76'],
    ['Ben', '2', '40.00%', '113.52'],
    ['Dee', '1', '20.00%', '56.76'],
    ['Cy "C.J.", Jr.', '1', '20.00%', '56.76'],
  ], 'split-remove-shares');
  await expectTotals(['Total (4 people)', '5', '100.00%', '283.80'], 'split-remove-totals');

  // Remove the last row: three people, weights 1 / 2 / 1.
  await page.click('#participants .participant-row[data-index="3"] .row-remove');
  await settle(page, () => document.querySelectorAll('#participants .participant-row').length === 3);
  await waitStatus('Split ready: 3 people share 283.80; largest share 141.90.');
  await expectParticipants([['Ada', '1'], ['Ben', '2'], ['Dee', '1']], 'split-remove-last-rows');
  await expectRows([
    ['Ada', '1', '25.00%', '70.95'],
    ['Ben', '2', '50.00%', '141.90'],
    ['Dee', '1', '25.00%', '70.95'],
  ], 'split-three-rows');
  await expectTotals(['Total (3 people)', '4', '100.00%', '283.80'], 'split-three-totals');

  // Remove down to the two-person minimum: remove buttons disable and extra clicks do nothing.
  await page.click('#participants .participant-row[data-index="2"] .row-remove');
  await settle(page, () => document.querySelectorAll('#participants .participant-row').length === 2);
  await waitStatus('Split ready: 2 people share 283.80; largest share 189.20.');
  await expectParticipants([['Ada', '1'], ['Ben', '2']], 'split-min-rows');
  await expectText('#participants-count', '2 of 12', 'split-min-count');
  await expectRows([
    ['Ada', '1', '33.33%', '94.60'],
    ['Ben', '2', '66.67%', '189.20'],
  ], 'split-min-shares');
  await expectTotals(['Total (2 people)', '3', '100.00%', '283.80'], 'split-min-totals');
  verify(await page.$$eval('#participants .row-remove', (buttons) => buttons.length === 2 && buttons.every((button) => button.disabled)), 'split-min-remove-disabled');
  await expectDisabled('#add-participant', false, 'split-min-add-enabled');
  await page.$eval('#participants .row-remove', (node) => node.click());
  verify(await page.$$eval('#participants .participant-row', (rows) => rows.length === 2), 'split-min-remove-ignored');

  // Invalid tip rate clears the ledger and disables both exports.
  await replace('#tip-rate', '101');
  await waitInvalid('Tip rate must be between 0 and 100.');
  await expectInvalid('#tip-rate', 'true', 'split-invalid-tip-flag');
  await expectInvalid('#bill', null, 'split-invalid-tip-bill-clean');
  await expectInvalid('#tax-rate', null, 'split-invalid-tip-tax-clean');
  verify(await page.$eval('#results', (node) => node.dataset.state === 'invalid'), 'split-invalid-results-state');
  await expectText('#out-total', '—', 'split-invalid-total');
  await expectText('#out-bill', '—', 'split-invalid-bill-out');
  await expectText('#out-tax', '—', 'split-invalid-tax-out');
  await expectText('#out-tip', '—', 'split-invalid-tip-out');
  await expectText('#out-tax-note', 'Computed on the pre-tax bill', 'split-invalid-tax-note');
  await expectText('#out-tip-note', 'Computed on the pre-tax bill', 'split-invalid-tip-note');
  await expectText('#out-total-note', 'Bill plus tax and tip', 'split-invalid-total-note');
  await expectText('#split-count', 'No valid split to show.', 'split-invalid-meta');
  verify(await page.$$eval('#shares-body tr', (rows) => rows.length === 0), 'split-invalid-clears-body');
  verify(await page.$$eval('#shares-totals tr', (rows) => rows.length === 0), 'split-invalid-clears-totals');
  await expectText('#reconcile-note', 'Fix the highlighted fields to split the bill.', 'split-invalid-reconcile');
  await expectDisabled('#download-txt', true, 'split-invalid-txt-disabled');
  await expectDisabled('#download-csv', true, 'split-invalid-csv-disabled');
  await expectText('#export-note', 'Exports unlock when the inputs are valid.', 'split-invalid-export-note');

  // Fix the tip: the ledger returns with the two remaining participants.
  await replace('#tip-rate', '10');
  await waitStatus('Split ready: 2 people share 283.80; largest share 189.20.');
  await expectInvalid('#tip-rate', null, 'split-fixed-tip-clean');
  await expectRows([
    ['Ada', '1', '33.33%', '94.60'],
    ['Ben', '2', '66.67%', '189.20'],
  ], 'split-fixed-rows');

  // Invalid weight marks only that row, explains it inline and clears the ledger.
  await replace('#participant-weight-0', '0');
  await waitInvalid('Participant 1: Weight must be at least 1.');
  await expectInvalid('#participant-weight-0', 'true', 'split-invalid-weight-flag');
  await expectInvalid('#participant-name-0', null, 'split-invalid-weight-name-clean');
  verify(await page.$$eval('#participants .participant-row', (rows) => rows.length === 2 && rows[0].querySelectorAll('.participant-error').length === 1 && rows[0].querySelector('.participant-error').textContent === 'Weight must be at least 1.' && rows[1].querySelectorAll('.participant-error').length === 0), 'split-invalid-row-error');
  verify(await page.$eval('#participant-weight-0', (node) => node.getAttribute('aria-invalid') === 'true' && node.getAttribute('aria-describedby') === 'participant-error-0' && node.closest('.participant-row').querySelector('.participant-error').id === 'participant-error-0' && node.closest('.participant-row').querySelector('.p-name').getAttribute('aria-describedby') === null), 'split-invalid-row-describedby');
  await expectDisabled('#download-txt', true, 'split-invalid-weight-txt-disabled');
  await expectDisabled('#download-csv', true, 'split-invalid-weight-csv-disabled');
  await expectText('#out-total', '—', 'split-invalid-weight-total');
  await expectText('#reconcile-note', 'Fix the highlighted fields to split the bill.', 'split-invalid-weight-reconcile');

  // Fix the weight, then break the bill to confirm the row error clears.
  await replace('#participant-weight-0', '1');
  await waitStatus('Split ready: 2 people share 283.80; largest share 189.20.');
  verify(await page.$eval('#participant-weight-0', (node) => node.getAttribute('aria-invalid') === null && node.getAttribute('aria-describedby') === null), 'split-fixed-weight-clean');
  verify(await page.$$eval('#participants .participant-error', (nodes) => nodes.length === 0), 'split-fixed-weight-no-notes');

  await page.$eval('#participant-name-0', (node) => { node.value = 'A'.repeat(81); node.dispatchEvent(new Event('input', { bubbles: true })); });
  await waitInvalid('Participant 1: Keep names to 80 characters or fewer.');
  verify(await page.$eval('#participant-name-0', (node) => node.getAttribute('aria-invalid') === 'true' && node.getAttribute('aria-describedby') === 'participant-error-0' && node.closest('.participant-row').querySelector('.p-weight').getAttribute('aria-describedby') === null), 'split-invalid-name-describedby');
  await replace('#participant-name-0', 'Ada');
  await waitStatus('Split ready: 2 people share 283.80; largest share 189.20.');
  verify(await page.$eval('#participant-name-0', (node) => node.getAttribute('aria-invalid') === null && node.getAttribute('aria-describedby') === null), 'split-fixed-name-clean');

  await replace('#bill', overBill);
  await waitInvalid('Bill must be 1,000,000,000 or less.');
  await expectInvalid('#bill', 'true', 'split-invalid-bill-flag');
  await expectDisabled('#download-csv', true, 'split-invalid-bill-csv-disabled');
  await expectText('#out-bill', '—', 'split-invalid-bill-cleared');

  // Two bad fields at once are both reported and do not flag the tip.
  await replace('#bill', '-5');
  await replace('#tax-rate', '5.12345');
  await settle(page, () => {
    const status = document.querySelector('#form-status');
    return status?.dataset.state === 'invalid' && status.textContent.includes('Bill must be greater than 0.') && status.textContent.includes('Use at most four decimal places for the tax rate.');
  });
  verify(await page.$eval('#form-status', (node) => node.textContent.includes('Bill must be greater than 0.') && node.textContent.includes('Use at most four decimal places for the tax rate.') && !node.textContent.includes('Tip rate') && !node.textContent.includes('Participant')), 'split-invalid-combined-status');
  await expectInvalid('#bill', 'true', 'split-invalid-combined-bill');
  await expectInvalid('#tax-rate', 'true', 'split-invalid-combined-tax');
  await expectInvalid('#tip-rate', null, 'split-invalid-combined-tip-clean');
  await expectDisabled('#download-txt', true, 'split-invalid-combined-txt-disabled');
  await expectDisabled('#download-csv', true, 'split-invalid-combined-csv-disabled');

  // Restore the example: values, rows, ledger and exports all come back.
  await page.click('#load-example');
  await waitStatus('Split ready: 4 people share 295.80; largest share 110.93.');
  await expectValue('#bill', '240.00', 'split-restore-bill');
  await expectValue('#tax-rate', '8.25', 'split-restore-tax');
  await expectValue('#tip-rate', '15', 'split-restore-tip');
  await expectParticipants([['Ada', '3'], ['Ben', '2'], ['Cy', '2'], ['Dee', '1']], 'split-restore-participants');
  await expectText('#participants-count', '4 of 12', 'split-restore-count');
  await expectText('#out-total', '295.80', 'split-restore-total');
  await expectText('#out-tip', '36.00', 'split-restore-tip-out');
  await expectText('#out-tip-note', '15% of the pre-tax bill', 'split-restore-tip-note');
  await expectText('#out-tax', '19.80', 'split-restore-tax-out');
  await expectRows([
    ['Ada', '3', '37.50%', '110.93'],
    ['Ben', '2', '25.00%', '73.95'],
    ['Cy', '2', '25.00%', '73.95'],
    ['Dee', '1', '12.50%', '36.97'],
  ], 'split-restore-rows');
  await expectTotals(['Total (4 people)', '8', '100.00%', '295.80'], 'split-restore-totals');
  await expectText('#reconcile-note', 'Shares add up to 295.80, matching bill + tax + tip (295.80) to the cent. 1 rounding cent went to Ada for the largest remainder; earlier rows break ties.', 'split-restore-reconcile');
  verify(await page.$eval('#split-warnings', (node) => node.hidden), 'split-restore-no-warnings');
  verify(await page.$$eval('#split-form [aria-invalid="true"]', (nodes) => nodes.length === 0), 'split-restore-clears-invalid');
  verify(await page.$$eval('#split-form [aria-describedby]', (nodes) => nodes.every((node) => node.getAttribute('aria-describedby').trim().split(/\s+/).every((id) => document.getElementById(id)))), 'split-restore-describedby-valid');
  verify(await page.$$eval('#participants .row-remove', (buttons) => buttons.length === 4 && buttons.every((button) => !button.disabled)), 'split-restore-remove-enabled');
  await expectDisabled('#download-txt', false, 'split-restore-txt-enabled');
  await expectDisabled('#download-csv', false, 'split-restore-csv-enabled');

  // Clear empties the money fields, keeps two weight-1 rows, focuses the bill and invalidates.
  await page.click('#clear-form');
  await waitInvalid('Enter a bill amount greater than 0.');
  await expectValue('#bill', '', 'split-clear-bill');
  await expectValue('#tax-rate', '', 'split-clear-tax');
  await expectValue('#tip-rate', '', 'split-clear-tip');
  await expectParticipants([['', '1'], ['', '1']], 'split-clear-rows');
  await expectText('#participants-count', '2 of 12', 'split-clear-count');
  verify(await page.$eval('#bill', (node) => node === document.activeElement), 'split-clear-focus');
  verify(await page.$eval('#form-status', (node) => node.dataset.state === 'invalid' && node.textContent.includes('Enter a bill amount greater than 0.') && node.textContent.includes('Enter the tax rate from 0 to 100.') && node.textContent.includes('Enter the tip rate from 0 to 100.')), 'split-clear-status');
  await expectInvalid('#bill', 'true', 'split-clear-bill-invalid');
  await expectInvalid('#tax-rate', 'true', 'split-clear-tax-invalid');
  await expectInvalid('#tip-rate', 'true', 'split-clear-tip-invalid');
  await expectDisabled('#download-txt', true, 'split-clear-txt-disabled');
  await expectDisabled('#download-csv', true, 'split-clear-csv-disabled');
  verify(await page.$$eval('#participants .row-remove', (buttons) => buttons.length === 2 && buttons.every((button) => button.disabled)), 'split-clear-remove-disabled');
  await expectDisabled('#add-participant', false, 'split-clear-add-enabled');
  verify(await page.$$eval('#shares-body tr', (rows) => rows.length === 0), 'split-clear-empty-table');

  // Example plus a fifth row with a comma and quotes in the name, then both downloads.
  await page.click('#load-example');
  await waitStatus('Split ready: 4 people share 295.80; largest share 110.93.');
  await page.click('#add-participant');
  await settle(page, () => document.querySelectorAll('#participants .participant-row').length === 5);
  await page.focus('#participant-name-4');
  await page.keyboard.sendCharacter('Dee, "D."');
  await settle(page, () => document.querySelector('#participant-name-4').value === 'Dee, "D."' && document.querySelector('#shares-body tr:last-child th').textContent === 'Dee, "D."');
  await waitStatus('Split ready: 5 people share 295.80; largest share 98.60.');
  verify(await page.$eval('#split-warnings', (node) => node.hidden), 'split-export-no-duplicate-warning');
  await expectRows([
    ['Ada', '3', '33.33%', '98.60'],
    ['Ben', '2', '22.22%', '65.73'],
    ['Cy', '2', '22.22%', '65.73'],
    ['Dee', '1', '11.11%', '32.87'],
    ['Dee, "D."', '1', '11.11%', '32.87'],
  ], 'split-export-rows');
  await expectTotals(['Total (5 people)', '9', '100.00%', '295.80'], 'split-export-totals');
  verify(await page.$eval('#reconcile-note', (node) => node.textContent === 'Shares add up to 295.80, matching bill + tax + tip (295.80) to the cent. 2 rounding cents went to Dee, Dee, "D." for the largest remainders; earlier rows break ties.'), 'split-export-reconcile');

  await page.evaluate(() => {
    window.__splitDownloads = [];
    window.__splitDownloadNames = [];
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      window.__splitDownloads.push(blob);
      return create(blob);
    };
    HTMLAnchorElement.prototype.click = function captureDownload() {
      if (this.download) {
        window.__splitDownloadNames.push(this.download);
        return;
      }
    };
  });

  await page.click('#download-csv');
  await settle(page, () => window.__splitDownloads.length === 1 && document.querySelector('#export-note').textContent === 'CSV download prepared: split-ledger.csv (5 participant rows).');
  const csv = await page.evaluate(async () => ({
    name: window.__splitDownloadNames[0],
    type: window.__splitDownloads[0].type,
    text: await window.__splitDownloads[0].text(),
  }));
  verify(csv.name === 'split-ledger.csv' && csv.type.startsWith('text/csv'), 'split-csv-download-name');
  verify(csv.text === 'participant,weight,percent_of_total,amount\r\nAda,3,33.33,98.60\r\nBen,2,22.22,65.73\r\nCy,2,22.22,65.73\r\nDee,1,11.11,32.87\r\n"Dee, ""D.""",1,11.11,32.87\r\nTotal,9,100.00,295.80\r\n', 'split-csv-content');

  await page.click('#download-txt');
  await settle(page, () => window.__splitDownloads.length === 2 && document.querySelector('#export-note').textContent === 'Text ledger download prepared: split-ledger.txt (5 participant rows).');
  const ledger = await page.evaluate(async () => ({
    name: window.__splitDownloadNames[1],
    type: window.__splitDownloads[1].type,
    text: await window.__splitDownloads[1].text(),
  }));
  verify(ledger.name === 'split-ledger.txt' && ledger.type.startsWith('text/plain'), 'split-txt-download-name');
  const ledgerLines = ledger.text.split('\n');
  verify(ledgerLines.includes('Split Ledger') && ledgerLines.includes('Bill: 240.00') && ledgerLines.includes('Tax (8.25% of the pre-tax bill): 19.80') && ledgerLines.includes('Tip (15% of the pre-tax bill): 36.00') && ledgerLines.includes('Total: 295.80') && ledgerLines.includes('People: 5'), 'split-txt-summary-lines');
  verify(ledger.text.includes('Dee, "D."') && ledger.text.includes('98.60') && ledger.text.includes('33.33%') && ledger.text.includes('Total') && ledger.text.includes('Shares add up to 295.80, matching bill + tax + tip (295.80) to the cent. 2 rounding cents went to Dee, Dee, "D." for the largest remainders; earlier rows break ties.'), 'split-txt-detail');
  verify(await page.$eval('#form-status', (node) => node.dataset.state === 'valid'), 'split-export-keeps-valid');
  await expectDisabled('#download-csv', false, 'split-export-csv-stays-enabled');
  await expectDisabled('#download-txt', false, 'split-export-txt-stays-enabled');

  // A name containing markup stays literal text in the table.
  await replace('#participant-name-4', '<img src=x onerror=alert(1)>');
  await settle(page, () => document.querySelector('#participant-name-4').value === '<img src=x onerror=alert(1)>' && document.querySelector('#shares-body tr:last-child th').textContent === '<img src=x onerror=alert(1)>');
  verify(await page.$eval('#shares-body tr:last-child th', (node) => node.children.length === 0 && node.textContent === '<img src=x onerror=alert(1)>'), 'split-name-plain-text');
  verify(await page.$$eval('#shares-body img, main img', (nodes) => nodes.length === 0), 'split-name-not-html');
  verify(await page.$eval('#split-warnings', (node) => node.hidden), 'split-name-rename-clears-warning');
  await waitStatus('Split ready: 5 people share 295.80; largest share 98.60.');
  await expectRows([
    ['Ada', '3', '33.33%', '98.60'],
    ['Ben', '2', '22.22%', '65.73'],
    ['Cy', '2', '22.22%', '65.73'],
    ['Dee', '1', '11.11%', '32.87'],
    ['<img src=x onerror=alert(1)>', '1', '11.11%', '32.87'],
  ], 'split-markup-row');

  // Duplicate detection ignores case and points at the first spelling.
  await replace('#participant-name-1', 'ADA');
  await settle(page, () => !document.querySelector('#split-warnings').hidden && document.querySelector('#warnings-list').textContent.includes('"Ada"'));
  verify(await page.$$eval('#warnings-list li', (items) => items.length === 1 && items[0].textContent === 'Duplicate name: "Ada" is used more than once. Shares stay in row order; rename one if the export should be unambiguous.'), 'split-duplicate-case-warning');
  verify(await page.$eval('#form-status', (node) => node.dataset.state === 'valid'), 'split-duplicate-case-valid');

  // Load example restores the default ledger once more.
  await page.click('#load-example');
  await waitStatus('Split ready: 4 people share 295.80; largest share 110.93.');
  await expectValue('#bill', '240.00', 'split-final-bill');
  await expectValue('#tax-rate', '8.25', 'split-final-tax');
  await expectValue('#tip-rate', '15', 'split-final-tip');
  await expectParticipants([['Ada', '3'], ['Ben', '2'], ['Cy', '2'], ['Dee', '1']], 'split-final-participants');
  verify(await page.$eval('#split-warnings', (node) => node.hidden), 'split-final-warnings-hidden');
  verify(await page.$$eval('#split-form [aria-invalid="true"]', (nodes) => nodes.length === 0), 'split-final-clears-invalid');
  verify(await page.$$eval('#shares-body img, main img', (nodes) => nodes.length === 0), 'split-final-no-html');
  await expectDisabled('#download-txt', false, 'split-final-txt-enabled');
  await expectDisabled('#download-csv', false, 'split-final-csv-enabled');

  // Upper bound: adding until 12 rows disables the add button and still reconciles.
  for (let index = 0; index < 8; index += 1) await page.click('#add-participant');
  await settle(page, () => document.querySelectorAll('#participants .participant-row').length === 12);
  verify(await page.$eval('#add-participant', (node) => node.disabled), 'split-add-disabled-at-max');
  await expectText('#participants-count', '12 of 12', 'split-max-count');
  await expectText('#split-count', '12 people, 295.80 total', 'split-max-meta');
  await expectTotals(['Total (12 people)', '16', '100.00%', '295.80'], 'split-max-totals');
  verify(await page.$eval('#form-status', (node) => node.dataset.state === 'valid' && node.textContent.startsWith('Split ready: 12 people share 295.80')), 'split-max-valid');
  verify(await page.$$eval('#participants .row-remove', (buttons) => buttons.length === 12 && buttons.every((button) => !button.disabled)), 'split-max-remove-enabled');
  await expectDisabled('#download-csv', false, 'split-max-csv-enabled');

  await page.click('#load-example');
  await waitStatus('Split ready: 4 people share 295.80; largest share 110.93.');
  await expectParticipants([['Ada', '3'], ['Ben', '2'], ['Cy', '2'], ['Dee', '1']], 'split-final-restore-participants');
  await expectDisabled('#add-participant', false, 'split-final-add-enabled');
  await expectDisabled('#download-csv', false, 'split-final-csv-enabled');
  verify(await page.$$eval('#shares-body img, main img', (nodes) => nodes.length === 0), 'split-final-clean-dom');
}
