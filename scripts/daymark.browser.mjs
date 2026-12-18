export default async function daymarkBrowser(page, { check, wait } = {}) {
  const verify = check ?? ((condition, label) => { if (!condition) throw new Error(label); });
  const settle = wait ?? ((target, fn, ...args) => target.waitForFunction(fn, { polling: 50, timeout: 3500 }, ...args));

  const expectText = async (selector, expected, label) => {
    const seen = await page.$eval(selector, (node) => node.textContent.trim());
    await verify(seen === expected, label);
  };
  const expectIncludes = async (selector, fragment, label) => {
    const seen = await page.$eval(selector, (node, value) => node.textContent.includes(value), fragment);
    await verify(seen, label);
  };
  const expectValue = async (selector, expected, label) => {
    const seen = await page.$eval(selector, (node) => node.value);
    await verify(seen === expected, label);
  };
  const expectAttribute = async (selector, attribute, expected, label) => {
    const seen = await page.$eval(selector, (node, name) => node.getAttribute(name), attribute);
    await verify(seen === expected, label);
  };
  const expectChecked = async (selector, expected, label) => {
    const seen = await page.$eval(selector, (node) => node.checked);
    await verify(seen === expected, label);
  };
  const waitState = (state) => settle(page, (expected) => document.querySelector('#form-status')?.dataset.state === expected, state);
  const waitText = (selector, expected) => settle(page, (target, value) => document.querySelector(target)?.textContent.trim() === value, selector, expected);
  const clearedForExport = () => page.evaluate(() => {
    const panel = document.querySelector('#result-panel');
    const buttons = ['#copy-text', '#download-text', '#download-json'].map((selector) => document.querySelector(selector));
    return Boolean(panel?.hidden) && buttons.every((button) => button?.disabled) && document.querySelector('#result-empty')?.hidden === false;
  });
  const exportsEnabled = () => page.$eval('#result-panel', (panel) => !panel.hidden && ['#copy-text', '#download-text', '#download-json'].every((selector) => !document.querySelector(selector).disabled));
  const downloads = () => page.evaluate(async () => Promise.all(window.__daymarkDownloads.map(async (item) => ({ filename: item.filename, type: item.type, text: await item.text }))));
  const replace = async (selector, value, multiline = false) => {
    await page.$eval(selector, (node) => node.focus());
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');
    if (multiline) await page.keyboard.sendCharacter(value);
    else await page.type(selector, value);
  };

  const diffExampleText = [
    'Daymark - date difference',
    'Convention: [start, end) - start included, end excluded',
    'Start: 2025-01-02 (Thursday)',
    'End: 2025-01-15 (Wednesday)',
    'Calendar days: 13',
    'Business days: 8',
    'Weekend days: 4',
    'Holidays in range: 2 (1 weekday, 1 weekend)',
    'Holidays listed: 2025-01-06, 2025-01-11',
    'Holidays in range dates: 2025-01-06, 2025-01-11',
  ].join('\n');
  const shiftSubtractText = [
    'Daymark - business-day move',
    'Operation: subtract',
    'Start: 2025-01-10 (Friday)',
    'Business days: 5',
    'Result: 2025-01-02 (Thursday)',
    'Calendar days: 8',
    'Weekend days skipped: 2',
    'Holidays skipped: 1',
    'Holidays skipped dates: 2025-01-06',
    'Holidays listed: 2025-01-06, 2025-01-11',
  ].join('\n');

  // Initial state: empty ledger, exports locked, difference mode active.
  await verify(await clearedForExport(), 'daymark-initial-export-locked');
  await expectChecked('#mode-difference', true, 'daymark-initial-mode-difference');
  await expectChecked('#op-add', true, 'daymark-initial-operation-add');
  await expectAttribute('#shift-fields', 'hidden', '', 'daymark-initial-shift-hidden');
  await verify(await page.$eval('#shift-start', (node) => node.disabled && document.querySelector('#op-add').disabled), 'daymark-initial-shift-disabled');
  await expectAttribute('#form-status', 'data-state', 'idle', 'daymark-initial-status-idle');

  await page.evaluate(() => {
    window.__daymarkCopied = null;
    window.__daymarkDownloads = [];
    window.__daymarkPendingBlob = null;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (value) => { window.__daymarkCopied = value; } } });
    const createObjectURL = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { window.__daymarkPendingBlob = blob; return createObjectURL(blob); };
    HTMLAnchorElement.prototype.click = function () {
      const blob = window.__daymarkPendingBlob;
      window.__daymarkDownloads.push({ filename: this.download, type: blob ? blob.type : '', text: blob ? blob.text() : Promise.resolve('') });
    };
  });

  // Difference example, live DOM and exports.
  await page.click('#load-example');
  await waitState('ready');
  await waitText('#diff-business', '8');
  await expectValue('#start-date', '2025-01-02', 'daymark-example-start');
  await expectValue('#end-date', '2025-01-15', 'daymark-example-end');
  await expectValue('#holidays', '2025-01-06, 2025-01-11', 'daymark-example-holidays');
  await expectText('#difference-title', '8 business days.', 'daymark-example-title');
  await expectText('#difference-range', 'Thu, 2 Jan 2025 → Wed, 15 Jan 2025', 'daymark-example-range');
  await expectText('#diff-calendar', '13', 'daymark-example-calendar');
  await expectText('#diff-business', '8', 'daymark-example-business');
  await expectText('#diff-weekend', '4', 'daymark-example-weekend');
  await expectText('#diff-holidays', '2', 'daymark-example-holidays-count');
  await expectText('#diff-holidays-note', '1 weekday · 1 weekend', 'daymark-example-holiday-split');
  await expectText('#difference-formula', '13 calendar days = 8 business + 4 weekend + 1 weekday holiday', 'daymark-example-formula');
  await verify(await page.$eval('#result-panel', (panel) => !panel.hidden && panel.getAttribute('aria-labelledby') === 'difference-title' && !document.querySelector('#difference-result').hidden && document.querySelector('#shift-result-panel').hidden), 'daymark-example-difference-panel');
  await verify(await exportsEnabled(), 'daymark-example-exports-enabled');
  await verify(await page.$eval('#form-status', (node) => node.dataset.state === 'ready' && !node.classList.contains('is-error') && node.textContent.includes('Fictional example loaded')), 'daymark-example-status');
  await verify(await page.$eval('#start-date', (node) => node.getAttribute('aria-invalid') === null && document.querySelector('#holidays').getAttribute('aria-invalid') === null), 'daymark-example-no-invalid-marks');

  await page.click('#copy-text');
  await settle(page, () => typeof window.__daymarkCopied === 'string');
  await page.click('#download-text');
  await page.click('#download-json');
  await settle(page, () => window.__daymarkDownloads.length === 2);
  await expectText('#form-status', 'JSON download prepared.', 'daymark-download-status');
  const copiedDiff = await page.evaluate(() => window.__daymarkCopied);
  const firstExports = await downloads();
  await verify(copiedDiff === diffExampleText, 'daymark-copied-difference-text');
  await verify(firstExports[0].filename === 'daymark-difference.txt' && firstExports[0].type === 'text/plain;charset=utf-8' && firstExports[0].text === `${diffExampleText}\n`, 'daymark-downloaded-difference-text');
  const diffJson = JSON.parse(firstExports[1].text);
  await verify(firstExports[1].filename === 'daymark-difference.json' && firstExports[1].type === 'application/json' && firstExports[1].text.endsWith('\n'), 'daymark-downloaded-difference-json-file');
  await verify(diffJson.kind === 'difference' && diffJson.calendarDays === 13 && diffJson.businessDays === 8 && diffJson.weekendDays === 4 && diffJson.holidayCount === 2 && diffJson.weekdayHolidayCount === 1 && diffJson.weekendHolidayCount === 1 && diffJson.listedHolidays.join(',') === '2025-01-06,2025-01-11', 'daymark-downloaded-difference-json-content');

  // Editing clears the result and disables exports; disabled buttons stay inert.
  await replace('#end-date', '2025-01-16');
  await waitState('stale');
  await verify(await clearedForExport(), 'daymark-edit-clears-and-locks');
  await expectIncludes('#form-status', 'previous result was cleared', 'daymark-stale-status');
  await expectIncludes('#form-status', 'calculate again', 'daymark-stale-guidance');
  await verify(await page.evaluate((alreadyCopied) => {
    document.querySelector('#copy-text').click();
    document.querySelector('#download-json').click();
    return window.__daymarkDownloads.length === 2 && window.__daymarkCopied === alreadyCopied;
  }, diffExampleText), 'daymark-disabled-exports-inert');
  await page.click('#calculate');
  await waitState('ready');
  await waitText('#diff-calendar', '14');
  await expectText('#diff-business', '9', 'daymark-edited-business');
  await expectText('#diff-weekend', '4', 'daymark-edited-weekend');
  await expectText('#diff-holidays', '2', 'daymark-edited-holidays');
  await expectText('#difference-range', 'Thu, 2 Jan 2025 → Thu, 16 Jan 2025', 'daymark-edited-range');
  await expectText('#difference-formula', '14 calendar days = 9 business + 4 weekend + 1 weekday holiday', 'daymark-edited-formula');
  await verify(await exportsEnabled(), 'daymark-edited-exports-reenabled');

  // Reversed dates are rejected; Swap dates fixes and recalculates.
  await replace('#start-date', '2025-01-15');
  await replace('#end-date', '2025-01-02');
  await page.click('#calculate');
  await waitState('error');
  await expectIncludes('#form-status', 'End date 2025-01-02 is before start date 2025-01-15', 'daymark-reversed-message');
  await expectIncludes('#form-status', 'Swap the dates', 'daymark-reversed-guidance');
  await verify(await page.$eval('#form-status', (node) => node.classList.contains('is-error')), 'daymark-reversed-error-class');
  await verify(await clearedForExport(), 'daymark-reversed-clears-exports');
  await verify(await page.$eval('#start-date', (node) => node.getAttribute('aria-invalid') === 'true' && document.querySelector('#end-date').getAttribute('aria-invalid') === 'true'), 'daymark-reversed-invalid-marks');
  await page.click('#swap-dates');
  await waitState('ready');
  await waitText('#diff-business', '8');
  await expectValue('#start-date', '2025-01-02', 'daymark-swap-start');
  await expectValue('#end-date', '2025-01-15', 'daymark-swap-end');
  await expectText('#difference-range', 'Thu, 2 Jan 2025 → Wed, 15 Jan 2025', 'daymark-swap-range');
  await verify(await page.$eval('#start-date', (node) => node.getAttribute('aria-invalid') === null && document.querySelector('#end-date').getAttribute('aria-invalid') === null), 'daymark-swap-clears-invalid');
  await verify(await exportsEnabled(), 'daymark-swap-exports-enabled');

  // Invalid calendar dates and invalid holidays clear the result; errors stay inert text.
  await replace('#start-date', '2023-02-29');
  await replace('#end-date', '2024-03-01');
  await page.click('#calculate');
  await waitState('error');
  await expectIncludes('#form-status', '2023-02-29', 'daymark-leap-message-date');
  await expectIncludes('#form-status', 'not a leap year', 'daymark-leap-message-reason');
  await expectAttribute('#start-date', 'aria-invalid', 'true', 'daymark-leap-start-invalid');
  await expectAttribute('#end-date', 'aria-invalid', null, 'daymark-leap-end-valid');
  await verify(await clearedForExport(), 'daymark-leap-clears-exports');

  await replace('#start-date', '2025-01-02');
  await replace('#end-date', '2025-01-15');
  await replace('#holidays', '2025-01-06, <img src=x onerror="window.__daymarkXss=1">');
  await page.click('#calculate');
  await waitState('error');
  await expectIncludes('#form-status', 'Holiday 2', 'daymark-bad-holiday-index');
  await expectIncludes('#form-status', 'YYYY-MM-DD', 'daymark-bad-holiday-guidance');
  await expectAttribute('#holidays', 'aria-invalid', 'true', 'daymark-bad-holiday-invalid');
  await expectAttribute('#end-date', 'aria-invalid', null, 'daymark-bad-holiday-date-valid');
  await verify(await page.evaluate(() => window.__daymarkXss === undefined && document.querySelector('#form-status img') === null), 'daymark-error-text-not-html');
  await verify(await clearedForExport(), 'daymark-bad-holiday-clears-exports');

  await replace('#holidays', '2025-01-06\n2025-02-30', true);
  await page.click('#calculate');
  await waitState('error');
  await expectIncludes('#form-status', 'Holiday 2', 'daymark-multiline-holiday-index');
  await expectIncludes('#form-status', 'February has 28 days', 'daymark-multiline-holiday-reason');
  await expectAttribute('#holidays', 'aria-invalid', 'true', 'daymark-multiline-holiday-invalid');
  await verify(await clearedForExport(), 'daymark-multiline-holiday-clears-exports');

  // Switch to business-day mode.
  await page.click('#mode-shift');
  await settle(page, () => document.querySelector('#mode-shift').checked && document.querySelector('#difference-fields').hidden && !document.querySelector('#shift-fields').hidden);
  await waitState('idle');
  await verify(await page.$eval('#form-status', (node) => !node.classList.contains('is-error') && node.textContent.includes('whole number of business days')), 'daymark-shift-prompt');
  await verify(await clearedForExport(), 'daymark-mode-switch-clears-exports');
  await verify(await page.$eval('#start-date', (node) => node.disabled && document.querySelector('#end-date').disabled && document.querySelector('#swap-dates').disabled && document.querySelector('#shift-start').disabled === false && document.querySelector('#business-days').disabled === false && document.querySelector('#op-subtract').disabled === false), 'daymark-mode-switch-disables-other-group');
  await expectAttribute('#holidays', 'aria-invalid', null, 'daymark-mode-switch-clears-invalid');
  await verify(await page.$eval('.mode-option.is-active input', (node) => node.id === 'mode-shift'), 'daymark-mode-switch-active-card');

  // Shift example: add five business days across a holiday.
  await page.click('#load-example');
  await waitState('ready');
  await waitText('#shift-result-date', '2025-01-10');
  await expectValue('#shift-start', '2025-01-02', 'daymark-shift-example-start');
  await expectValue('#business-days', '5', 'daymark-shift-example-days');
  await expectValue('#holidays', '2025-01-06, 2025-01-11', 'daymark-shift-example-holidays');
  await expectChecked('#op-add', true, 'daymark-shift-example-add');
  await expectText('#shift-result-weekday', 'Friday', 'daymark-shift-example-weekday');
  await expectText('#shift-range', 'Thursday, 2 January 2025 + 5 business days', 'daymark-shift-example-range');
  await expectText('#shift-calendar', '8', 'daymark-shift-example-calendar');
  await expectText('#shift-business', '5', 'daymark-shift-example-business');
  await expectText('#shift-weekend', '2', 'daymark-shift-example-weekend');
  await expectText('#shift-holidays', '1', 'daymark-shift-example-holidays-skipped');
  await expectText('#shift-direction-note', 'forward', 'daymark-shift-example-direction');
  await expectText('#shift-formula', '2025-01-02 → 2025-01-10 moves 8 calendar days: 2 weekend days and 1 weekday holiday skipped.', 'daymark-shift-example-formula');
  await verify(await page.$eval('#result-panel', (panel) => !panel.hidden && panel.getAttribute('aria-labelledby') === 'shift-title' && !document.querySelector('#shift-result-panel').hidden && document.querySelector('#difference-result').hidden), 'daymark-shift-example-panel');
  await verify(await page.$eval('#form-status', (node) => node.dataset.state === 'ready' && !node.classList.contains('is-error') && node.textContent.includes('Fictional example loaded')), 'daymark-shift-example-status');
  await verify(await exportsEnabled(), 'daymark-shift-example-exports-enabled');

  await page.click('#download-json');
  await settle(page, () => window.__daymarkDownloads.length === 3);
  const shiftExports = await downloads();
  const shiftJson = JSON.parse(shiftExports[2].text);
  await verify(shiftExports[2].filename === 'daymark-shift.json' && shiftExports[2].type === 'application/json' && shiftExports[2].text.endsWith('\n'), 'daymark-downloaded-shift-json-file');
  await verify(shiftJson.kind === 'shift' && shiftJson.operation === 'add' && shiftJson.start === '2025-01-02' && shiftJson.businessDays === 5 && shiftJson.result === '2025-01-10' && shiftJson.resultWeekday === 'Friday' && shiftJson.calendarDays === 8 && shiftJson.weekendDaysSkipped === 2 && shiftJson.holidaysSkipped === 1 && shiftJson.holidaysSkippedDates.join(',') === '2025-01-06' && shiftJson.listedHolidays.join(',') === '2025-01-06,2025-01-11', 'daymark-downloaded-shift-json-content');

  // Operation edits clear stale results; subtract five business days across the same holiday.
  await page.click('#op-subtract');
  await waitState('stale');
  await verify(await clearedForExport(), 'daymark-operation-edit-clears');
  await expectChecked('#op-subtract', true, 'daymark-subtract-checked');
  await verify(await page.$eval('#op-subtract', (node) => node.closest('.choice-card').classList.contains('is-active') && !document.querySelector('#op-add').closest('.choice-card').classList.contains('is-active')), 'daymark-operation-active-card');
  await replace('#shift-start', '2025-01-10');
  await page.click('#calculate');
  await waitState('ready');
  await waitText('#shift-result-date', '2025-01-02');
  await expectText('#shift-result-weekday', 'Thursday', 'daymark-subtract-weekday');
  await expectText('#shift-range', 'Friday, 10 January 2025 − 5 business days', 'daymark-subtract-range');
  await expectText('#shift-calendar', '8', 'daymark-subtract-calendar');
  await expectText('#shift-business', '5', 'daymark-subtract-business');
  await expectText('#shift-weekend', '2', 'daymark-subtract-weekend');
  await expectText('#shift-holidays', '1', 'daymark-subtract-holidays');
  await expectText('#shift-direction-note', 'backward', 'daymark-subtract-direction');
  await expectText('#shift-formula', '2025-01-10 → 2025-01-02 moves 8 calendar days: 2 weekend days and 1 weekday holiday skipped.', 'daymark-subtract-formula');
  await expectIncludes('#form-status', 'before 2025-01-10 is 2025-01-02', 'daymark-subtract-status');
  await page.click('#copy-text');
  await settle(page, () => typeof window.__daymarkCopied === 'string' && window.__daymarkCopied.startsWith('Daymark - business-day move'));
  const copiedShift = await page.evaluate(() => window.__daymarkCopied);
  await verify(copiedShift === shiftSubtractText, 'daymark-copied-shift-subtract-text');

  // N = 0 returns the start date unchanged, even on a weekend that is also listed as a holiday.
  await page.click('#op-add');
  await replace('#shift-start', '2025-01-04');
  await replace('#business-days', '0');
  await replace('#holidays', '2025-01-04');
  await page.click('#calculate');
  await waitState('ready');
  await waitText('#shift-result-date', '2025-01-04');
  await expectText('#shift-result-weekday', 'Saturday', 'daymark-zero-weekday');
  await expectText('#shift-range', 'Saturday, 4 January 2025 + 0 business days', 'daymark-zero-range');
  await expectText('#shift-calendar', '0', 'daymark-zero-calendar');
  await expectText('#shift-business', '0', 'daymark-zero-business');
  await expectText('#shift-weekend', '0', 'daymark-zero-weekend');
  await expectText('#shift-holidays', '0', 'daymark-zero-holidays');
  await expectText('#shift-direction-note', 'start unchanged', 'daymark-zero-direction');
  await expectText('#shift-formula', 'N = 0: 2025-01-04 is returned unchanged, even if it falls on a weekend or a holiday.', 'daymark-zero-formula');
  await expectIncludes('#form-status', 'zero business days returns 2025-01-04 unchanged', 'daymark-zero-status');
  await verify(await exportsEnabled(), 'daymark-zero-exports-enabled');

  // Add one business day across a Monday holiday.
  await replace('#shift-start', '2025-01-03');
  await replace('#business-days', '1');
  await replace('#holidays', '2025-01-06');
  await page.click('#calculate');
  await waitState('ready');
  await waitText('#shift-result-date', '2025-01-07');
  await expectText('#shift-result-weekday', 'Tuesday', 'daymark-add-holiday-weekday');
  await expectText('#shift-range', 'Friday, 3 January 2025 + 1 business day', 'daymark-add-holiday-range');
  await expectText('#shift-calendar', '4', 'daymark-add-holiday-calendar');
  await expectText('#shift-business', '1', 'daymark-add-holiday-business');
  await expectText('#shift-weekend', '2', 'daymark-add-holiday-weekend');
  await expectText('#shift-holidays', '1', 'daymark-add-holiday-holidays');
  await expectText('#shift-direction-note', 'forward', 'daymark-add-holiday-direction');
  await expectText('#shift-formula', '2025-01-03 → 2025-01-07 moves 4 calendar days: 2 weekend days and 1 weekday holiday skipped.', 'daymark-add-holiday-formula');

  // Subtract one business day across the same holiday.
  await page.click('#op-subtract');
  await replace('#shift-start', '2025-01-07');
  await page.click('#calculate');
  await waitState('ready');
  await waitText('#shift-result-date', '2025-01-03');
  await expectText('#shift-result-weekday', 'Friday', 'daymark-subtract-holiday-weekday');
  await expectText('#shift-range', 'Tuesday, 7 January 2025 − 1 business day', 'daymark-subtract-holiday-range');
  await expectText('#shift-calendar', '4', 'daymark-subtract-holiday-calendar');
  await expectText('#shift-business', '1', 'daymark-subtract-holiday-business');
  await expectText('#shift-weekend', '2', 'daymark-subtract-holiday-weekend');
  await expectText('#shift-holidays', '1', 'daymark-subtract-holiday-holidays');
  await expectText('#shift-direction-note', 'backward', 'daymark-subtract-holiday-direction');
  await expectIncludes('#form-status', '1 business day before 2025-01-07 is 2025-01-03', 'daymark-subtract-holiday-status');

  // Invalid and out-of-range business-day counts.
  await replace('#business-days', '100001');
  await page.click('#calculate');
  await waitState('error');
  await expectIncludes('#form-status', '0 to 100,000', 'daymark-too-many-days');
  await expectAttribute('#business-days', 'aria-invalid', 'true', 'daymark-too-many-days-invalid');
  await expectAttribute('#shift-start', 'aria-invalid', null, 'daymark-too-many-days-start-valid');
  await verify(await page.$eval('#form-status', (node) => node.classList.contains('is-error')), 'daymark-too-many-days-error-class');
  await verify(await clearedForExport(), 'daymark-too-many-days-clears-exports');

  await replace('#business-days', '1');
  await replace('#shift-start', '0000-01-01');
  await page.click('#calculate');
  await waitState('error');
  await expectIncludes('#form-status', '0000–9999', 'daymark-out-of-range-message');
  await verify(await page.$eval('#shift-start', (node) => node.getAttribute('aria-invalid') === 'true' && document.querySelector('#business-days').getAttribute('aria-invalid') === 'true' && document.querySelector('#holidays').getAttribute('aria-invalid') === null), 'daymark-out-of-range-marks');
  await verify(await clearedForExport(), 'daymark-out-of-range-clears-exports');

  // Example restores the shift mode.
  await page.click('#load-example');
  await waitState('ready');
  await waitText('#shift-result-date', '2025-01-10');
  await expectChecked('#op-add', true, 'daymark-shift-restore-operation');
  await expectChecked('#op-subtract', false, 'daymark-shift-restore-other-operation');
  await expectValue('#shift-start', '2025-01-02', 'daymark-shift-restore-start');
  await expectValue('#business-days', '5', 'daymark-shift-restore-days');
  await verify(await page.$eval('#form-status', (node) => node.dataset.state === 'ready' && !node.classList.contains('is-error') && node.textContent.includes('Fictional example loaded')), 'daymark-shift-restore-status');
  await verify(await page.$eval('#shift-start', (node) => node.getAttribute('aria-invalid') === null && document.querySelector('#business-days').getAttribute('aria-invalid') === null), 'daymark-shift-restore-clears-invalid');
  await verify(await exportsEnabled(), 'daymark-shift-restore-exports');

  // Back to difference mode; example restores the difference mode.
  await page.click('#mode-difference');
  await settle(page, () => document.querySelector('#mode-difference').checked && !document.querySelector('#difference-fields').hidden && document.querySelector('#shift-fields').hidden);
  await waitState('idle');
  await verify(await clearedForExport(), 'daymark-difference-return-clears-exports');
  await verify(await page.$eval('#start-date', (node) => !node.disabled && document.querySelector('#shift-start').disabled && document.querySelector('#op-add').disabled), 'daymark-difference-return-controls');
  await expectIncludes('#form-status', 'end date is excluded', 'daymark-difference-return-prompt');
  await page.click('#load-example');
  await waitState('ready');
  await waitText('#diff-business', '8');
  await expectValue('#start-date', '2025-01-02', 'daymark-difference-restore-start');
  await expectValue('#end-date', '2025-01-15', 'daymark-difference-restore-end');
  await expectText('#difference-range', 'Thu, 2 Jan 2025 → Wed, 15 Jan 2025', 'daymark-difference-restore-range');
  await verify(await page.$eval('#form-status', (node) => node.dataset.state === 'ready' && node.textContent.includes('Fictional example loaded')), 'daymark-difference-restore-status');
  await verify(await exportsEnabled(), 'daymark-difference-restore-exports');

  // Keyboard: type a leap day, Tab to the end date, Enter submits the form.
  await page.$eval('#start-date', (node) => node.focus());
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('2024-02-29');
  await page.keyboard.press('Tab');
  await verify(await page.evaluate(() => document.activeElement?.id === 'end-date'), 'daymark-tab-to-end-date');
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await page.keyboard.type('2024-03-04');
  await page.keyboard.press('Enter');
  await waitState('ready');
  await waitText('#diff-business', '2');
  await expectValue('#start-date', '2024-02-29', 'daymark-keyboard-leap-start');
  await expectValue('#end-date', '2024-03-04', 'daymark-keyboard-end');
  await expectText('#difference-range', 'Thu, 29 Feb 2024 → Mon, 4 Mar 2024', 'daymark-keyboard-range');
  await expectText('#diff-calendar', '4', 'daymark-keyboard-calendar');
  await expectText('#diff-weekend', '2', 'daymark-keyboard-weekend');
  await expectText('#diff-holidays', '0', 'daymark-keyboard-holidays');
  await expectText('#diff-holidays-note', '0 weekday · 0 weekend', 'daymark-keyboard-holiday-split');
  await expectText('#difference-formula', '4 calendar days = 2 business + 2 weekend + 0 weekday holidays', 'daymark-keyboard-formula');
  await expectIncludes('#form-status', '2 business days and 4 calendar days', 'daymark-keyboard-status');
  await verify(await page.$eval('#start-date', (node) => node.getAttribute('aria-invalid') === null && document.querySelector('#end-date').getAttribute('aria-invalid') === null), 'daymark-keyboard-valid-marks');
  await verify(await exportsEnabled(), 'daymark-keyboard-exports-enabled');

  // Keyboard: arrow keys move within the native mode radio group and clear the result.
  await page.$eval('#mode-difference', (node) => node.focus());
  await page.keyboard.press('ArrowDown');
  await settle(page, () => document.querySelector('#mode-shift').checked && !document.querySelector('#shift-fields').hidden && document.querySelector('#difference-fields').hidden);
  await waitState('idle');
  await verify(await page.evaluate(() => document.activeElement?.id === 'mode-shift'), 'daymark-arrow-focus-shift');
  await verify(await clearedForExport(), 'daymark-arrow-clears-exports');
  await expectIncludes('#form-status', 'whole number of business days', 'daymark-arrow-shift-prompt');
  await page.keyboard.press('ArrowUp');
  await settle(page, () => document.querySelector('#mode-difference').checked && !document.querySelector('#difference-fields').hidden && document.querySelector('#shift-fields').hidden);
  await waitState('idle');
  await verify(await page.evaluate(() => document.activeElement?.id === 'mode-difference'), 'daymark-arrow-focus-difference');
  await expectIncludes('#form-status', 'end date is excluded', 'daymark-arrow-difference-prompt');

  // Clear resets fields, mode and output.
  await page.click('#clear');
  await settle(page, () => ['#start-date', '#end-date', '#shift-start', '#business-days', '#holidays'].every((selector) => document.querySelector(selector).value === ''));
  await expectChecked('#mode-difference', true, 'daymark-clear-mode');
  await expectChecked('#op-add', true, 'daymark-clear-operation');
  await verify(await page.$eval('#form-status', (node) => node.dataset.state === 'idle' && node.textContent.startsWith('Cleared.')), 'daymark-clear-status');
  await verify(await clearedForExport(), 'daymark-clear-output');
  await verify(await page.$eval('#shift-start', (node) => node.disabled && document.querySelector('#op-add').disabled && !document.querySelector('#start-date').disabled), 'daymark-clear-controls');
}
