export default async function semview(page, { check, wait } = {}) {
  const verify = check ?? ((ok, label) => { if (!ok) throw new Error(label); });
  const settle = wait ?? ((target, fn, ...args) => target.waitForFunction(fn, { polling: 50, timeout: 3500 }, ...args));
  const replace = async (selector, text) => {
    await page.$eval(selector, (node) => { node.focus(); node.select(); });
    await page.keyboard.press('Backspace');
    if (text) await page.keyboard.type(text);
  };
  const value = (selector) => page.$eval(selector, (node) => node.value);
  const text = (selector) => page.$eval(selector, (node) => node.textContent);

  verify(await page.evaluate(() => [360, 768, 1440].includes(innerWidth)), 'semview-supported-viewport');
  verify(await page.$eval('html', (node) => node.lang === 'en'), 'semview-lang');
  verify(await text('#page-title') === 'Read the orderinside a version.' || await text('#page-title') === 'Read the order\ninside a version.', 'semview-title');
  verify(await page.$eval('meta[name="description"]', (node) => node.content.includes('SemVer 2.0.0')), 'semview-description');
  verify(await page.$eval('header nav', (node) => [...node.querySelectorAll('a')].map((link) => link.getAttribute('href')).join(',') === 'index.html,tools.html,tools-ru.html'), 'semview-local-nav');
  verify(await page.$eval('.skip-link', (node) => node.getAttribute('href') === '#main'), 'semview-skip-link');
  verify(await page.$eval('label[for="version-a"]', (node) => node.textContent.trim() === 'Version A'), 'semview-label-a');
  verify(await page.$eval('label[for="version-b"]', (node) => node.textContent.trim() === 'Version B'), 'semview-label-b');
  verify(await page.$eval('label[for="version-list"]', (node) => node.textContent.trim() === 'Release list'), 'semview-label-list');
  verify(await page.$eval('#version-a', (node) => node.type === 'text' && !node.hasAttribute('maxlength')), 'semview-native-text-a');
  verify(await page.$eval('#version-b', (node) => node.type === 'text' && !node.hasAttribute('maxlength')), 'semview-native-text-b');
  verify(await page.evaluate(() => [...document.querySelectorAll('button, input, textarea')].every((node) => parseFloat(getComputedStyle(node).fontSize) >= 16) && [...document.querySelectorAll('label')].every((node) => parseFloat(getComputedStyle(node).fontSize) >= 12)), 'semview-control-label-size');

  await settle(page, () => document.querySelector('#compare-result')?.dataset.state === 'valid');
  verify(await value('#version-a') === '2.0.0-rc.1+build.7', 'semview-example-a');
  verify(await value('#version-b') === '2.0.0', 'semview-example-b');
  verify((await text('#compare-verdict')).includes('Version B'), 'semview-release-after-prerelease');
  verify(await text('#compare-expression') === '2.0.0-rc.1+build.7 < 2.0.0', 'semview-precedence-expression');
  verify((await text('#sorted-output')).split('\n').join('|') === '1.9.9|2.0.0-rc.1|2.0.0+build.9|2.0.0|2.0.0+build.1', 'semview-default-sort');
  verify((await text('#sort-status')).includes('skipped 1 blank line'), 'semview-blank-count');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: (value) => { window.__semviewCopiedComparison = value; return Promise.resolve(); } },
  }));
  await page.click('#copy-comparison');
  await settle(page, () => document.querySelector('#compare-status')?.textContent === 'Comparison copied.');
  verify(await page.evaluate(() => window.__semviewCopiedComparison === '2.0.0-rc.1+build.7 < 2.0.0\nVersion B has higher precedence'), 'semview-explicit-comparison-copy');

  await replace('#version-a', '2.0.0+release-a');
  await replace('#version-b', '2.0.0+release-b');
  verify(await page.$eval('#compare-result', (node) => node.dataset.state === 'empty'), 'semview-edit-clears-compare');
  await page.click('#compare-form button[type="submit"]');
  await settle(page, () => document.querySelector('#compare-result')?.dataset.state === 'valid');
  verify(await text('#compare-verdict') === 'Equal precedence', 'semview-build-tie');
  verify(await text('#compare-expression') === '2.0.0+release-a = 2.0.0+release-b', 'semview-build-expression');
  await page.focus('#compare-form button[type="submit"]');
  await page.keyboard.press('Enter');
  await page.click('#clear-comparison');
  verify(await value('#version-a') === '' && await value('#version-b') === '', 'semview-clear-compare-values');
  verify(await page.$eval('#copy-comparison', (node) => node.disabled), 'semview-clear-compare-action');
  verify(await text('#compare-expression') === '—', 'semview-clear-compare-output');
  await page.click('#compare-form button[type="submit"]');
  verify(await page.$eval('#compare-result', (node) => node.dataset.state === 'empty'), 'semview-empty-compare');

  await replace('#version-list', '1.0.0\nwrong\n2.0.0');
  await page.click('#sort-form button[type="submit"]');
  await settle(page, () => document.querySelector('#sort-result')?.dataset.state === 'invalid');
  verify((await text('#sort-status')).includes('Line 2:'), 'semview-malformed-line');
  verify(await text('#sorted-output') === '', 'semview-invalid-clears-sort');
  await replace('#version-list', '2.0.0\n1.0.0\n1.0.0');
  verify(await page.$eval('#sort-result', (node) => node.dataset.state === 'empty'), 'semview-edit-clears-sort');
  await page.click('#sort-form button[type="submit"]');
  await settle(page, () => document.querySelector('#sort-result')?.dataset.state === 'valid');
  verify(await text('#sorted-output') === '1.0.0\n1.0.0\n2.0.0', 'semview-stable-sort');
  verify(await page.$eval('#copy-sorted', (node) => !node.disabled), 'semview-copy-enabled');

  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: () => Promise.reject(new Error('blocked')) },
  }));
  await page.click('#copy-sorted');
  await settle(page, () => document.querySelector('#sort-status')?.textContent === 'Clipboard access failed. Use the download instead.');
  verify(await text('#sort-status') === 'Clipboard access failed. Use the download instead.', 'semview-clipboard-failure');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => new Promise((resolve) => { window.__resolveSemviewClipboard = resolve; }) },
    });
  });
  await page.click('#copy-sorted');
  await replace('#version-list', '3.0.0');
  verify(await text('#sort-status') === 'Edited release list. Sort again to refresh the ledger.', 'semview-clipboard-race-edit');
  await page.evaluate(() => window.__resolveSemviewClipboard());
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)));
  verify(await text('#sort-status') === 'Edited release list. Sort again to refresh the ledger.', 'semview-clipboard-race-safe');

  await page.click('#clear-sort');
  verify(await value('#version-list') === '' && await text('#sorted-output') === '', 'semview-clear-sort');
  verify(await page.$eval('#download-sorted', (node) => node.disabled), 'semview-clear-download');
  await page.click('#sort-form button[type="submit"]');
  verify(await page.$eval('#sort-result', (node) => node.dataset.state === 'empty') && (await text('#sort-status')).includes('at least one'), 'semview-empty-sort');
  await page.click('#load-example');
  await settle(page, () => document.querySelector('#compare-result')?.dataset.state === 'valid');

  await page.evaluate(() => {
    window.__semviewFiles = [];
    const nativeCreate = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const item = { type: blob.type, size: blob.size, body: null };
      window.__semviewFiles.push(item);
      blob.text().then((body) => { item.body = body; });
      return nativeCreate(blob);
    };
  });
  await page.click('#download-sorted');
  await settle(page, () => window.__semviewFiles?.[0]?.body !== null);
  verify(await page.$eval('body', (node) => window.__semviewFiles.length === 1 && window.__semviewFiles[0].type === 'text/plain;charset=utf-8'), 'semview-download-mime');
  verify(await page.evaluate(() => window.__semviewFiles[0].body === document.querySelector('#sorted-output').textContent && window.__semviewFiles[0].size === new TextEncoder().encode(window.__semviewFiles[0].body).length), 'semview-download-bytes');

  await page.click('#clear-comparison');
  await page.focus('#version-a');
  await page.keyboard.type('1.0.0');
  await page.focus('#version-b');
  await page.keyboard.type('1.0.0');
  await page.focus('#compare-form button[type="submit"]');
  await page.keyboard.press('Enter');
  await settle(page, () => document.querySelector('#compare-result')?.dataset.state === 'valid');
  verify(await text('#compare-verdict') === 'Equal precedence', 'semview-keyboard-submit');
  verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1), 'semview-no-horizontal-overflow');
}
