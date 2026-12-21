export default async function policylensBrowser(page, { check, wait } = {}) {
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
  const setInput = (value) => page.$eval('#policy-input', (node, text) => {
    node.value = text;
    node.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const analyze = () => page.click('#analyze-policy');
  const emptyReadout = () => page.evaluate(() => document.querySelector('#result-content').hidden && document.querySelector('#policy-groups').children.length === 0 && document.querySelector('#risk-summary').textContent === '');

  attach(page);
  try {
    await page.waitForSelector('#policy-input');
    await settle(page, () => document.querySelector('#policylens-form')?.dataset.initialized === 'true');

    const noScript = await page.browser().newPage();
    pages.push(noScript);
    attach(noScript);
    await noScript.setJavaScriptEnabled(false);
    await noScript.goto(page.url(), { waitUntil: 'load' });
    verify(await noScript.evaluate(() => [...document.querySelectorAll('button')].every((node) => node.disabled)), 'policylens-no-script-buttons-disabled');
    verify(await noScript.evaluate(() => [...document.querySelectorAll('input, textarea, select')].every((node) => !node.hasAttribute('name'))), 'policylens-no-named-form-controls');
    await noScript.close();
    pages.splice(pages.indexOf(noScript), 1);

    verify(await page.evaluate(() => !document.querySelector('#analyze-policy').disabled && !document.querySelector('#load-example').disabled && !document.querySelector('#clear-policy').disabled), 'policylens-initialization-enables-controls');
    verify(await page.evaluate(() => [...document.querySelectorAll('#policylens-form input, #policylens-form textarea, #policylens-form select')].every((node) => !node.hasAttribute('name'))), 'policylens-no-named-fields');
    verify(await emptyReadout(), 'policylens-initial-readout-empty');
    verify(await page.$eval('.pl-boundary', (node) => node.textContent.includes('No fetch') && node.textContent.includes('private deployment information')), 'policylens-visible-scope-and-privacy-boundary');

    await page.click('#load-example');
    await analyze();
    await settle(page, () => !document.querySelector('#result-content').hidden);
    const exampleOutput = await page.$eval('#policy-groups', (node) => node.textContent);
    verify(await page.$eval('#policy-count', (node) => Number(node.textContent) >= 2), 'policylens-example-policy-count');
    verify(await page.$eval('#directive-count', (node) => Number(node.textContent) >= 7), 'policylens-example-directive-count');
    verify(exampleOutput.includes('SCRIPT-SRC') && exampleOutput.includes('script-src') && exampleOutput.includes('Case-insensitive group'), 'policylens-mixed-case-duplicate-directive');
    verify(await page.$eval('#result-content', (node) => ['*', "'unsafe-inline'", "'unsafe-eval'", 'data:', 'blob:'].every((token) => node.textContent.includes(token)) && node.textContent.includes('advisory')), 'policylens-source-token-risk-signals-advisory');
    verify(exampleOutput.includes('Neither script-src nor default-src') && exampleOutput.includes('No default-src directive'), 'policylens-missing-directive-notes-are-partial');
    verify(exampleOutput.includes('x-demo-mode'), 'policylens-unknown-directive-preserved');
    verify(await page.$eval('#policy-status', (node) => node.dataset.state === 'ready' && node.textContent.includes('do not assess policy effectiveness')), 'policylens-result-status-is-not-a-verdict');

    const literalMarkup = "default-src 'self'; x-demo-literal <img src=x>";
    await setInput(literalMarkup);
    verify(await emptyReadout(), 'policylens-edit-clears-stale-findings');
    await analyze();
    await settle(page, () => !document.querySelector('#result-content').hidden);
    verify(await page.evaluate(() => document.querySelector('#policy-groups').textContent.includes('<img src=x>') && document.querySelector('#policy-groups img') === null), 'policylens-markup-looking-text-is-inert');

    const limit = await page.evaluate(() => Number(window.PolicyLens?.LIMITS?.inputUnits) || Number(document.querySelector('#policy-input').maxLength) || 100000);
    await setInput('x'.repeat(limit + 1));
    verify(await emptyReadout(), 'policylens-invalid-edit-clears-old-findings');
    await analyze();
    verify(await emptyReadout(), 'policylens-oversized-input-has-no-stale-findings');
    verify(await page.$eval('#policy-status', (node) => node.dataset.state === 'error'), 'policylens-oversized-input-reports-error');

    await page.click('#clear-policy');
    verify(await page.$eval('#policy-input', (node) => node.value === ''), 'policylens-clear-resets-input');
    verify(await emptyReadout(), 'policylens-clear-resets-readout');

    for (const width of [320, 375]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `policylens-mobile-${width}-no-overflow`);
      verify(await page.evaluate(() => [...document.querySelectorAll('textarea')].every((node) => Number.parseFloat(getComputedStyle(node).fontSize) >= 16)), `policylens-mobile-${width}-textarea-size`);
      verify(await page.evaluate(() => document.querySelector('.pl-results').getBoundingClientRect().top > document.querySelector('.pl-source').getBoundingClientRect().top), `policylens-mobile-${width}-panes-stack`);
    }
    if (originalViewport) await page.setViewport(originalViewport);

    await page.click('#load-example');
    await analyze();
    await settle(page, () => !document.querySelector('#result-content').hidden && document.querySelector('#policy-groups').children.length > 0);
    verify(await page.$eval('#policy-status', (node) => node.dataset.state === 'ready'), 'policylens-final-synthetic-example-analyzed');
    verify(externalRequests.length === 0, `policylens-no-external-requests-${externalRequests.join('|')}`);
    verify(failedRequests.length === 0, `policylens-no-failed-requests-${failedRequests.join('|')}`);
    verify(pageErrors.length === 0, `policylens-no-page-errors-${pageErrors.join('|')}`);
    verify(consoleProblems.length === 0, `policylens-no-console-problems-${consoleProblems.join('|')}`);
  } finally {
    for (const target of pages) detach(target);
    if (originalViewport) await page.setViewport(originalViewport);
  }
}
