export default async function clampcraftBrowser(page, { check, wait }) {
  const defaultFormula = ['clamp(16px, calc(13.3333', '3333px + 0.74074074vw), 24px)'].join('');
  const replaceNumber = async (selector, value) => {
    await page.focus(selector);
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.type(String(value));
  };

  check(await page.$eval('#min-size', (node) => node.value === '16'), 'clampcraft-default-min-size');
  check(await page.$eval('#max-size', (node) => node.value === '24'), 'clampcraft-default-max-size');
  check(await page.$eval('#css-output', (node, formula) => node.textContent.includes(formula), defaultFormula), 'clampcraft-default-css-formula');
  check(await page.$eval('#copy-css', (node) => !node.disabled) && await page.$eval('#download-css', (node) => !node.disabled), 'clampcraft-default-exports-enabled');

  await page.reload({ waitUntil: 'networkidle0' });
  await page.keyboard.press('Tab');
  check(await page.evaluate(() => document.activeElement.matches('.skip-link')), 'clampcraft-skip-link-keyboard-focus');
  await replaceNumber('#max-size', 32);
  await wait(page, () => document.querySelector('#css-output').textContent.includes(', 32px)'));
  check(await page.$eval('#css-output', (node) => node.textContent.includes('.fluid-value {') && node.textContent.includes('font-size: clamp(')), 'clampcraft-keyboard-edit-generates-rule');

  await page.select('#css-property', 'padding');
  check(await page.$eval('#css-output', (node) => node.textContent.includes('padding: clamp(')), 'clampcraft-property-selection');
  await page.$eval('#preview-viewport', (node) => { node.value = '1440'; node.dispatchEvent(new Event('input', { bubbles: true })); });
  check(await page.$eval('#preview-size', (node) => node.textContent === '32px'), 'clampcraft-preview-reaches-maximum');
  check(await page.$eval('#preview-demo', (node) => node.dataset.property === 'padding' && node.style.getPropertyValue('--preview-size') === '32px'), 'clampcraft-preview-applies-selected-size');

  await replaceNumber('#max-viewport', 320);
  check(await page.$eval('#max-viewport', (node) => node.getAttribute('aria-invalid') === 'true'), 'clampcraft-invalid-range-field-flag');
  check(await page.$eval('#clamp-status', (node) => node.dataset.state === 'error' && node.textContent.includes('Correct the highlighted fields')) &&
    await page.$eval('#max-viewport-error', (node) => node.textContent.includes('Maximum viewport width must be greater than minimum viewport width')), 'clampcraft-invalid-range-field-message');
  check(await page.$eval('#css-output', (node) => node.textContent === '') && await page.$eval('#copy-css', (node) => node.disabled) && await page.$eval('#download-css', (node) => node.disabled), 'clampcraft-invalid-range-clears-and-disables-export');

  await replaceNumber('#max-viewport', 1440);
  await wait(page, () => document.querySelector('#copy-css').disabled === false);

  await replaceNumber('#min-viewport', 3000);
  check(await page.$eval('#copy-css', (node) => node.disabled), 'clampcraft-wide-range-waits-for-upper-end');
  await replaceNumber('#max-viewport', 10000);
  await wait(page, () => document.querySelector('#copy-css').disabled === false);
  check(await page.$eval('#preview-viewport', (node) => node.min === '320' && node.max === '10000'), 'clampcraft-preview-range-expands-to-valid-endpoints');
  await page.$eval('#preview-viewport', (node) => { node.value = '3000'; node.dispatchEvent(new Event('input', { bubbles: true })); });
  check(await page.$eval('#preview-size', (node) => node.textContent === '16px'), 'clampcraft-wide-preview-reaches-minimum');
  await page.$eval('#preview-viewport', (node) => { node.value = '10000'; node.dispatchEvent(new Event('input', { bubbles: true })); });
  check(await page.$eval('#preview-size', (node) => node.textContent === '32px'), 'clampcraft-wide-preview-reaches-maximum');
  await replaceNumber('#min-viewport', 360);
  await replaceNumber('#max-viewport', 1440);
  await wait(page, () => document.querySelector('#copy-css').disabled === false);
  await page.$eval('#preview-viewport', (node) => { node.value = '1440'; node.dispatchEvent(new Event('input', { bubbles: true })); });

  await page.evaluate(() => {
    window.__clampcraftCopyText = '';
    window.__finishClampcraftCopy = null;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText(text) {
        window.__clampcraftCopyText = text;
        return new Promise((resolve) => { window.__finishClampcraftCopy = resolve; });
      },
    } });
  });
  await page.click('#copy-css');
  await wait(page, () => window.__finishClampcraftCopy !== null);
  check(await page.$eval('#copy-css', (node) => node.disabled), 'clampcraft-copy-guard-prevents-overlapping-writes');
  await replaceNumber('#max-size', 30);
  await page.evaluate(() => window.__finishClampcraftCopy());
  await wait(page, () => document.querySelector('#clamp-status').textContent.includes('values changed while copying'));
  check(await page.$eval('#clamp-status', (node) => node.textContent.includes('Copy the current CSS again') && node.dataset.state === 'error'), 'clampcraft-stale-copy-not-reported-as-success');

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('denied'); } } });
    document.execCommand = () => false;
  });
  await page.click('#copy-css');
  await wait(page, () => document.querySelector('#clamp-status').textContent.includes('Copy failed'));
  check(await page.$eval('#clamp-status', (node) => node.dataset.state === 'error'), 'clampcraft-copy-failure-is-reported');
  await page.evaluate(() => { document.execCommand = (command) => command === 'copy'; });
  await page.click('#copy-css');
  await wait(page, () => document.querySelector('#clamp-status').textContent === 'CSS copied to the clipboard.');
  check(await page.$eval('#clamp-status', (node) => node.dataset.state === 'ready'), 'clampcraft-copy-fallback-reports-confirmed-success');
}
