export default async function cookieLensBrowser(page, { check, wait } = {}) {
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
  const markers = [
    'demo_cookie_name_marker', 'demo_cookie_value_marker', 'tenant-domain-marker.example.invalid', '/private-path-marker',
    'advisory_cookie_name_marker', 'advisory_cookie_value_marker', '/advisory-path-marker',
    'partitioned_cookie_name_marker', 'partitioned_cookie_value_marker'
  ];
  const setInput = (value) => page.$eval('#cookie-input', (node, text) => {
    node.value = text;
    node.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const analyze = () => page.click('#analyze-cookie');
  const emptyReport = () => page.evaluate(() => document.querySelector('#cookie-report').hidden && document.querySelector('#cookie-metrics').children.length === 0 && document.querySelector('#cookie-lines').children.length === 0);

  attach(page);
  try {
    await page.waitForSelector('#cookie-input');
    await settle(page, () => document.querySelector('#cookie-form')?.dataset.initialized === 'true');

    const noScript = await page.browser().newPage();
    pages.push(noScript);
    attach(noScript);
    await noScript.setJavaScriptEnabled(false);
    await noScript.goto(page.url(), { waitUntil: 'load' });
    verify(await noScript.evaluate(() => {
      const form = document.querySelector('#cookie-form');
      const controls = [...document.querySelectorAll('#cookie-form textarea, #cookie-form button')];
      return form?.method === 'get' && controls.length === 4 && controls.every((node) => node.disabled) && form.querySelectorAll('[name], [form]').length === 0;
    }), 'cookie-lens-no-script-get-with-disabled-unnamed-controls');
    await noScript.close();
    pages.splice(pages.indexOf(noScript), 1);

    verify(await page.evaluate(() => typeof window.CookieLens?.inspectHeaders === 'function' && [...document.querySelectorAll('#cookie-form textarea, #cookie-form button')].every((node) => !node.disabled)), 'cookie-lens-api-ready-enables-controls');
    verify(await page.evaluate(() => document.querySelector('#cookie-form').method === 'get' && document.querySelector('#cookie-form').querySelectorAll('[name], [form]').length === 0), 'cookie-lens-controls-have-no-name-or-form-attributes');
    verify(await emptyReport(), 'cookie-lens-report-starts-empty');

    await page.click('#example-cookie');
    await settle(page, () => !document.querySelector('#cookie-report').hidden && document.querySelectorAll('#cookie-lines .line-card').length === 3);
    const example = await page.evaluate(() => {
      const report = document.querySelector('#cookie-report');
      const result = window.CookieLens.inspectHeaders(document.querySelector('#cookie-input').value);
      return {
        reportText: report.textContent,
        count: document.querySelectorAll('#cookie-lines .line-card').length,
        headerCount: result.ok ? result.summary.headerCount : -1,
        noneCount: result.ok ? result.summary.sameSiteNoneCount : -1,
        partitionedCount: result.ok ? result.summary.partitionedCount : -1,
        advisoryCount: result.ok ? result.summary.advisoryCount : -1,
        thirdExpires: result.ok ? result.headers[2]?.expires : null,
        thirdPartitioned: result.ok ? result.headers[2]?.partitioned : false
      };
    });
    verify(example.count === 3 && example.headerCount === 3, 'cookie-lens-expires-comma-remains-one-header');
    verify(example.noneCount === 2 && example.partitionedCount === 1 && example.advisoryCount >= 1 && example.thirdExpires === 'parseable' && example.thirdPartitioned, 'cookie-lens-example-covers-none-advisory-and-partitioned');
    verify(example.reportText.includes('SameSite=None without Secure.') && example.reportText.includes('Partitioned') && example.reportText.includes('Parseable'), 'cookie-lens-example-shows-friendly-advisory-and-enums');
    verify(markers.every((marker) => !example.reportText.includes(marker)), 'cookie-lens-report-never-shows-cookie-or-domain-path-source-markers');

    await setInput('duplicate_cookie_name_marker=duplicate_cookie_value_marker; Secure; Secure; SameSite=Sideways; Path=relative-path-marker');
    verify(await emptyReport(), 'cookie-lens-edit-clears-stale-report');
    await page.focus('#cookie-input');
    await page.keyboard.down('Control');
    try { await page.keyboard.press('Enter'); }
    finally { await page.keyboard.up('Control'); }
    await settle(page, () => !document.querySelector('#cookie-report').hidden);
    const duplicate = await page.evaluate(() => {
      const result = window.CookieLens.inspectHeaders(document.querySelector('#cookie-input').value);
      return {
        valid: result.ok && result.headers[0]?.valid,
        duplicateCount: result.ok ? result.headers[0]?.duplicateAttributeCount : -1,
        sameSite: result.ok ? result.headers[0]?.sameSite : '',
        text: document.querySelector('#cookie-report').textContent
      };
    });
    verify(duplicate.valid === false && duplicate.duplicateCount >= 1 && duplicate.sameSite === 'invalid', 'cookie-lens-duplicate-and-invalid-attributes-are-identified');
    verify(!duplicate.text.includes('duplicate_cookie_name_marker') && !duplicate.text.includes('duplicate_cookie_value_marker') && !duplicate.text.includes('relative-path-marker'), 'cookie-lens-invalid-row-does-not-echo-source-values');

    await setInput('malformed_header_marker_value');
    verify(await emptyReport(), 'cookie-lens-malformed-edit-clears-old-report');
    await analyze();
    const malformedText = await page.$eval('#cookie-status', (node) => node.textContent);
    const malformedReport = await page.$eval('#cookie-report', (node) => node.textContent);
    verify(await emptyReport() && await page.$eval('#cookie-status', (node) => node.dataset.state === 'error'), 'cookie-lens-malformed-input-is-rejected');
    verify(!malformedText.includes('malformed_header_marker_value') && !malformedReport.includes('malformed_header_marker_value'), 'cookie-lens-malformed-input-is-never-echoed');

    await setInput('s=1'.repeat(33334));
    await analyze();
    verify(await emptyReport() && await page.$eval('#cookie-status', (node) => node.dataset.state === 'error'), 'cookie-lens-input-size-limit-is-reported-without-a-result');
    await setInput(Array.from({ length: 201 }, (_, index) => `c${index}=v`).join('\n'));
    await analyze();
    verify(await emptyReport() && await page.$eval('#cookie-status', (node) => node.dataset.state === 'error'), 'cookie-lens-header-count-limit-is-reported-without-a-result');

    for (const width of [320, 375]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `cookie-lens-mobile-${width}-no-overflow`);
      verify(await page.evaluate(() => Number.parseFloat(getComputedStyle(document.querySelector('#cookie-input')).fontSize) >= 16), `cookie-lens-mobile-${width}-input-font-size`);
      verify(await page.evaluate(() => document.querySelector('.result-pane').getBoundingClientRect().top > document.querySelector('.source-pane').getBoundingClientRect().top), `cookie-lens-mobile-${width}-panes-stack`);
    }
    if (originalViewport) await page.setViewport(originalViewport);

    await page.click('#example-cookie');
    await settle(page, () => !document.querySelector('#cookie-report').hidden && document.querySelectorAll('#cookie-lines .line-card').length === 3);
    verify(await page.$eval('#cookie-status', (node) => node.dataset.state === 'ready'), 'cookie-lens-ends-on-analyzed-synthetic-example');
    verify(await page.$eval('#cookie-input', (node) => node.scrollTop === 0), 'cookie-lens-example-resets-source-scroll-position');
    verify(externalRequests.length === 0, `cookie-lens-no-external-requests-${externalRequests.join('|')}`);
    verify(failedRequests.length === 0, `cookie-lens-no-failed-requests-${failedRequests.join('|')}`);
    verify(pageErrors.length === 0, `cookie-lens-no-page-errors-${pageErrors.join('|')}`);
    verify(consoleProblems.length === 0, `cookie-lens-no-console-problems-${consoleProblems.join('|')}`);
  } finally {
    for (const target of pages) detach(target);
    if (originalViewport) await page.setViewport(originalViewport);
  }
}
