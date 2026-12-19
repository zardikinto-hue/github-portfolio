export default async function paperdeskBrowser(page, { check, wait }) {
  const originalViewport = page.viewport();
  const set = async (selector, value) => page.$eval(selector, (node, next) => {
    node.value = String(next);
    node.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const text = (selector) => page.$eval(selector, (node) => node.textContent);
  const reset = async () => {
    await page.$eval('#paperdesk-form', (form) => form.reset());
    await wait(page, () => !document.querySelector('#copy-css').disabled);
  };
  try {
    await wait(page, () => !document.querySelector('#copy-css').disabled);
    check((await text('#paper-dimensions')) === '210 × 297 mm', 'paperdesk-default-a4');
    check((await text('#usable-dimensions')) === '190 × 277 mm', 'paperdesk-default-usable');
    check(await page.$eval('#page-preview', (node) => !node.hasAttribute('hidden') && node.getAttribute('role') === 'img' && node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0 && node.querySelector('#paper-rect')?.getBBox().width === 210 && getComputedStyle(node.querySelector('#paper-rect')).fill !== 'none' && document.querySelector('#preview-description').textContent.includes('centered')), 'paperdesk-preview-has-visible-page-and-description');
    await page.select('#orientation', 'landscape');
    check((await text('#paper-dimensions')) === '297 × 210 mm', 'paperdesk-orientation-swaps-dimensions');
    check(await page.$eval('#css-output', (node) => node.value.includes('size: 297mm 210mm;')), 'paperdesk-orientation-updates-css');
    await page.select('#paper-preset', 'letter');
    check((await text('#paper-dimensions')) === '279.4 × 215.9 mm', 'paperdesk-letter-landscape');
    await page.select('#paper-preset', 'legal');
    check((await text('#paper-dimensions')) === '355.6 × 215.9 mm', 'paperdesk-legal-landscape');
    await page.select('#paper-preset', 'tabloid');
    check((await text('#paper-dimensions')) === '431.8 × 279.4 mm', 'paperdesk-tabloid-landscape');
    await page.select('#paper-preset', 'a6');
    check((await text('#paper-dimensions')) === '148 × 105 mm', 'paperdesk-a6-landscape');
    await reset();
    await set('#margin-left', -1);
    check(await page.$eval('#margin-left', (node) => node.getAttribute('aria-invalid') === 'true' && node.getAttribute('aria-describedby').includes('margin-left-error')), 'paperdesk-margin-invalid-described');
    check((await text('#margin-left-error')).length > 0 && (await text('#paperdesk-status')).includes('Correct'), 'paperdesk-margin-error-and-status');
     check(await page.evaluate(() => ['copy-css', 'download-css', 'apply-fit', 'css-output'].every((id) => document.getElementById(id).disabled) && document.querySelector('#css-output').value === '' && document.querySelector('#usable-dimensions').textContent === 'n/a'), 'paperdesk-invalid-clears-stale-results-and-exports');
    check(await page.$eval('#page-preview', (node) => node.hasAttribute('hidden')), 'paperdesk-invalid-hides-stale-preview');
    await set('#margin-left', 200);
    check((await text('#margin-right-error')).includes('less than'), 'paperdesk-combined-margins-reject-zero-usable');
    await set('#margin-left', 10.001);
    check(await page.$eval('#margin-left', (node) => node.getAttribute('aria-invalid') === 'true'), 'paperdesk-excess-decimals-invalid');
    await set('#margin-left', 0);
    await set('#margin-right', 0);
    check((await text('#usable-dimensions')) === '210 × 277 mm', 'paperdesk-zero-margins-valid');
    await reset();
    await set('#scale', 50);
    check((await text('#scaled-dimensions')) === '90 × 125 mm', 'paperdesk-scale-factor');
    await set('#scale', 200);
    check((await text('#paperdesk-status')).includes('170 mm horizontally and 223 mm vertically'), 'paperdesk-overflow-precise');
    check((await text('#remaining-left')) === '-75 mm', 'paperdesk-signed-remaining-margins');
    await set('#content-width', 400);
    await set('#content-height', 100);
    check((await text('#fit-scale')) === '47.5%', 'paperdesk-fit-uses-limiting-axis');
    check(await page.$eval('#scale', (node) => node.value === '200'), 'paperdesk-fit-does-not-mutate-input');
    await page.click('#apply-fit');
    check(await page.$eval('#scale', (node) => node.value === '47.5'), 'paperdesk-explicit-fit-applies-scale');
    check(await page.$eval('#paperdesk-status', (node) => node.dataset.state === 'ready'), 'paperdesk-applied-fit-fits');
    await set('#content-width', 20000);
    await set('#content-height', 20000);
    check(await page.$eval('#apply-fit', (node) => node.disabled) && (await text('#fit-note')).includes('below 10%'), 'paperdesk-out-of-range-fit-not-applied');
    await reset();
    await set('#scale', 400.01);
    check(await page.$eval('#copy-css', (node) => node.disabled), 'paperdesk-scale-bound-blocks-export');
    await reset();
    check(await page.$eval('#css-output', (node) => node.value.includes('@page {\n  size: 210mm 297mm;\n  margin: 10mm 10mm 10mm 10mm;') && node.value.includes('@media print') && node.value.includes('transform: scale(1)')), 'paperdesk-css-export-rules');
    await page.evaluate(() => {
      window.__paperdeskOriginal = {
        clipboard: Object.getOwnPropertyDescriptor(navigator, 'clipboard'),
        createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL, click: HTMLAnchorElement.prototype.click,
      };
      window.__paperdeskCopied = '';
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (value) => { window.__paperdeskCopied = value; } } });
    });
    await page.click('#copy-css');
    await wait(page, () => window.__paperdeskCopied.includes('@page'));
    check((await text('#paperdesk-status')) === 'CSS copied to the clipboard.', 'paperdesk-explicit-copy');
    await page.evaluate(() => {
      window.__paperdeskDownload = null;
      URL.createObjectURL = (blob) => { window.__paperdeskDownload = { blob }; return 'blob:paperdesk-test'; };
      URL.revokeObjectURL = () => {};
      HTMLAnchorElement.prototype.click = function captureDownload() {
        if (this.download === 'paperdesk.css') window.__paperdeskDownload.filename = this.download;
      };
    });
    await page.click('#download-css');
    check(await page.evaluate(async () => window.__paperdeskDownload?.filename === 'paperdesk.css' && window.__paperdeskDownload.blob.type === 'text/css;charset=utf-8' && await window.__paperdeskDownload.blob.text() === document.querySelector('#css-output').value), 'paperdesk-explicit-css-download');
    check((await text('#paperdesk-status')) === 'CSS download started.', 'paperdesk-download-status');
    await page.evaluate(() => { navigator.clipboard.writeText = () => new Promise((resolve) => { window.__paperdeskResolveCopy = resolve; }); });
    await page.click('#copy-css');
    await set('#content-width', '');
    await page.evaluate(async () => { window.__paperdeskResolveCopy(); await Promise.resolve(); });
    check(await page.$eval('#paperdesk-status', (node) => node.dataset.state === 'error') && await page.$eval('#copy-css', (node) => node.disabled), 'paperdesk-stale-copy-cannot-revive-invalid-output');
    await reset();
    await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }); });
    await page.click('#copy-css');
    check(await page.$eval('#css-output', (node) => node === document.activeElement && node.selectionEnd === node.value.length) && (await text('#paperdesk-status')).includes('CSS is selected'), 'paperdesk-clipboard-fallback-selects-css');
    await page.focus('#scale');
    await page.keyboard.press('ArrowUp');
    check(await page.$eval('#scale', (node) => node.value === '100.01'), 'paperdesk-number-field-keyboard');
    check(await page.$eval('#scale', (node) => node === document.activeElement && node.matches(':focus-visible') && getComputedStyle(node).outlineStyle !== 'none'), 'paperdesk-keyboard-focus-is-visible');
    for (const width of [375, 320]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `paperdesk-mobile-${width}-no-horizontal-overflow`);
    }
    check(await page.$eval('#download-css', (node) => !node.disabled && node.getBoundingClientRect().right <= innerWidth), 'paperdesk-mobile-export-ready');
    await reset();
  } finally {
    await page.evaluate(() => {
      const original = window.__paperdeskOriginal;
      if (!original) return;
      if (original.clipboard) Object.defineProperty(navigator, 'clipboard', original.clipboard);
      else delete navigator.clipboard;
      URL.createObjectURL = original.createObjectURL;
      URL.revokeObjectURL = original.revokeObjectURL;
      HTMLAnchorElement.prototype.click = original.click;
      for (const name of ['__paperdeskOriginal', '__paperdeskCopied', '__paperdeskDownload', '__paperdeskResolveCopy']) delete window[name];
    });
    await reset();
    await page.setViewport(originalViewport);
  }
}
