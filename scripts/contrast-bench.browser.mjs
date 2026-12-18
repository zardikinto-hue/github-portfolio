export default async function contrastBench(page, { check, wait }) {
  check(await page.$eval('#contrast-ratio', (node) => node.textContent.trim() === '21.00'), 'contrast-initial-21-to-1');
  check(await page.$eval('#result-normal-aaa', (node) => node.textContent === 'Pass'), 'contrast-initial-aaa-pass');
  check(await page.$eval('#css-output', (node) => node.textContent.includes('--contrast-foreground: #000000')), 'contrast-initial-css-output');

  await page.click('#foreground-hex');
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await page.keyboard.type('#777777');
  await wait(page, () => document.querySelector('#contrast-ratio').textContent.trim() === '4.48');
  check(await page.$eval('#result-normal-aa', (node) => node.textContent === 'Fail'), 'contrast-normal-aa-fails-at-777');
  check(await page.$eval('#result-large-aa', (node) => node.textContent === 'Pass'), 'contrast-large-aa-passes-at-777');
  check(await page.$eval('#result-normal-aaa', (node) => node.textContent === 'Fail' && document.querySelector('#result-large-aaa').textContent === 'Fail'), 'contrast-aaa-fails-at-777');
  const ratioBeforeSwap = await page.$eval('#contrast-ratio', (node) => node.textContent);
  await page.click('#swap-colors');
  check(await page.evaluate(() => document.querySelector('#foreground-hex').value === '#FFFFFF' && document.querySelector('#background-hex').value === '#777777'), 'contrast-swap-values');
  check(await page.$eval('#contrast-ratio', (node, before) => node.textContent === before, ratioBeforeSwap), 'contrast-swap-symmetric-ratio');

  await page.click('#foreground-hex');
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await page.keyboard.type('#12GG00');
  check(await page.$eval('#foreground-hex', (node) => node.getAttribute('aria-invalid') === 'true'), 'contrast-invalid-input-flag');
  check(await page.$eval('#copy-css', (node) => node.disabled) && await page.$eval('#download-css', (node) => node.disabled), 'contrast-invalid-disables-exports');
  check(await page.$eval('#css-output', (node) => node.textContent === ''), 'contrast-invalid-clears-export-preview');
  check(await page.$eval('#specimen', (node) => node.hidden), 'contrast-invalid-hides-stale-specimen');
}
