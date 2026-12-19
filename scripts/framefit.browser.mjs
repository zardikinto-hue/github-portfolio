export default async function framefitBrowser(page, { check, wait }) {
  const originalViewport = page.viewport();
  const replaceValue = async (selector, value) => {
    await page.focus(selector);
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.type(String(value));
  };

  try {
  await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  check(await page.evaluate(() => document.activeElement.matches('.skip-link')), 'framefit-skip-link-keyboard-focus');
  check(await page.$eval('#framefit-status', (node) => node.dataset.state === 'ready'), 'framefit-default-valid-status');
  check(await page.$eval('#css-output', (node) => node.textContent.includes('aspect-ratio: 4 / 3;') && node.textContent.includes('object-fit: cover;')), 'framefit-default-css-target-ratio');
  check(await page.$eval('#copy-css', (node) => !node.disabled) && await page.$eval('#download-css', (node) => !node.disabled), 'framefit-valid-export-actions-enabled');
  check(await page.$eval('#preview-frame', (node) => node.dataset.mode === 'cover' && node.getAttribute('role') === 'img'), 'framefit-procedural-preview-is-labeled');

  const modeExpected = {
    contain: ['640 × 360 px', '0 px horizontal · 0 px vertical'],
    cover: ['853.33 × 480 px', '213.33 px horizontal · 0 px vertical'],
    fill: ['640 × 480 px', '0 px horizontal · 0 px vertical'],
    none: ['1600 × 900 px', '960 px horizontal · 420 px vertical'],
    'scale-down': ['640 × 360 px', '0 px horizontal · 0 px vertical'],
  };
  for (const [mode, [size, overflow]] of Object.entries(modeExpected)) {
    await page.select('#fit-mode', mode);
    check(await page.$eval('#rendered-size', (node, expected) => node.textContent === expected, size), `framefit-${mode}-rendered-size`);
    check(await page.$eval('#crop-overflow', (node, expected) => node.textContent === expected, overflow), `framefit-${mode}-crop-overflow`);
    check(await page.$eval('#css-output', (node, expected) => node.textContent.includes(`object-fit: ${expected};`), mode), `framefit-${mode}-css`);
  }

  await page.select('#fit-mode', 'cover');
  await replaceValue('#source-width', 1200);
  check(await page.$eval('#rendered-size', (node) => node.textContent === '640 × 480 px'), 'framefit-source-dimension-change-updates-geometry');
  await replaceValue('#source-width', 1600);
  await replaceValue('#box-width', 800);
  await replaceValue('#box-height', 600);
  check(await page.$eval('#css-output', (node) => node.textContent.includes('aspect-ratio: 4 / 3;')), 'framefit-target-dimensions-update-ratio');
  check(await page.$eval('#rendered-size', (node) => node.textContent === '1066.67 × 600 px'), 'framefit-target-dimensions-update-rendered-size');
  await replaceValue('#box-width', 640);
  await replaceValue('#box-height', 480);

  await replaceValue('#position-x', 0);
  await replaceValue('#position-y', 100);
  check(await page.$eval('#css-output', (node) => node.textContent.includes('object-position: 0% 100%;')), 'framefit-position-css-percentages');
  check(await page.$eval('#preview-frame', (node) => node.dataset.positionX === '0' && node.dataset.positionY === '100'), 'framefit-position-updates-specimen-preview');
  check(await page.$eval('#focal-position', (node) => node.textContent === '0% × 100%'), 'framefit-position-readout');

  await replaceValue('#source-width', 0);
  check(await page.$eval('#source-width', (node) => node.getAttribute('aria-invalid') === 'true'), 'framefit-invalid-field-flag');
  check(await page.$eval('#source-width-error', (node) => node.textContent.includes('greater than zero')), 'framefit-invalid-field-message');
  check(await page.$eval('#framefit-status', (node) => node.dataset.state === 'error'), 'framefit-invalid-live-status');
  check(await page.$eval('#css-output', (node) => node.textContent === '') && await page.$eval('#copy-css', (node) => node.disabled) && await page.$eval('#download-css', (node) => node.disabled), 'framefit-invalid-clears-css-and-disables-exports');
  check(await page.$eval('#preview-placeholder', (node) => !node.hidden), 'framefit-invalid-hides-preview-art');

  await replaceValue('#source-width', 1600);
  await replaceValue('#position-x', 101);
  check(await page.$eval('#position-x', (node) => node.getAttribute('aria-invalid') === 'true'), 'framefit-position-bound-is-validated');
  check(await page.$eval('#copy-css', (node) => node.disabled) && await page.$eval('#download-css', (node) => node.disabled), 'framefit-invalid-position-blocks-export');
  await replaceValue('#position-x', 50);
  await page.select('#fit-mode', 'cover');
  await wait(page, () => document.querySelector('#copy-css').disabled === false);

  await page.evaluate(() => {
    window.__framefitCopied = '';
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__framefitCopied = text; } } });
  });
  await page.click('#copy-css');
  await wait(page, () => window.__framefitCopied.includes('object-fit: cover;'));
  check(await page.$eval('#framefit-status', (node) => node.textContent === 'CSS copied to the clipboard.'), 'framefit-explicit-copy-reports-success');

  await page.evaluate(() => {
    window.__framefitDownload = null;
    window.URL.createObjectURL = (blob) => {
      window.__framefitDownload = { blob, revoked: false };
      return 'blob:framefit-test';
    };
    window.URL.revokeObjectURL = () => { if (window.__framefitDownload) window.__framefitDownload.revoked = true; };
    HTMLAnchorElement.prototype.click = function captureDownload() {
      if (this.download === 'framefit.css') window.__framefitDownload.filename = this.download;
    };
  });
  await page.click('#download-css');
  check(await page.evaluate(() => window.__framefitDownload?.filename === 'framefit.css' && window.__framefitDownload.blob instanceof Blob), 'framefit-explicit-download-creates-css-file');
  check(await page.$eval('#framefit-status', (node) => node.textContent === 'CSS download started.'), 'framefit-download-status');

  await page.setViewport({ ...originalViewport, width: 375, height: 812 });
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.body.scrollWidth <= window.innerWidth), 'framefit-mobile-has-no-horizontal-overflow');
  check(await page.$eval('#copy-css', (node) => node.getBoundingClientRect().width <= window.innerWidth), 'framefit-mobile-export-controls-fit');
  } finally {
    await page.setViewport(originalViewport);
  }
}
