export default async function cacheMapBrowser(page, { check, wait } = {}) {
  const verify = check ?? ((ok, label) => { if (!ok) throw new Error(label); });
  const settle = wait ?? ((target, predicate) => target.waitForFunction(predicate, { polling: 50, timeout: 3500 }));
  const originalViewport = page.viewport();
  const pages = [page];
  const pageErrors = [];
  const consoleProblems = [];
  const externalRequests = [];
  const failedRequests = [];
  const origin = new URL(page.url()).origin;
  const onPageError = (error) => pageErrors.push(error.message);
  const onConsole = (message) => {
    if (message.type() === 'error' || message.type() === 'warning') consoleProblems.push(`${message.type()}: ${message.text()}`);
  };
  const onRequest = (request) => {
    try { if (new URL(request.url()).origin !== origin) externalRequests.push(request.url()); } catch {}
  };
  const onRequestFailed = (request) => failedRequests.push(request.failure()?.errorText || 'request-failed');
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
  const setInput = (value) => page.$eval('#cache-input', (node, text) => {
    node.value = text;
    node.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const emptyReport = () => page.evaluate(() => {
    const report = document.querySelector('#cache-report');
    return report.hidden && ['#cache-metrics', '#cache-signals', '#cache-lines', '#cache-directives'].every((selector) => !document.querySelector(selector).children.length);
  });

  attach(page);
  try {
    await page.waitForSelector('#cache-input');
    await settle(page, () => document.querySelector('#cache-map-form')?.dataset.initialized === 'true');

    const noScript = await page.browser().newPage();
    pages.push(noScript);
    attach(noScript);
    await noScript.setJavaScriptEnabled(false);
    await noScript.goto(page.url(), { waitUntil: 'load' });
    verify(await noScript.evaluate(() => {
      const form = document.querySelector('#cache-map-form');
      const controls = [...form.querySelectorAll('textarea, button')];
      return form.method.toLowerCase() === 'get' && controls.length === 4 && controls.every((node) => node.disabled && !node.hasAttribute('name')) && [...form.elements].every((node) => !node.hasAttribute('name'));
    }), 'cache-map-no-script-get-with-disabled-unnamed-controls');
    await noScript.close();
    pages.splice(pages.indexOf(noScript), 1);

    verify(await page.evaluate(() => {
      const form = document.querySelector('#cache-map-form');
      return form.method.toLowerCase() === 'get' && [...form.elements].every((node) => !node.hasAttribute('name')) && [...form.querySelectorAll('textarea, button')].every((node) => !node.disabled) && typeof window.CacheMap?.inspectCacheControl === 'function';
    }), 'cache-map-ready-controls-unnamed-and-get-safe');
    verify(await emptyReport(), 'cache-map-report-starts-empty');

    await page.click('#example-cache');
    await settle(page, () => !document.querySelector('#cache-report').hidden && document.querySelectorAll('#cache-lines .line-card').length === 4);
    const example = await page.evaluate(() => {
      const result = window.CacheMap.inspectCacheControl(document.querySelector('#cache-input').value);
      const text = document.querySelector('#cache-report').textContent;
      return {
        ok: result.ok,
        summary: result.ok ? result.summary : null,
        directives: result.ok ? result.directives.map(({ name, occurrences, valueKind, valid }) => ({ name, occurrences, valueKind, valid })) : [],
        text,
        input: document.querySelector('#cache-input').value
      };
    });
    verify(example.ok && example.summary.lineCount === 4 && example.summary.directiveCount >= 7 && example.summary.duplicateDirectiveCount >= 1 && example.summary.unknownDirectiveCount >= 1, 'cache-map-example-counts-quoted-comma-duplicate-and-unknown');
    verify(example.directives.some((directive) => directive.name.toLowerCase() === 'no-cache' && directive.valueKind === 'quoted') && example.directives.some((directive) => directive.name.toLowerCase() === 'x-demo-note' && directive.valueKind === 'quoted'), 'cache-map-example-parses-quoted-comma-directives');
    verify(example.directives.some((directive) => directive.name.toLowerCase() === 'max-age' && directive.occurrences >= 2), 'cache-map-example-counts-duplicate-max-age');
    verify(example.text.includes('no-store') && example.text.includes('Repeated directive detected.') && example.text.includes('no-store is paired with a freshness lifetime directive.'), 'cache-map-example-shows-duplicate-and-no-store-advisories');
    verify(!example.text.includes('cache-map-value-marker') && !example.text.includes('Set-Cookie') && !example.text.includes('X-Trace') && !example.text.includes('3600') && !example.text.includes('7200') && !example.text.includes('600'), 'cache-map-example-never-echoes-arguments-or-quoted-field-names');

    await setInput('\n\nno-store, no-store, max-age=60');
    verify(await emptyReport(), 'cache-map-edit-clears-stale-report');
    await page.focus('#cache-input');
    await page.keyboard.down('Control');
    try { await page.keyboard.press('Enter'); }
    finally { await page.keyboard.up('Control'); }
    await settle(page, () => !document.querySelector('#cache-report').hidden);
    verify(await page.$eval('#cache-lines .line-top h4', (node) => node.textContent === 'Line 3'), 'cache-map-blank-lines-preserve-source-line-number');
    verify(await page.evaluate(() => document.querySelector('#cache-report').textContent.includes('Repeated directive detected.') && document.querySelector('#cache-report').textContent.includes('no-store is paired with a freshness lifetime directive.')), 'cache-map-ctrl-enter-runs-analyzer-and-shows-advisories');

    const malformedMarker = 'cache-map-unclosed-quoted-value-marker';
    await setInput(`x-demo="${malformedMarker}`);
    verify(await emptyReport(), 'cache-map-malformed-edit-clears-previous-report');
    await page.click('#analyze-cache');
    verify(await emptyReport() && await page.$eval('#cache-status', (node) => node.dataset.state === 'error'), 'cache-map-malformed-quote-is-rejected');
    const malformedText = `${await page.$eval('#cache-status', (node) => node.textContent)} ${await page.$eval('#cache-report', (node) => node.textContent)}`;
    verify(!malformedText.includes(malformedMarker), 'cache-map-malformed-quote-is-not-echoed');

    const limits = await page.evaluate(() => ({ inputUnits: 100000, lines: 100, lineUnits: 8192, directives: 256 }));
    const boundary = await page.evaluate((limit) => {
      const inspect = (value) => window.CacheMap.inspectCacheControl(value)?.ok === true;
      const inputExact = [...Array(12)].map(() => 'a'.repeat(limit.lineUnits)).concat('a'.repeat(limit.inputUnits - 12 * limit.lineUnits - 12)).join('\n');
      const lineExact = 'a'.repeat(limit.lineUnits);
      const linesExact = Array(limit.lines).fill('no-store').join('\n');
      const directivesExact = Array.from({ length: limit.directives }, (_, index) => `x${index}`).join(',');
      return {
        inputLength: inputExact.length,
        inputExact: inspect(inputExact),
        inputOver: window.CacheMap.inspectCacheControl(`${inputExact}a`)?.ok === false,
        lineExact: inspect(lineExact),
        lineOver: window.CacheMap.inspectCacheControl(`${lineExact}a`)?.ok === false,
        linesExact: inspect(linesExact),
        linesOver: window.CacheMap.inspectCacheControl(`${linesExact}\nno-store`)?.ok === false,
        directivesExact: inspect(directivesExact),
        directivesOver: window.CacheMap.inspectCacheControl(`${directivesExact},x256`)?.ok === false
      };
    }, limits);
    verify(boundary.inputLength === limits.inputUnits && boundary.inputExact && boundary.inputOver, 'cache-map-input-unit-limit-boundary');
    verify(boundary.lineExact && boundary.lineOver, 'cache-map-line-unit-limit-boundary');
    verify(boundary.linesExact && boundary.linesOver, 'cache-map-line-count-limit-boundary');
    verify(boundary.directivesExact && boundary.directivesOver, 'cache-map-directive-count-limit-boundary');

    for (const width of [320, 375]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `cache-map-mobile-${width}-no-horizontal-overflow`);
      verify(await page.evaluate(() => Number.parseFloat(getComputedStyle(document.querySelector('#cache-input')).fontSize) >= 16), `cache-map-mobile-${width}-input-font-at-least-16px`);
    }

    if (originalViewport) await page.setViewport(originalViewport);
    await page.click('#example-cache');
    await settle(page, () => !document.querySelector('#cache-report').hidden && document.querySelectorAll('#cache-lines .line-card').length === 4);
    verify(await page.$eval('#cache-status', (node) => node.dataset.state === 'ready'), 'cache-map-ends-on-analyzed-synthetic-example');
    verify(externalRequests.length === 0, `cache-map-no-external-requests-${externalRequests.length}`);
    verify(failedRequests.length === 0, `cache-map-no-failed-requests-${failedRequests.length}`);
    verify(pageErrors.length === 0, `cache-map-no-page-errors-${pageErrors.length}`);
    verify(consoleProblems.length === 0, `cache-map-no-console-problems-${consoleProblems.length}`);
  } finally {
    for (const target of pages) detach(target);
    if (originalViewport) await page.setViewport(originalViewport);
  }
}
