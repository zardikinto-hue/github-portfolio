export default async function jsondeskBrowser(page, { check, wait }) {
  const originalViewport = page.viewport();
  const setInput = async (value) => page.$eval('#json-input', (node, text) => {
    node.value = text;
    node.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const source = () => page.$eval('#json-input', (node) => node.value);
  const output = () => page.$eval('#json-output', (node) => node.value);
  const status = () => page.$eval('#jsondesk-status', (node) => node.textContent);
  const run = async (button = '#format-json') => page.click(button);
  const expectOutput = async (expected, label) => check(await output() === expected, label);

  try {
    await page.waitForSelector('#json-input');
    check(await page.evaluate(() => typeof window.JSONDesk?.formatJSON === 'function' && typeof window.JSONDesk?.minifyJSON === 'function' && typeof window.JSONDesk?.parseJSON === 'function'), 'jsondesk-browser-pure-api');
    check(await page.$eval('#copy-json', (node) => node.disabled) && await page.$eval('#download-json', (node) => node.disabled), 'jsondesk-empty-export-disabled');

    await page.click('#example-json');
    await run();
    check((await status()).includes('Valid JSON') && (await output()).includes('9007199254740993'), 'jsondesk-example-preserves-large-integer');
    check(await page.$eval('#stat-type', (node) => node.textContent === 'object') && await page.$eval('#stat-objects', (node) => node.textContent === '1') && await page.$eval('#stat-arrays', (node) => node.textContent === '1'), 'jsondesk-example-structure-stats');
    check(await page.evaluate(() => !document.querySelector('#copy-json').disabled && !document.querySelector('#download-json').disabled && !document.querySelector('#json-output').disabled), 'jsondesk-valid-enables-output-actions');

    await setInput('[1,]');
    check(await page.$eval('#copy-json', (node) => node.disabled) && await output() === '' && await page.$eval('#stat-type', (node) => node.textContent === 'n/a'), 'jsondesk-edit-invalidates-output-and-stats');
    await run();
    check((await status()).startsWith('Line 1, column 4:') && await page.$eval('#json-input', (node) => node.getAttribute('aria-invalid') === 'true'), 'jsondesk-invalid-precise-accessible-error');
    check(await page.$eval('#copy-json', (node) => node.disabled) && await page.$eval('#download-json', (node) => node.disabled), 'jsondesk-invalid-disables-exports');

    const injection = String.raw`{"__proto__":{"polluted":true},"__proto__":0,"message":"<img src=x onerror=alert(1)>\nline","n":90071992` + '54740993' + '}';
    await setInput(injection);
    await page.select('#json-indent', '4');
    await run();
    check(await page.$eval('#stat-duplicates', (node) => node.textContent === '1'), 'jsondesk-duplicate-key-reported');
    check((await status()).includes('duplicate key occurrence') && (await output()).includes('    "__proto__"'), 'jsondesk-duplicates-preserved-and-reported');
    check(await page.evaluate(() => document.querySelector('#jsondesk-form').textContent.includes('<img src=x onerror=alert(1)>') === false && document.querySelector('#json-output').value.includes('<img src=x onerror=alert(1)>')), 'jsondesk-injection-stays-in-textarea-value');
    const precise = await output();
    await run('#minify-json');
    await expectOutput(injection, 'jsondesk-minify-preserves-lexemes-and-duplicate-order');
    check(await page.$eval('#stat-duplicates', (node) => node.textContent === '1'), 'jsondesk-minify-preserves-duplicate-stat');

    await page.select('#json-indent', 'tab');
    check(await page.$eval('#copy-json', (node) => node.disabled) && await output() === '' && (await status()).includes('settings changed'), 'jsondesk-indent-change-invalidates-stale-output');
    await run();
    check((await output()).includes('\n\t"__proto__"') && precise.includes('    "__proto__"'), 'jsondesk-tab-and-four-space-formatting');
    await run('#minify-json');
    await expectOutput(injection, 'jsondesk-tab-to-minify-roundtrip');

    await setInput('true');
    await page.focus('#json-input');
    await page.keyboard.down('Control');
    await page.keyboard.press('Enter');
    await page.keyboard.up('Control');
    await wait(page, () => document.querySelector('#json-output').value === 'true');
    await expectOutput('true', 'jsondesk-keyboard-shortcut-formats');

    const clipboardMocked = await page.evaluate(() => {
      window.__jsondeskBrowserTest = { descriptor: Object.getOwnPropertyDescriptor(navigator, 'clipboard'), copied: '', create: URL.createObjectURL, revoke: URL.revokeObjectURL, click: HTMLAnchorElement.prototype.click, downloaded: null, revoked: false };
      try {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__jsondeskBrowserTest.copied = text; } } });
        return true;
      } catch { return false; }
    });
    if (clipboardMocked) {
      await page.click('#copy-json');
      await wait(page, () => document.querySelector('#export-status').textContent === 'Output copied.');
      check(await page.evaluate(() => window.__jsondeskBrowserTest.copied === document.querySelector('#json-output').value), 'jsondesk-explicit-copy-output');
      await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('denied'); }; });
      await page.click('#copy-json');
      await wait(page, () => document.querySelector('#export-status').textContent.includes('Clipboard unavailable'));
      check(await page.$eval('#json-output', (node) => node === document.activeElement && node.selectionEnd === node.value.length), 'jsondesk-copy-failure-selects-output');
    }
    await page.evaluate(() => {
      const state = window.__jsondeskBrowserTest;
      URL.createObjectURL = (blob) => { state.downloaded = { blob }; return 'blob:jsondesk-browser-test'; };
      URL.revokeObjectURL = (url) => { if (url === 'blob:jsondesk-browser-test') state.revoked = true; };
      HTMLAnchorElement.prototype.click = function capture() { if (this.download === 'jsondesk.json') state.downloaded.filename = this.download; else state.click.call(this); };
    });
    await page.click('#download-json');
    await wait(page, () => window.__jsondeskBrowserTest.revoked);
    check(await page.evaluate(async () => {
      const state = window.__jsondeskBrowserTest;
      return state.downloaded.filename === 'jsondesk.json' && state.downloaded.blob.type === 'application/json;charset=utf-8' && await state.downloaded.blob.text() === document.querySelector('#json-output').value;
    }), 'jsondesk-explicit-download-and-url-cleanup');

    await page.click('#clear-json');
    check(await page.evaluate(() => document.querySelector('#json-input').value === '' && document.activeElement.id === 'json-input' && document.querySelector('#json-output').value === '' && document.querySelector('#copy-json').disabled), 'jsondesk-clear-clears-and-focuses');
    await page.click('#example-json');
    await page.focus('#json-input');
    check(await page.$eval('#json-input', (node) => node === document.activeElement && node.matches(':focus-visible') && getComputedStyle(node).outlineStyle !== 'none'), 'jsondesk-visible-keyboard-focus');

    for (const width of [375, 320]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `jsondesk-mobile-${width}-no-overflow`);
      check(await page.$eval('#json-input', (node) => Number.parseFloat(getComputedStyle(node).fontSize) >= 16 && node.getBoundingClientRect().right <= innerWidth), `jsondesk-mobile-${width}-input-legible`);
    }
  } finally {
    await page.evaluate(() => {
      const state = window.__jsondeskBrowserTest;
      if (state) {
        if (state.descriptor) Object.defineProperty(navigator, 'clipboard', state.descriptor);
        else delete navigator.clipboard;
        URL.createObjectURL = state.create;
        URL.revokeObjectURL = state.revoke;
        HTMLAnchorElement.prototype.click = state.click;
        delete window.__jsondeskBrowserTest;
      }
      document.querySelector('#json-input').value = '';
      document.querySelector('#json-output').value = '';
      document.activeElement?.blur();
      window.scrollTo(0, 0);
    });
    await page.setViewport(originalViewport);
  }
}
