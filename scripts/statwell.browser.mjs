export default async function statwellBrowser(page, { check, wait }) {
  const originalViewport = page.viewport();
  const replace = async (value) => {
    await page.focus('#numbers');
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.type(value);
  };
  const ready = () => wait(page, () => document.querySelector('#statwell-status').dataset.state === 'valid');

  try {
    await ready();
    check(await page.$eval('#out-count', (node) => node.textContent === '11'), 'statwell-default-count');
    check(await page.$eval('#out-median', (node) => node.textContent === '21'), 'statwell-default-median');
    check(await page.$eval('#out-q1', (node) => node.textContent === '16.5'), 'statwell-default-hinge');
    check(await page.evaluate(() => !document.querySelector('#copy-summary').disabled && !document.querySelector('#download-csv').disabled), 'statwell-default-exports-enabled');
    check(await page.$eval('#box-plot', (node) => node.getAttribute('role') === 'img' && node.getAttribute('aria-labelledby') === 'plot-title plot-description'), 'statwell-labeled-svg');
    check(await page.$eval('#distribution-text', (node) => node.textContent.includes('Minimum 12; Q1 16.5; median 21; Q3 27; maximum 42')), 'statwell-default-text-alternative');
    check(await page.evaluate(() => typeof window.Statwell.parseNumbers === 'function' && typeof window.Statwell.summarize === 'function' && typeof window.Statwell.formatNumber === 'function'), 'statwell-browser-pure-api');

    await page.focus('.skip-link');
    await page.keyboard.press('Enter');
    check(await page.evaluate(() => document.activeElement.id === 'main'), 'statwell-keyboard-skip-link');
    await replace('5; 1, 4\n2 3');
    await ready();
    check(await page.evaluate(() => ['out-count', 'out-mean', 'out-median', 'out-q1', 'out-q3'].map((id) => document.getElementById(id).textContent).join('|') === '5|3|3|2|4'), 'statwell-user-input-and-tukey-hinges');
    await page.keyboard.press('Tab');
    check(await page.evaluate(() => document.activeElement.id === 'reset-example'), 'statwell-keyboard-actions-after-input');
    check(await page.$eval('#reset-example', (node) => getComputedStyle(node).outlineStyle !== 'none'), 'statwell-visible-keyboard-focus');

    await replace('1, nope, 2');
    await wait(page, () => document.querySelector('#statwell-status').dataset.state === 'invalid');
    check(await page.$eval('#numbers', (node) => node.getAttribute('aria-invalid') === 'true'), 'statwell-invalid-field');
     check(await page.evaluate(() => [...document.querySelectorAll('.sw-stats dd')].every((node) => node.textContent === 'n/a') && document.querySelector('#summary-text').textContent === 'No summary available.'), 'statwell-invalid-clears-all-stale-results');
    check(await page.evaluate(() => document.querySelector('#copy-summary').disabled && document.querySelector('#download-csv').disabled && document.querySelector('#distribution').hidden), 'statwell-invalid-disables-exports-hides-plot');
    check(await page.$eval('#export-status', (node) => node.textContent === ''), 'statwell-invalid-clears-export-status');

    await replace('7');
    await ready();
    check(await page.$eval('#out-sampleSD', (node) => node.textContent === 'Undefined (n < 2)'), 'statwell-singleton-sample-sd');
    check(await page.$eval('#distribution-text', (node) => node.textContent.includes('All values are equal')), 'statwell-singleton-plot-alternative');
    check(await page.$eval('#plot-box', (node) => node.getAttribute('x') === '300' && node.getAttribute('width') === '0'), 'statwell-singleton-centered-marker');
    await replace('9 9 9 9');
    await ready();
    check(await page.$eval('#out-populationSD', (node) => node.textContent === '0') && await page.$eval('#out-sampleSD', (node) => node.textContent === '0'), 'statwell-equal-data-zero-deviation');

    await page.click('#clear-numbers');
    check(await page.evaluate(() => document.querySelector('#numbers').value === '' && document.activeElement.id === 'numbers' && document.querySelector('#statwell-status').dataset.state === 'empty'), 'statwell-clear-empties-and-focuses');
    check(await page.evaluate(() => document.querySelector('#copy-summary').disabled && document.querySelector('#download-csv').disabled && document.querySelector('#distribution').hidden), 'statwell-empty-disables-results');
    await page.click('#reset-example');
    await ready();
    check(await page.evaluate(() => document.querySelector('#numbers').value === window.Statwell.EXAMPLE && !document.querySelector('#numbers').hasAttribute('aria-invalid')), 'statwell-reset-restores-example');

    const clipboardMocked = await page.evaluate(() => {
      const state = {
        clipboard: Object.getOwnPropertyDescriptor(navigator, 'clipboard'),
        create: URL.createObjectURL, revoke: URL.revokeObjectURL,
        click: HTMLAnchorElement.prototype.click, copied: '', downloaded: null, revoked: false,
      };
      window.__statwellBrowserTest = state;
      let mocked = false;
      try {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { state.copied = text; } } });
        mocked = true;
      } catch { /* Clipboard properties may be locked by a host browser. */ }
      URL.createObjectURL = (blob) => { state.downloaded = { blob }; return 'blob:statwell-browser-test'; };
      URL.revokeObjectURL = (url) => { if (url === 'blob:statwell-browser-test') state.revoked = true; };
      HTMLAnchorElement.prototype.click = function capture() { if (this.download === 'statwell-summary.csv') state.downloaded.filename = this.download; else state.click.call(this); };
      return mocked;
    });
    if (clipboardMocked) {
      await page.click('#copy-summary');
      await wait(page, () => document.querySelector('#export-status').textContent === 'Summary copied.');
      check(await page.evaluate(() => window.__statwellBrowserTest.copied === document.querySelector('#summary-text').textContent && window.__statwellBrowserTest.copied.includes('Tukey hinges')), 'statwell-explicit-copy-full-summary');
      await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('denied'); }; });
      await page.click('#copy-summary');
      await wait(page, () => document.querySelector('#export-status').textContent.includes('Clipboard unavailable'));
      check(await page.$eval('#summary-text', (node) => node.textContent.includes('Count: 11')), 'statwell-copy-failure-manual-summary');
    }
    await page.click('#download-csv');
    await wait(page, () => window.__statwellBrowserTest.revoked);
    check(await page.evaluate(async () => {
      const state = window.__statwellBrowserTest;
      return state.downloaded.filename === 'statwell-summary.csv' && state.downloaded.blob.type === 'text/csv;charset=utf-8' && (await state.downloaded.blob.text()).startsWith('metric,value\r\nCount,11\r\n') && state.revoked;
    }), 'statwell-explicit-csv-download-and-url-cleanup');
    check(await page.$eval('#export-status', (node) => node.textContent === 'CSV download started.'), 'statwell-download-status');

    await replace('1,');
    check(await page.evaluate(() => document.querySelector('#export-status').textContent === '' && document.querySelector('#copy-summary').disabled && document.querySelector('#download-csv').disabled), 'statwell-edits-invalidate-export-status');
    await page.click('#reset-example');
    await ready();
    for (const width of [375, 320]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `statwell-mobile-${width}-no-overflow`);
      check(await page.$eval('#numbers', (node) => node.getBoundingClientRect().right <= innerWidth), `statwell-mobile-${width}-input-fits`);
    }
    await page.$eval('.sw-export details', (node) => { node.open = true; });
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'statwell-mobile-expanded-summary-no-overflow');
  } finally {
    await page.evaluate(() => {
      const state = window.__statwellBrowserTest;
      if (state) {
        if (state.clipboard) Object.defineProperty(navigator, 'clipboard', state.clipboard);
        else delete navigator.clipboard;
        URL.createObjectURL = state.create;
        URL.revokeObjectURL = state.revoke;
        HTMLAnchorElement.prototype.click = state.click;
        delete window.__statwellBrowserTest;
      }
      document.querySelector('#statwell-form')?.reset();
      document.querySelector('.sw-export details').open = false;
      document.activeElement?.blur();
      window.scrollTo(0, 0);
    });
    await page.setViewport(originalViewport);
  }
}
