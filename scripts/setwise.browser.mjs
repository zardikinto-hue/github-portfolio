export default async function setwiseBrowser(page, { check, wait }) {
  const originalViewport = page.viewport();
  const setList = async (selector, text) => page.$eval(selector, (node, value) => {
    node.value = value;
    node.dispatchEvent(new Event('input', { bubbles: true }));
  }, text);
  const read = (selector) => page.$eval(selector, (node) => node.value);

  try {
    await page.waitForSelector('#setwise-form');
    check(await page.$eval('#copy-shared', (node) => node.disabled) && await page.$eval('#shared-output', (node) => node.value === ''), 'setwise-empty-state-no-export');
    check(await page.$eval('#left-list', (node) => node.labels.length > 0) && await page.$eval('#right-list', (node) => node.labels.length > 0), 'setwise-labeled-inputs');
    await page.click('#compare-lists');
    check(await page.$eval('#shared-output', (node) => node.placeholder === 'No shared items.') && await page.$eval('#left-entries', (node) => node.textContent === '0') && await page.$eval('#copy-shared', (node) => !node.disabled), 'setwise-empty-lists-are-valid-and-explained');

    await setList('#left-list', ' alpha \nBeta\nshared\nshared\n__proto__\n');
    await setList('#right-list', 'alpha\nbeta\nshared\nshared\nnew\n');
    await page.click('#compare-lists');
    check(await page.$eval('#shared-output', (node) => node.value === 'alpha\nshared'), 'setwise-exact-shared-order');
    check(await page.$eval('#left-only-output', (node) => node.value === 'Beta\n__proto__') && await page.$eval('#right-only-output', (node) => node.value === 'beta\nnew'), 'setwise-separate-sided-results');
    check(await page.$eval('#left-entries', (node) => node.textContent === '5') && await page.$eval('#left-duplicates', (node) => node.textContent === '1') && await page.$eval('#shared-count', (node) => node.textContent === '2'), 'setwise-blank-lines-and-duplicate-counts');
    check(await page.$eval('#setwise-status', (node) => node.dataset.state === 'ready'), 'setwise-live-ready-status');

    await page.click('#case-sensitive');
    check(await page.$eval('#copy-shared', (node) => node.disabled) && await page.$eval('#shared-count', (node) => node.textContent === 'n/a'), 'setwise-option-change-invalidates-results');
    await page.click('#compare-lists');
    check(await page.$eval('#shared-output', (node) => node.value === 'alpha\nBeta\nshared') && await page.$eval('#left-only-output', (node) => node.value === '__proto__') && await page.$eval('#right-only-output', (node) => node.value === 'new'), 'setwise-case-insensitive-match-keeps-first-spelling');

    await setList('#left-list', '<img src=x onerror=alert(1)>\n  space  \nspace');
    await setList('#right-list', 'space');
    await page.click('#compare-lists');
    check(await page.$eval('#shared-output', (node) => node.value === 'space') && await page.$eval('#left-only-output', (node) => node.value === '<img src=x onerror=alert(1)>'), 'setwise-trim-setting-and-text-safe-rendering');
    check(await page.evaluate(() => document.querySelector('#setwise-form').textContent.includes('<img src=x onerror=alert(1)>') === false), 'setwise-user-text-never-enters-markup');
    await page.click('#trim-whitespace');
    await page.click('#compare-lists');
    check(await page.$eval('#left-only-output', (node) => node.value === '<img src=x onerror=alert(1)>\n  space  '), 'setwise-preserves-whitespace-when-trimming-disabled');

    const clipboardMocked = await page.evaluate(() => {
      window.__setwiseTest = { descriptor: Object.getOwnPropertyDescriptor(navigator, 'clipboard'), copied: '', release: null };
      try {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__setwiseTest.copied = text; } } });
        return true;
      } catch { return false; }
    });
    if (clipboardMocked) {
      await page.focus('#copy-left-only');
      await page.keyboard.press('Enter');
      await wait(page, () => document.querySelector('#export-status').textContent === 'List copied.');
      check(await page.evaluate(() => window.__setwiseTest.copied === document.querySelector('#left-only-output').value), 'setwise-keyboard-copy-explicit-output');
      await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('denied'); }; });
      await page.click('#copy-left-only');
      await wait(page, () => document.querySelector('#export-status').textContent.includes('Clipboard unavailable'));
      check(await page.$eval('#left-only-output', (node) => node === document.activeElement && node.selectionEnd === node.value.length), 'setwise-copy-failure-selects-output');
      await page.evaluate(() => {
        navigator.clipboard.writeText = () => new Promise((resolve) => { window.__setwiseTest.release = resolve; });
      });
      await page.click('#copy-shared');
      await wait(page, () => typeof window.__setwiseTest.release === 'function');
      await setList('#left-list', 'changed');
      await page.evaluate(async () => { window.__setwiseTest.release(); await Promise.resolve(); });
      check(await page.$eval('#export-status', (node) => node.textContent === '') && await page.$eval('#copy-shared', (node) => node.disabled), 'setwise-pending-copy-cannot-update-stale-results');
    }

    await setList('#left-list', 'first\nsecond');
    await setList('#right-list', 'first\nthird');
    await page.click('#compare-lists');
    await page.click('#clear-lists');
    check(await page.evaluate(() => document.querySelector('#left-list').value === '' && document.querySelector('#right-list').value === '' && document.activeElement.id === 'left-list' && document.querySelector('#copy-shared').disabled), 'setwise-clear-resets-and-focuses-first-list');

    for (const width of [375, 320]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `setwise-mobile-${width}-no-overflow`);
      check(await page.$eval('#left-list', (node) => Number.parseFloat(getComputedStyle(node).fontSize) >= 16 && node.getBoundingClientRect().right <= innerWidth), `setwise-mobile-${width}-readable-input`);
    }
  } finally {
    await page.evaluate(() => {
      const state = window.__setwiseTest;
      if (state) {
        state.release?.();
        if (state.descriptor) Object.defineProperty(navigator, 'clipboard', state.descriptor);
        else delete navigator.clipboard;
        delete window.__setwiseTest;
      }
      document.querySelector('#left-list').value = '';
      document.querySelector('#right-list').value = '';
      document.activeElement?.blur();
      window.scrollTo(0, 0);
    });
    await page.setViewport(originalViewport);
  }
}
