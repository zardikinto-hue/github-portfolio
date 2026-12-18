export const DIFFDESK_WIDTHS = Object.freeze([360, 768, 1440]);

export default async function diffdeskBrowser(page, { check, wait }) {
  const width = page.viewport()?.width;
  check(DIFFDESK_WIDTHS.includes(width), 'diffdesk-width-not-covered');
  check(await page.$('#before-json') && await page.$('#after-json') && await page.$('#key-field'), 'diffdesk-controls-missing');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1), 'diffdesk-horizontal-overflow');

  await page.click('#load-example');
  await wait(page, () => document.querySelector('#summary-text')?.textContent.includes('5 records'));
  check(await page.$eval('#summary-text', (node) => node.textContent.includes('2 changed') && node.textContent.includes('1 added') && node.textContent.includes('1 removed')), 'diffdesk-example-summary');
  check(await page.$$eval('#result-list .diff-row', (rows) => rows.length === 5 && rows[0].dataset.status === 'changed'), 'diffdesk-difference-first');

  await page.click('.filter[data-filter="changed"]');
  check(await page.$$eval('#result-list .diff-row', (rows) => rows.length === 2 && rows[0].dataset.status === 'changed'), 'diffdesk-filter-changed');
  await page.click('.filter[data-filter="all"]');

  await page.$eval('#before-json', (node) => {
    node.value = '[{"id":"duplicate"},{"id":"duplicate"}]';
    node.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await wait(page, () => document.querySelector('#compare-status')?.textContent.toLowerCase().includes('duplicate'));
  check(await page.$eval('#compare-status', (node) => node.textContent.toLowerCase().includes('duplicate')), 'diffdesk-duplicate-rejection');
  check(await page.$eval('#download-json', (node) => node.disabled) && await page.$eval('#export-actions', (node) => node.dataset.exportReady === 'false'), 'diffdesk-stale-export-disabled');

  const before = '[{"id":"safe","label":"before"}]';
  const after = '[{"id":"safe","label":"<img src=x onerror=alert(1)>"}]';
  await page.$eval('#before-json', (node, value) => { node.value = value; node.dispatchEvent(new Event('input', { bubbles: true })); }, before);
  await page.$eval('#after-json', (node, value) => { node.value = value; node.dispatchEvent(new Event('input', { bubbles: true })); }, after);
  await wait(page, () => document.querySelector('#compare-status')?.textContent.includes('Comparison ready'));
  check(await page.$eval('#result-list', (node) => node.textContent.includes('<img src=x onerror=alert(1)>') && !node.querySelector('img')), 'diffdesk-safe-value-rendering');
  check(await page.$eval('#download-json', (node) => !node.disabled) && await page.$eval('#download-markdown', (node) => !node.disabled) && await page.$eval('#export-actions', (node) => node.dataset.exportReady === 'true'), 'diffdesk-local-export-ready');
  await page.click('#download-json');
  await wait(page, () => document.querySelector('#compare-status')?.textContent.includes('JSON download prepared'));
  await page.click('#download-markdown');
  await wait(page, () => document.querySelector('#compare-status')?.textContent.includes('Markdown download prepared'));
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1), `diffdesk-layout-${width}`);
}
