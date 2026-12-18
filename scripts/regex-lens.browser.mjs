export default async function regexLens(page, { check, wait }) {
  check(await page.$eval('#page-title', (node) => node.textContent === 'Regex Lens'), 'regex-title');
  check(await page.$eval('#run-regex', (node) => !node.disabled), 'regex-run-enabled');
  check(await page.$eval('#supported-flags', (node) => node.textContent.includes('g')), 'regex-supported-flags');

  await page.click('#regex-pattern');
  await page.keyboard.type('(?<word>foo)(bar)?');
  await page.$eval('#regex-flags', (node) => { node.focus(); node.select(); });
  await page.keyboard.type('giu');
  await page.click('#regex-sample');
  await page.keyboard.type('A foo, then Foo and food.');
  await page.click('#run-regex');
  await wait(page, () => !document.querySelector('#regex-result').hidden);
  check(await page.$eval('#result-summary', (node) => node.textContent.startsWith('3 matches')), 'regex-three-matches');
  check(await page.$eval('#match-list', (node) => node.textContent.includes('Named captures') && node.textContent.includes('word')), 'regex-named-captures');
  check(await page.$eval('#copy-result-json', (node) => !node.disabled), 'regex-export-enabled');

  await page.$eval('#regex-pattern', (node) => { node.value = '(?=.)'; node.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.$eval('#regex-flags', (node) => { node.value = 'gu'; node.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.$eval('#regex-sample', (node) => { node.value = 'a😀'; node.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#run-regex');
  await wait(page, () => document.querySelector('#result-summary').textContent.startsWith('2 matches'));
  check(await page.$eval('#match-list', (node) => node.textContent.includes('index 1')), 'regex-unicode-zero-length-progress');

  await page.$eval('#regex-pattern', (node) => { node.value = '['; node.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#run-regex');
  await wait(page, () => document.querySelector('#regex-status').textContent.includes('Invalid') || document.querySelector('#regex-status').textContent.includes('unterminated'));
  check(await page.$eval('#copy-result-json', (node) => node.disabled), 'regex-invalid-disables-export');

  await page.$eval('#regex-pattern', (node) => { node.value = '(a+)+$'; node.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.$eval('#regex-flags', (node) => { node.value = ''; node.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.$eval('#regex-sample', (node) => { node.value = 'a'.repeat(12000) + 'x'; node.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#run-regex');
  await wait(page, () => document.querySelector('#regex-status').textContent.includes('Timed out'));
  check(await page.$eval('#regex-result', (node) => node.hidden), 'regex-timeout-clears-result');
  await page.$eval('#regex-pattern', (node) => { node.value = 'a'.repeat(2049); node.dispatchEvent(new Event('input', { bubbles: true })); });
  check(await page.evaluate(() => {
    const pattern = document.querySelector('#regex-pattern');
    const flags = document.querySelector('#regex-flags');
    const sample = document.querySelector('#regex-sample');
    return [pattern, flags, sample].every((field) => !field.hasAttribute('aria-invalid')) && document.querySelector('#regex-status').textContent.includes('Inputs changed');
  }), 'regex-edit-clears-stale-error-state');
  await page.click('#regex-pattern');
  await page.$eval('#regex-pattern', (node) => { node.focus(); node.select(); });
  await page.keyboard.type('(?=(.*))');
  await page.$eval('#regex-flags', (node) => { node.value = 'g'; node.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.$eval('#regex-sample', (node) => { node.value = 'a'.repeat(40000); node.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#run-regex');
  await wait(page, () => document.querySelector('#regex-status').textContent.includes('200,000-character'));
  check(await page.$eval('#copy-result-json', (node) => node.disabled) && await page.$eval('#regex-result', (node) => node.hidden), 'regex-result-budget-rejects-export');
}
