export default async function textLoom(page, {check}) {
  await page.click('#load-text-example');
  check(await page.$eval('#text-result', node => node.value === 'Harbor\nField notes\nSmall signals'), 'text-clean-example');
  await page.select('#letter-case', 'lower');
  await page.click('#sort-lines');
  await page.select('#output-format', 'numbered');
  check(await page.$eval('#text-result', node => node.value === '1. field notes\n2. harbor\n3. small signals'), 'text-transformation-order');
  check(await page.$eval('#download-text', node => !node.disabled), 'text-export-ready');
  await page.click('#clear-text');
  check(await page.$eval('#text-result', node => node.value === '') && await page.$eval('#download-text', node => node.disabled), 'text-clear-invalidates-export');
  await page.type('#text-source', '<img src=x onerror=alert(1)>');
  check(await page.$eval('#text-result', node => node.value.includes('<img')) && await page.$$eval('main img', nodes => nodes.length === 0), 'text-keeps-markup-literal');
}
