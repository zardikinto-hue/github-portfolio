export default async function bytewise(page, { check, wait }) {
  check(await page.$eval('#page-title', (node) => node.textContent === 'Bytewise'), 'bytewise-title');
  check(await page.$eval('#duration-value', (node) => node.textContent === '1 minute, 6 seconds'), 'bytewise-initial-duration');
  check(await page.$eval('#byte-count', (node) => node.textContent.includes('700,000,000 bytes')), 'bytewise-decimal-byte-count');

  await page.click('input[name="rate-mode"][value="bytes"]');
  check(await page.$eval('#rate-unit', (node) => [...node.options].some((option) => option.value === 'MiB/s')), 'bytewise-byte-rate-units');
  await page.select('#rate-unit', 'MB/s');
  await page.$eval('#rate-value', (node) => { node.focus(); node.select(); }); await page.keyboard.type('10');
  await wait(page, () => document.querySelector('#duration-value').textContent === '1 minute, 22 seconds');
  check(await page.$eval('#effective-rate', (node) => node.textContent.includes('8.5 MB/s/s') || node.textContent.includes('8.5 MB/s')), 'bytewise-effective-throughput');

  await page.$eval('#efficiency', (node) => { node.focus(); node.select(); }); await page.keyboard.type('0');
  check(await page.$eval('#copy-estimate', (node) => node.disabled), 'bytewise-invalid-efficiency-disables-export');
  check(await page.$eval('#estimate-output', (node) => node.hidden), 'bytewise-invalid-clears-stale-result');
  await page.$eval('#efficiency', (node) => { node.focus(); node.select(); }); await page.keyboard.type('99.99');
  await page.$eval('#file-size', (node) => { node.focus(); node.select(); }); await page.keyboard.type('4.1');
  await wait(page, () => document.querySelector('#byte-count').textContent.startsWith('4,100,000 bytes'));
  check(await page.$eval('#efficiency-readout', (node) => node.textContent === '99.99%'), 'bytewise-exact-efficiency-display');
  await page.click('#load-bytewise-example');
  check(await page.$eval('#download-estimate', (node) => !node.disabled), 'bytewise-example-restores-estimate');
}
