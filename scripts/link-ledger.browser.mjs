export default async function linkLedger(page, { check, wait }) {
  const originalViewport = page.viewport();
  const consoleProblems = [];
  const pageProblems = [];
  const failedRequests = [];
  const externalRequests = [];
  const pageUrl = new URL(page.url());
  const isLocal = (url) => {
    try {
      const target = new URL(url);
      if (target.protocol === 'file:') return true;
      if (target.origin === pageUrl.origin) return true;
      return ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) && ['http:', 'https:'].includes(target.protocol);
    } catch { return false; }
  };
  const onConsole = (message) => { if (message.type() === 'error' || message.type() === 'warning') consoleProblems.push(`${message.type()}: ${message.text()}`); };
  const onPageError = (error) => pageProblems.push(error.message);
  const onRequestFailed = (request) => failedRequests.push(`${request.url()}: ${request.failure()?.errorText || 'failed'}`);
  const onRequest = (request) => { if (!isLocal(request.url())) externalRequests.push(request.url()); };
  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('requestfailed', onRequestFailed);
  page.on('request', onRequest);

  await page.setJavaScriptEnabled(false);
  await page.reload({ waitUntil: 'domcontentloaded' });
  check(await page.$$eval('button', (buttons) => buttons.length > 0 && buttons.every((button) => button.disabled)), 'link-ledger-no-js-controls-disabled');

  await page.setJavaScriptEnabled(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await wait(page, () => Boolean(window.LinkLedger));
  check(await page.$eval('#load-example', (button) => !button.disabled && document.querySelector('#analyze-source').disabled), 'link-ledger-initialized-controls-enabled');
  check(await page.$eval('#markdown-source', (node) => !node.hasAttribute('name')), 'link-ledger-textarea-unnamed');
  check(await page.$$eval('input[name], textarea[name], select[name], button[name]', (nodes) => nodes.length === 0), 'link-ledger-no-named-controls');

  const apiShape = await page.evaluate(() => {
    const result = window.LinkLedger.analyzeMarkdown('# Small index\nA [local](../notes.md), [remote](https://example.invalid/read), and [unknown](custom:opaque).\n![sketch](../assets/sketch.svg)\n\n[known][guide] [broken][absent]\n[guide]: https://example.invalid/guide\n[GUIDE]: ./second.md');
    const limits = window.LinkLedger.LIMITS || window.LinkLedger.limits || result.limits;
    return { ok: result.ok, totals: result.totals, types: result.links.map((link) => link.type), unresolved: result.issues.some((issue) => issue.code === 'unresolved-reference'), duplicate: result.issues.some((issue) => issue.code === 'duplicate-definition' || issue.code === 'duplicate-reference-definition'), hasLimits: limits && ['inputUnits', 'lines', 'links', 'definitions'].every((key) => Number.isInteger(limits[key])) };
  });
  check(apiShape.ok && apiShape.totals.links === 6 && apiShape.totals.inlineLinks === 3 && apiShape.totals.referenceLinks === 2 && apiShape.totals.images === 1, 'link-ledger-api-link-types-and-totals');
  check(apiShape.types.includes('inline') && apiShape.types.includes('image') && apiShape.types.includes('reference') && apiShape.unresolved && apiShape.duplicate && apiShape.hasLimits, 'link-ledger-api-reference-findings-and-limits');

  await page.click('#load-example');
  const example = await page.evaluate(() => ({
    totals: window.LinkLedger.analyzeMarkdown(document.querySelector('#markdown-source').value).totals,
    types: window.LinkLedger.analyzeMarkdown(document.querySelector('#markdown-source').value).links.map((link) => link.type),
    rows: document.querySelectorAll('#link-rows tr').length,
    headings: document.querySelectorAll('#heading-list li').length,
    unresolved: document.querySelector('#unresolved-list').textContent,
    duplicates: document.querySelector('#duplicate-list').textContent,
    visible: !document.querySelector('#ledger-results').hidden
  }));
  check(example.visible && example.rows === 5 && example.headings === 2, 'link-ledger-synthetic-example-rendered');
  check(await page.$eval('#heading-list', (node) => node.textContent.includes('H1') && node.textContent.includes('H2')), 'link-ledger-heading-levels-visible');
  check(example.totals.links === 5 && example.totals.inlineLinks === 1 && example.totals.referenceLinks === 2 && example.totals.images === 2, 'link-ledger-inline-reference-image-inventory');
  check(['inline', 'image', 'reference', 'image-reference'].every((type) => example.types.includes(type)), 'link-ledger-all-common-link-kinds');
  check(example.totals.unresolvedReferences === 1 && example.totals.duplicateDefinitions === 1 && example.unresolved.includes('missing-note') && example.duplicates.includes('guide'), 'link-ledger-broken-and-duplicate-references-visible');
  check(await page.$eval('#link-rows', (node) => node.textContent.includes('https://example.invalid/guide') && node.textContent.includes('../assets/sample-chart.svg') && node.querySelectorAll('a').length === 0), 'link-ledger-destinations-remain-inert');

  await page.$eval('#markdown-source', (node) => {
    node.value = '# Inert destinations\n[<img src=x onerror=alert(1)>](javascript:alert(1)) [relative](../draft.md) [external](https://example.invalid/outside) [unknown](custom:opaque) [markup destination](<img/src=x/onerror=alert(2)>)';
    node.dispatchEvent(new Event('input', { bubbles: true }));
  });
  check(await page.$eval('#ledger-results', (node) => node.hidden && node.querySelectorAll('#link-rows tr, .ll-finding li, #heading-list li').length === 0), 'link-ledger-edits-clear-stale-findings');
  await page.click('#analyze-source');
  const inert = await page.evaluate(() => {
    const output = document.querySelector('#ledger-results');
    return { visible: !output.hidden, text: output.textContent, elements: output.querySelectorAll('img, svg, a, iframe, script').length, rows: document.querySelectorAll('#link-rows tr').length };
  });
  check(inert.visible && inert.rows === 5 && inert.elements === 0, 'link-ledger-html-looking-content-does-not-inject-nodes');
  check(inert.text.includes('javascript:alert(1)') && inert.text.includes('img/src=x/onerror=alert(2)') && inert.text.includes('../draft.md') && inert.text.includes('https://example.invalid/outside') && inert.text.includes('custom:opaque'), 'link-ledger-unknown-relative-external-destinations-stay-visible-inert');

  await page.$eval('#markdown-source', (node) => {
    const limits = window.LinkLedger.LIMITS || window.LinkLedger.limits;
    node.value = 'x'.repeat(limits.inputUnits + 1);
    node.dispatchEvent(new Event('input', { bubbles: true }));
  });
  check(await page.$eval('#ledger-results', (node) => node.hidden && node.querySelectorAll('#link-rows tr, .ll-finding li, #heading-list li').length === 0), 'link-ledger-oversize-edit-clears-previous-results');
  await page.click('#analyze-source');
  check(await page.$eval('#ledger-status', (node) => node.dataset.state === 'error' && /limit|large/i.test(node.textContent)), 'link-ledger-oversized-input-reports-limit');
  check(await page.$eval('#ledger-results', (node) => node.hidden && node.querySelectorAll('#link-rows tr, .ll-finding li, #heading-list li').length === 0), 'link-ledger-oversized-input-has-no-stale-findings');

  for (const width of [320, 375]) {
    await page.setViewport({ width, height: 820 });
    await page.click('#load-example');
    const mobile = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: window.innerWidth, fontSize: parseFloat(getComputedStyle(document.querySelector('#markdown-source')).fontSize) }));
    check(mobile.width <= mobile.viewport && mobile.fontSize >= 16, `link-ledger-mobile-layout-${width}`);
  }

  if (originalViewport) {
    await page.setViewport(originalViewport);
    check(await page.evaluate((width) => window.innerWidth === width, originalViewport.width), 'link-ledger-original-viewport-restored');
  }
  await page.click('#load-example');
  check(await page.$eval('#ledger-results', (node) => !node.hidden && document.querySelectorAll('#link-rows tr').length === 5 && document.querySelector('#total-links').textContent === '5'), 'link-ledger-finishes-on-populated-example');

  check(consoleProblems.length === 0, 'link-ledger-no-console-errors-or-warnings');
  check(pageProblems.length === 0, 'link-ledger-no-page-errors');
  check(failedRequests.length === 0, 'link-ledger-no-failed-requests');
  check(externalRequests.length === 0, 'link-ledger-no-external-requests');
  page.off('console', onConsole);
  page.off('pageerror', onPageError);
  page.off('requestfailed', onRequestFailed);
  page.off('request', onRequest);
}
