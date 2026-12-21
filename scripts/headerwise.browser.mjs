export default async function headerwiseBrowser(page, { check, wait } = {}) {
  const verify = check ?? ((ok, label) => { if (!ok) throw new Error(label); });
  const settle = wait ?? ((target, predicate) => target.waitForFunction(predicate, { polling: 50, timeout: 3500 }));
  const originalViewport = page.viewport();
  const pageErrors = [];
  const consoleProblems = [];
  const externalRequests = [];
  const failedRequests = [];
  const pageUrl = new URL(page.url());
  const onPageError = (error) => pageErrors.push(error.message);
  const onConsole = (message) => { if (message.type() === 'error' || message.type() === 'warning') consoleProblems.push(`${message.type()}: ${message.text()}`); };
  const onRequest = (request) => {
    try {
      const url = new URL(request.url());
      if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== pageUrl.origin) externalRequests.push(url.origin);
    } catch {}
  };
  const onRequestFailed = (request) => failedRequests.push(request.failure()?.errorText || 'request-failed');
  const pages = [page];
  const attach = (target) => {
    target.on('pageerror', onPageError);
    target.on('console', onConsole);
    target.on('request', onRequest);
    target.on('requestfailed', onRequestFailed);
  };
  const detach = (target) => {
    target.off('pageerror', onPageError);
    target.off('console', onConsole);
    target.off('request', onRequest);
    target.off('requestfailed', onRequestFailed);
  };
  const field = (name, value) => `${name}: ${value}`;
  const source = ['GET /demo-target?leak=target-marker HTTP/1.1', field('Host', 'example.invalid'), field('X-Demo', 'demo-value'), field('x-demo', 'demo-value-two'), field('Authorization', 'example'), field('Cookie', 'sample')].join('\n');
  const setInput = (value) => page.$eval('#header-input', (node, text) => { node.value = text; node.dispatchEvent(new Event('input', { bubbles: true })); }, value);
  const analyze = () => page.click('#analyze-headers');
  const output = () => page.$eval('#header-output', (node) => node.value);
  const exportsDisabled = () => page.evaluate(() => document.querySelector('#header-output').disabled && document.querySelector('#header-output').value === '' && document.querySelector('#copy-headers').disabled && document.querySelector('#download-headers').disabled);

  attach(page);
  try {
    await page.waitForSelector('#header-input');
    await settle(page, () => document.querySelector('#headerwise-form')?.dataset.initialized === 'true');

    const noScript = await page.browser().newPage();
    pages.push(noScript);
    attach(noScript);
    await noScript.setJavaScriptEnabled(false);
    await noScript.goto(page.url(), { waitUntil: 'load' });
    verify(await noScript.evaluate(() => document.querySelector('#analyze-headers').disabled && document.querySelector('#copy-headers').disabled && document.querySelector('#download-headers').disabled), 'headerwise-no-script-controls-start-disabled');
    await noScript.close();
    pages.splice(pages.indexOf(noScript), 1);

    verify(await page.evaluate(() => !document.querySelector('#analyze-headers').disabled && document.querySelector('#header-output').disabled && document.querySelector('#copy-headers').disabled && document.querySelector('#download-headers').disabled), 'headerwise-init-enables-analysis-only');
    verify(await page.evaluate(() => [...document.querySelectorAll('#headerwise-form input, #headerwise-form textarea, #headerwise-form select')].every((node) => !node.hasAttribute('name'))), 'headerwise-no-named-form-fields');
    verify(await page.evaluate(({ text, authRedacted, cookieRedacted }) => {
      const result = window.Headerwise.parseHeaders(text);
      return result.ok && result.count === 5 && result.redactedCount === 2 && result.duplicateGroups.length === 1 && result.duplicateGroups[0].name === 'X-Demo' && result.duplicateGroups[0].count === 2 && result.output.includes(authRedacted) && result.output.includes(cookieRedacted) && !result.output.includes('/demo-target');
    }, { text: source, authRedacted: field('Authorization', '[redacted]'), cookieRedacted: field('Cookie', '[redacted]') }), 'headerwise-parser-api-result-shape-and-redaction');

    await setInput(source);
    await analyze();
    await settle(page, () => !document.querySelector('#header-output').disabled);
    const redacted = await output();
    verify(redacted.includes('Host: example.invalid') && redacted.includes('X-Demo: demo-value') && redacted.includes('x-demo: demo-value-two'), 'headerwise-field-only-copy-preserves-ordinary-fields');
    verify(redacted.includes(field('Authorization', '[redacted]')) && redacted.includes(field('Cookie', '[redacted]')), 'headerwise-authorization-and-cookie-values-redacted');
    verify(!redacted.includes('GET ') && !redacted.includes('/demo-target') && !redacted.includes('target-marker'), 'headerwise-request-target-omitted');
    verify(!redacted.includes(field('Authorization', 'example')) && !redacted.includes(field('Cookie', 'sample')), 'headerwise-original-sensitive-values-absent');
    verify(await page.$eval('#analysis-summary', (node) => node.textContent.includes('duplicate groups') && node.textContent.toLowerCase().includes('x-demo (2)')), 'headerwise-mixed-case-duplicate-detected');
    verify(await page.$eval('#header-status', (node) => node.dataset.state === 'valid' && node.textContent.includes('any request or status line is omitted')), 'headerwise-success-status-explains-omitted-line');

    await page.evaluate(() => {
      const state = { copied: null, blob: null, filename: '', href: '', revoked: false, click: HTMLAnchorElement.prototype.click };
      window.__headerwiseExportTest = state;
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { state.copied = text; } } });
      URL.createObjectURL = (blob) => { state.blob = blob; state.revoked = false; return 'blob:headerwise-browser-test'; };
      URL.revokeObjectURL = (url) => { if (url === 'blob:headerwise-browser-test') state.revoked = true; };
      HTMLAnchorElement.prototype.click = function captureHeaderwiseDownload() {
        if (this.download === 'headerwise-redacted-fields.txt') {
          state.filename = this.download;
          state.href = this.href;
          state.revokedAtClick = state.revoked;
        } else state.click.call(this);
      };
    });
    await page.click('#copy-headers');
    await settle(page, () => document.querySelector('#export-status')?.textContent === 'Redacted fields copied.');
    verify(await page.evaluate(() => window.__headerwiseExportTest.copied === document.querySelector('#header-output').value), 'headerwise-copy-exports-only-current-redacted-output');
    await page.click('#download-headers');
    const downloaded = await page.evaluate(async () => {
      const state = window.__headerwiseExportTest;
      return { filename: state.filename, href: state.href, mime: state.blob?.type, text: await state.blob?.text(), revokedAtClick: state.revokedAtClick };
    });
    verify(downloaded.filename === 'headerwise-redacted-fields.txt' && downloaded.href === 'blob:headerwise-browser-test' && downloaded.mime === 'text/plain;charset=utf-8' && downloaded.text === redacted && !downloaded.revokedAtClick, 'headerwise-download-name-mime-and-exact-redacted-content');
    verify(!downloaded.text.includes('/demo-target') && !downloaded.text.includes('target-marker') && !downloaded.text.includes(field('Authorization', 'example')) && !downloaded.text.includes(field('Cookie', 'sample')), 'headerwise-download-does-not-contain-start-line-or-sensitive-values');
    await settle(page, () => window.__headerwiseExportTest.revoked);

    await page.evaluate(() => {
      const state = window.__headerwiseExportTest;
      state.pending = null;
      navigator.clipboard.writeText = () => new Promise((resolve, reject) => { state.pending = { resolve, reject }; });
    });
    await page.click('#copy-headers');
    await settle(page, () => window.__headerwiseExportTest.pending !== null);
    await setInput('Host: example.invalid\nX-Mode: changed');
    await page.evaluate(() => window.__headerwiseExportTest.pending.reject(new Error('old copy failed')));
    await page.evaluate(() => Promise.resolve());
    verify(await exportsDisabled() && await page.$eval('#export-status', (node) => node.textContent === '') && await page.$eval('#header-output', (node) => node !== document.activeElement), 'headerwise-stale-copy-failure-cannot-restore-cleared-output-or-status');

    for (const width of [375, 320]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `headerwise-mobile-${width}-no-overflow`);
      verify(await page.evaluate(() => document.querySelector('.result-pane').getBoundingClientRect().top > document.querySelector('.source-pane').getBoundingClientRect().top), `headerwise-mobile-${width}-panes-stack`);
      verify(await page.evaluate(() => [...document.querySelectorAll('textarea')].every((node) => Number.parseFloat(getComputedStyle(node).fontSize) >= 16)), `headerwise-mobile-${width}-readable-textareas`);
    }
    if (originalViewport) await page.setViewport(originalViewport);

    await setInput(`${source.split('\n').slice(0, 3).join('\n')}\n\nBody text is not parsed`);
    await analyze();
    verify(await page.$eval('#header-status', (node) => node.dataset.state === 'invalid' && node.textContent.includes('Blank line')), 'headerwise-blank-line-body-boundary-invalid');
    verify(await exportsDisabled(), 'headerwise-blank-line-rejects-and-clears-export');

    await setInput('Host: example.invalid\n Folded: sample');
    await analyze();
    verify(await page.$eval('#header-status', (node) => node.dataset.state === 'invalid' && node.textContent.includes('Folded header lines')), 'headerwise-folded-header-invalid');
    verify(await exportsDisabled(), 'headerwise-folded-line-has-no-export');

    await setInput(source);
    await analyze();
    await settle(page, () => !document.querySelector('#header-output').disabled);
    await page.click('#clear-headers');
    verify(await exportsDisabled() && await page.$eval('#header-input', (node) => node.value === ''), 'headerwise-clear-invalidates-previous-output');

    await page.click('#example-headers');
    await analyze();
    await settle(page, () => !document.querySelector('#header-output').disabled);
    verify(await page.$eval('#header-status', (node) => node.dataset.state === 'valid') && (await output()).includes(field('Authorization', '[redacted]')), 'headerwise-final-synthetic-example-analyzed');

    verify(externalRequests.length === 0, 'headerwise-no-external-requests');
    verify(failedRequests.length === 0, `headerwise-no-failed-requests-${failedRequests.join('|')}`);
    verify(pageErrors.length === 0, `headerwise-no-page-errors-${pageErrors.join('|')}`);
    verify(consoleProblems.length === 0, `headerwise-no-console-problems-${consoleProblems.join('|')}`);
  } finally {
    for (const target of pages) detach(target);
    if (originalViewport) await page.setViewport(originalViewport);
  }
}
