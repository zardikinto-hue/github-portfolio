export default async function hueboard(page, { check, wait }) {
  const originalViewport = page.viewport();
  await page.evaluate(() => { window.__hueboardClipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard'); });
  async function enterSeed(value) {
    await page.focus('#seed-hex');
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.type(value);
  }

  try {
    check(await page.$eval('#token-grid', (node) => node.querySelectorAll('.token-card').length === 11), 'hueboard-initial-eleven-tokens');
    check(await page.$eval('#seed-hex', (node) => node.value === '#0D0F10' && node.getAttribute('aria-invalid') === 'false'), 'hueboard-initial-valid-seed');
    check(await page.$eval('#css-output', (node) => node.textContent.includes('--hueboard-11-foreground:')), 'hueboard-initial-css-variables');
    check(await page.evaluate(() => window.Hueboard.contrastRatio('#000000', '#FFFFFF') === 21), 'hueboard-known-contrast-ratio');

    await enterSeed('#12GG00');
    check(await page.$eval('#seed-hex', (node) => node.getAttribute('aria-invalid') === 'true'), 'hueboard-invalid-aria-flag');
    check(await page.$eval('#copy-css', (node) => node.disabled) && await page.$eval('#download-css', (node) => node.disabled), 'hueboard-invalid-disables-export');
    check(await page.$eval('#token-grid', (node) => node.children.length === 0) && await page.$eval('#css-output', (node) => node.textContent === ''), 'hueboard-invalid-clears-stale-results');
    check(await page.$eval('#seed-error', (node) => !node.hidden), 'hueboard-invalid-error-visible');

    await enterSeed('#167B73');
    await wait(page, () => document.querySelector('#token-grid').children.length === 11);
    check(await page.$eval('#seed-hex', (node) => node.value === '#167B73' && node.getAttribute('aria-invalid') === 'false'), 'hueboard-valid-update');
    check(await page.$eval('#copy-css', (node) => !node.disabled) && await page.$eval('#download-css', (node) => !node.disabled), 'hueboard-valid-enables-export');
    check(await page.$$eval('.token-recommendation', (nodes) => nodes.length === 11 && nodes.every((node) => node.textContent.includes('Recommended:'))), 'hueboard-foreground-recommendations');

    try {
      await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('blocked')) } }));
      await page.focus('#copy-css');
      await page.keyboard.press('Enter');
      await wait(page, () => document.querySelector('#hue-status').textContent.includes('Clipboard access is unavailable'));
      check(true, 'hueboard-copy-reports-unavailable-clipboard');
    } catch {
      check(false, 'hueboard-copy-reports-unavailable-clipboard');
    }

    try {
      await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text) => { window.__hueboardCopied = text; return Promise.resolve(); } } }));
      await page.focus('#copy-css');
      await page.keyboard.press('Enter');
      await wait(page, () => document.querySelector('#hue-status').textContent.includes('copied to the clipboard'));
      check(await page.evaluate(() => window.__hueboardCopied.includes('--hueboard-01:')), 'hueboard-copy-success');
    } catch {
      check(false, 'hueboard-copy-success');
    }

    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => new Promise((resolve) => { window.__hueboardResolveCopy = resolve; }) },
    }));
    await page.focus('#copy-css');
    await page.keyboard.press('Enter');
    await enterSeed('invalid');
    await page.evaluate(() => window.__hueboardResolveCopy());
    await page.evaluate(() => Promise.resolve());
    check(await page.$eval('#hue-status', (node) => node.textContent.includes('Enter a valid #RGB') && !node.textContent.includes('copied')), 'hueboard-stale-copy-does-not-replace-validation');
    await enterSeed('#167B73');
    await wait(page, () => document.querySelector('#token-grid').children.length === 11);

    if (originalViewport) await page.setViewport({ ...originalViewport, width: 390 });
    const noHorizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.body.scrollWidth <= window.innerWidth);
    check(noHorizontalOverflow, 'hueboard-mobile-no-horizontal-overflow');
  } finally {
    if (originalViewport) await page.setViewport(originalViewport);
    await page.$eval('#seed-hex', (node) => { node.value = '#167B73'; node.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.evaluate(() => {
      const descriptor = window.__hueboardClipboardDescriptor;
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else delete navigator.clipboard;
      delete window.__hueboardClipboardDescriptor;
      delete window.__hueboardCopied;
    });
  }

  check(await page.$eval('#token-grid', (node) => node.children.length === 11) && await page.$eval('#seed-hex', (node) => node.value === '#167B73'), 'hueboard-finishes-in-valid-state');
}
