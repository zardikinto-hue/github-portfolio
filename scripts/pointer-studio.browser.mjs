export default async function pointerStudio(page, { check, wait }) {
  const originalViewport = page.viewport();
  const setField = async (selector, value) => page.$eval(selector, (node, text) => {
    node.value = text;
    node.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const status = () => page.$eval('#pointer-status', (node) => node.textContent);
  const analyze = () => page.click('#analyze-pointer');

  try {
    await page.setJavaScriptEnabled(false);
    await page.reload({ waitUntil: 'domcontentloaded' });
    check(await page.evaluate(() => [...document.querySelectorAll('#json-input, #pointer-input, #analyze-pointer, #load-pointer-example, #clear-pointer')].every((node) => node.disabled && !node.hasAttribute('name'))), 'pointer-studio-no-js-controls-disabled-and-unnamed');
    await page.setJavaScriptEnabled(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#analyze-pointer:not(:disabled)');
    check(await page.evaluate(() => typeof window.PointerStudio?.inspectPointer === 'function'), 'pointer-studio-api-available');

    await page.click('#load-pointer-example');
    check(await page.$eval('#pointer-input', (node) => node.value === '/samples/0/a~1b'), 'pointer-studio-example-restores-pointer');
    check(await page.$eval('#result-label', (node) => node.textContent === 'Path found') && await page.$eval('#stat-node-type', (node) => node.textContent === 'object'), 'pointer-studio-example-inspected');
    check(await page.evaluate(() => !document.querySelector('#report-result').hidden && !document.querySelector('#report-result').textContent.includes('Harbor light')), 'pointer-studio-report-hides-selected-value');
    check(await page.$eval('#stat-document-nodes', (node) => Number(node.textContent) > 0) && await page.$eval('#stat-document-depth', (node) => Number(node.textContent) > 0), 'pointer-studio-document-shape-counts');

    await setField('#pointer-input', '');
    check(await page.$eval('#report-result', (node) => node.hidden) && await status().then((text) => text.includes('Inputs changed')), 'pointer-studio-pointer-edit-clears-stale-report');
    await analyze();
    check(await page.$eval('#result-label', (node) => node.textContent === 'Path found') && await page.$eval('#segment-count', (node) => node.textContent === '0 segments') && await page.$eval('#stat-node-type', (node) => node.textContent === 'object'), 'pointer-studio-empty-pointer-selects-root');

    await setField('#pointer-input', '/samples/8/a~1b');
    await analyze();
    check(await page.$eval('#result-label', (node) => node.textContent === 'Path missing') && await page.$eval('#stat-matched-segments', (node) => node.textContent === '1'), 'pointer-studio-array-index-missing');

    await setField('#pointer-input', '/samples/0/a~1b');
    await analyze();
    await setField('#json-input', '{"safe":"private-marker"}');
    check(await page.$eval('#report-result', (node) => node.hidden) && await page.evaluate(() => !document.querySelector('#report-result').textContent.includes('private-marker')), 'pointer-studio-json-edit-clears-stale-report');
    await setField('#json-input', '{"<img src=x onerror=alert(1)>":1}');
    await setField('#pointer-input', '/<img src=x onerror=alert(1)>');
    await analyze();
    check(await page.$eval('#segment-list', (node) => node.querySelectorAll('img').length === 0 && node.textContent.includes('<img src=x onerror=alert(1)>')), 'pointer-studio-markup-looking-key-rendered-as-text');
    check(await page.evaluate(() => !document.querySelector('#report-result').textContent.includes(':1')), 'pointer-studio-report-omits-selected-value');

    await setField('#pointer-input', '/~2');
    await analyze();
    check(await page.$eval('#report-result', (node) => node.hidden) && (await status()).startsWith('Inspection failed'), 'pointer-studio-invalid-tilde-fails-without-stale-report');
    await setField('#json-input', '{"unfinished":');
    await setField('#pointer-input', '');
    await analyze();
    check(await page.$eval('#report-result', (node) => node.hidden) && (await status()).startsWith('Inspection failed'), 'pointer-studio-malformed-json-fails-without-stale-report');

    await setField('#json-input', 'null');
    await setField('#pointer-input', '');
    await page.focus('#pointer-input');
    await page.keyboard.press('Enter');
    await wait(page, () => document.querySelector('#result-label').textContent === 'Path found');
    check(await page.$eval('#stat-root-type', (node) => node.textContent === 'null') && await page.$eval('#stat-node-type', (node) => node.textContent === 'null'), 'pointer-studio-enter-runs-primary-action');

    await setField('#json-input', `${' '.repeat(100_000)}null`);
    await analyze();
    check((await status()).startsWith('Inspection failed'), 'pointer-studio-input-unit-limit');
    await setField('#json-input', 'null');
    await setField('#pointer-input', `/${'x'.repeat(2_000)}`);
    await analyze();
    check((await status()).startsWith('Inspection failed'), 'pointer-studio-pointer-unit-limit');
    await setField('#pointer-input', '/x'.repeat(101));
    await analyze();
    check((await status()).startsWith('Inspection failed'), 'pointer-studio-segment-limit');
    await setField('#pointer-input', '');
    await setField('#json-input', `${'['.repeat(65)}0${']'.repeat(65)}`);
    await analyze();
    check((await status()).startsWith('Inspection failed'), 'pointer-studio-depth-limit');
    await setField('#json-input', `[${Array(10_000).fill('0').join(',')}]`);
    await analyze();
    check((await status()).startsWith('Inspection failed'), 'pointer-studio-node-limit');

    for (const width of [375, 320]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `pointer-studio-mobile-${width}-no-overflow`);
      check(await page.$eval('#pointer-input', (node) => Number.parseFloat(getComputedStyle(node).fontSize) >= 16 && node.getBoundingClientRect().right <= innerWidth), `pointer-studio-mobile-${width}-input-legible`);
    }

    await page.click('#load-pointer-example');
    check(await page.$eval('#report-result', (node) => !node.hidden) && await page.$eval('#pointer-input', (node) => node.value === '/samples/0/a~1b'), 'pointer-studio-final-example-ready-for-capture');
  } finally {
    await page.setJavaScriptEnabled(true).catch(() => {});
    await page.setViewport(originalViewport).catch(() => {});
  }
}
