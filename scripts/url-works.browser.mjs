export default async function urlWorks(page, { check, wait }) {
  check(await page.$eval('#page-title', (node) => node.textContent === 'URL Works'), 'url-works-title');
  check(await page.$eval('#query-rows', (node) => node.children.length === 3), 'url-works-duplicate-query-rows');
  check(await page.$eval('#url-output', (node) => node.textContent.includes('q=red+fox') && node.textContent.includes('tag=one')), 'url-works-inert-output');
  check(await page.$eval('#copy-url-json', (node) => !node.disabled), 'url-works-export-enabled');

  await page.$eval('#query-rows tr:first-child input', (node) => { node.value = 'space key'; node.dispatchEvent(new Event('input', { bubbles: true })); });
  check(await page.$eval('#url-output', (node) => node.textContent.includes('space+key=')), 'url-works-query-encoding');
  await page.click('#add-query');
  check(await page.$eval('#query-rows', (node) => node.children.length === 4), 'url-works-add-row');
  await page.click('#query-rows tr:last-child .quiet-button');
  check(await page.$eval('#query-rows', (node) => node.children.length === 3), 'url-works-remove-row');
  check(await page.evaluate(() => document.activeElement === document.querySelector('#query-rows tr:nth-child(3) input')), 'url-works-remove-keeps-focus');

  await page.$eval('#url-input', (node) => { node.value = ['https:', '//', 'account', ':', 'pass', '@', 'example.test', '/path'].join(''); node.dispatchEvent(new Event('input', { bubbles: true })); });
  await wait(page, () => document.querySelector('#url-status').textContent.includes('credentials'));
  check(await page.$eval('#copy-url-json', (node) => node.disabled && document.querySelector('#url-output').textContent === ''), 'url-works-invalid-clears-export');
  check(await page.$eval('#add-query', (node) => node.disabled), 'url-works-invalid-disables-add');
}
