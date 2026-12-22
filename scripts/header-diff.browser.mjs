export default async function headerDiffBrowser(page, { check, wait } = {}) {
  const verify = check ?? ((ok, label) => { if (!ok) throw new Error(label); });
  const settle = wait ?? ((target, predicate) => target.waitForFunction(predicate, { polling: 50, timeout: 4000 }));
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
  const reportText = () => page.$eval('#report', (node) => node.textContent);
  const hasNoRows = () => page.evaluate(() => [...document.querySelectorAll('.category-list, .duplicate-list')].every((node) => node.children.length === 0));
  const isCleared = () => page.evaluate(() =>
    [...document.querySelectorAll('.category-list, .duplicate-list')].every((node) => node.children.length === 0) &&
    document.querySelector('#report-summary').textContent === 'Analyze two header blocks to see names and occurrence counts.'
  );
  const setField = (selector, value) => page.$eval(selector, (node, text) => {
    node.value = text;
    node.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const markers = [
    'left-request-target-marker', 'right-status-line-marker',
    'left-host-value-marker', 'right-host-value-marker',
    'left-trace-one-marker', 'left-trace-two-marker',
    'right-trace-one-marker', 'right-trace-two-marker', 'right-trace-three-marker',
    'alpha-value-marker', 'beta-value-marker', 'left-only-value-marker',
    'right-only-value-marker', 'same-left-value-marker', 'same-right-value-marker'
  ];

  attach(page);
  try {
    await page.waitForSelector('#header-diff-form');
    await settle(page, () => document.querySelector('#header-diff-form')?.dataset.ready === 'true');

    const noScript = await page.browser().newPage();
    pages.push(noScript);
    attach(noScript);
    await noScript.setJavaScriptEnabled(false);
    await noScript.goto(page.url(), { waitUntil: 'load' });
    verify(await noScript.evaluate(() => {
      const form = document.querySelector('#header-diff-form');
      const controls = [...form.querySelectorAll('textarea, button')];
      return form.method.toLowerCase() === 'get' && new URL(form.action).search === '' &&
        controls.length === 5 && controls.every((node) => node.disabled && !node.hasAttribute('name')) &&
        [...form.elements].every((node) => !node.hasAttribute('name'));
    }), 'header-diff-no-script-controls-disabled-and-get-unnamed');
    await noScript.close();
    pages.splice(pages.indexOf(noScript), 1);

    verify(await page.evaluate(() => {
      const form = document.querySelector('#header-diff-form');
      return form.method.toLowerCase() === 'get' && [...form.elements].every((node) => !node.hasAttribute('name')) &&
        [...form.querySelectorAll('textarea, button')].every((node) => !node.disabled);
    }), 'header-diff-ready-controls-unnamed-and-get-safe');

    const limits = await page.evaluate(() => {
      const api = window.HeaderDiff;
      return {
        inputUnits: api?.LIMITS?.inputUnits ?? api?.LIMITS?.maxInputUnits ?? api?.MAX_INPUT_UNITS ?? 100000,
        fields: api?.LIMITS?.fields ?? 200,
        fieldUnits: api?.LIMITS?.fieldUnits ?? 8192
      };
    });
    const apiLimit = limits.inputUnits;
    verify(Number.isInteger(apiLimit) && apiLimit > 0, 'header-diff-api-input-limit-is-positive-integer');
    verify(await page.evaluate((limit) => [...document.querySelectorAll('#left-headers, #right-headers')].every((node) => node.maxLength === limit), apiLimit), 'header-diff-input-maxlength-matches-api-limit');

    await page.click('#load-example');
    verify(await page.evaluate(() => document.activeElement?.id === 'load-example' && document.querySelector('#left-headers').scrollLeft === 0 && document.querySelector('#right-headers').scrollLeft === 0), 'header-diff-example-preserves-action-focus-and-resets-textarea-scroll');
    await page.click('#analyze-headers');
    await settle(page, () => document.querySelector('#compare-status')?.dataset.state === 'ready');
    verify(await page.evaluate(() => {
      const rows = (key) => [...document.querySelectorAll(`#${key}-list [data-name]`)];
      const hasName = (key, name) => rows(key).some((node) => node.dataset.name.toLowerCase() === name.toLowerCase());
      const trace = rows('changed').find((node) => node.dataset.name.toLowerCase() === 'x-trace');
      const leftDuplicate = [...document.querySelectorAll('#left-duplicates [data-name]')].find((node) => node.dataset.name.toLowerCase() === 'x-trace');
      const rightDuplicate = [...document.querySelectorAll('#right-duplicates [data-name]')].find((node) => node.dataset.name.toLowerCase() === 'x-trace');
      return hasName('added', 'x-added') && hasName('removed', 'x-removed') && trace?.dataset.leftCount === '2' && trace?.dataset.rightCount === '3' &&
        hasName('unchanged', 'host') && hasName('unchanged', 'x-stable') && leftDuplicate?.dataset.occurrences === '2' && rightDuplicate?.dataset.occurrences === '3' &&
        document.querySelector('#added-count').textContent === '1' && document.querySelector('#removed-count').textContent === '1' &&
        document.querySelector('#changed-count').textContent === '1' && document.querySelector('#unchanged-count').textContent === '3';
    }), 'header-diff-example-add-remove-count-change-duplicates-case-normalization');
    const exampleReport = await reportText();
    verify(markers.every((marker) => !exampleReport.includes(marker)), 'header-diff-report-does-not-show-values-or-request-status-line-content');
    verify(!exampleReport.includes('GET /') && !exampleReport.includes('HTTP/1.1'), 'header-diff-request-and-status-lines-omitted');
    verify(exampleReport.includes('X-Trace') || exampleReport.toLowerCase().includes('x-trace'), 'header-diff-report-shows-name-and-occurrence-counts');

    await setField('#left-headers', 'Host: one\nX-Only: left');
    verify(await isCleared(), 'header-diff-left-edit-clears-stale-report');
    await page.click('#load-example');
    await page.click('#analyze-headers');
    await settle(page, () => document.querySelector('#compare-status')?.dataset.state === 'ready');
    await setField('#right-headers', 'Host: one\nX-Only: right');
    verify(await isCleared(), 'header-diff-right-edit-clears-stale-report');

    await page.click('#load-example');
    await page.click('#analyze-headers');
    await settle(page, () => document.querySelector('#compare-status')?.dataset.state === 'ready');
    const malformedMarker = 'header-diff-malformed-no-echo-marker';
    await setField('#left-headers', `Host: valid\nBad Name: ${malformedMarker}`);
    verify(await isCleared(), 'header-diff-malformed-edit-clears-previous-report');
    await page.click('#analyze-headers');
    await settle(page, () => document.querySelector('#compare-status')?.dataset.state === 'error');
    const malformedOutput = `${await reportText()} ${await page.$eval('#compare-status', (node) => node.textContent)}`;
    verify(!malformedOutput.includes(malformedMarker) && !malformedOutput.includes('left-only-value-marker') && await hasNoRows(), 'header-diff-malformed-input-has-no-stale-report-or-echo');

    await setField('#left-headers', 'Host: key\nX-Mode: one');
    await setField('#right-headers', 'host: key\nX-Mode: two');
    await page.$eval('#left-headers', (node) => node.focus());
    await page.keyboard.down('Control');
    await page.keyboard.press('Enter');
    await page.keyboard.up('Control');
    await settle(page, () => document.querySelector('#compare-status')?.dataset.state === 'ready');
    verify(await page.evaluate(() => [...document.querySelectorAll('#unchanged-list [data-name]')].some((node) => node.dataset.name.toLowerCase() === 'host')), 'header-diff-ctrl-enter-analyzes-case-normalized-names');

    const exactInput = `${' '.repeat(apiLimit - 5)}\nX: y`;
    verify(exactInput.length === apiLimit, 'header-diff-exact-limit-fixture-size');
    const limitResults = await page.evaluate(async ({ value, fields, fieldUnits }) => {
      const atInputLimit = await window.HeaderDiff.compareHeaders(value, 'X: y');
      const overInputLimit = await window.HeaderDiff.compareHeaders(`${value}x`, 'X: y');
      const fieldAtLimit = `X:${'v'.repeat(fieldUnits - 2)}`;
      const fieldOverLimit = `${fieldAtLimit}v`;
      const atFieldLimit = await window.HeaderDiff.compareHeaders(fieldAtLimit, 'X: y');
      const overFieldLimit = await window.HeaderDiff.compareHeaders(fieldOverLimit, 'X: y');
      const atFieldsLimit = Array(fields).fill('X: y').join('\n');
      const overFieldsLimit = `${atFieldsLimit}\nX: y`;
      const atCountLimit = await window.HeaderDiff.compareHeaders(atFieldsLimit, 'X: y');
      const overCountLimit = await window.HeaderDiff.compareHeaders(overFieldsLimit, 'X: y');
      return {
        atInputLimit: atInputLimit?.ok === true,
        overInputLimit: overInputLimit?.ok === false && overInputLimit.error?.code === 'input-too-large',
        atFieldLimit: atFieldLimit?.ok === true,
        overFieldLimit: overFieldLimit?.ok === false && overFieldLimit.error?.code === 'field-too-large',
        atCountLimit: atCountLimit?.ok === true,
        overCountLimit: overCountLimit?.ok === false && overCountLimit.error?.code === 'too-many-fields'
      };
    }, { value: exactInput, fields: limits.fields, fieldUnits: limits.fieldUnits });
    verify(Object.values(limitResults).every(Boolean), 'header-diff-api-accepts-each-exact-limit-and-rejects-one-over');
    await setField('#left-headers', exactInput);
    await setField('#right-headers', exactInput);
    await page.click('#analyze-headers');
    await settle(page, () => document.querySelector('#compare-status')?.dataset.state === 'ready');
    verify(await page.evaluate(() => document.querySelector('#left-headers').value.length === document.querySelector('#left-headers').maxLength && document.querySelector('#unchanged-count').textContent === '1'), 'header-diff-ui-analyzes-at-exact-size-limit');
    await setField('#left-headers', `${exactInput}x`);
    await page.click('#analyze-headers');
    await settle(page, () => document.querySelector('#compare-status')?.dataset.state === 'error');
    verify(await hasNoRows(), 'header-diff-ui-rejects-one-unit-over-limit-without-stale-output');

    for (const width of [320, 375]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `header-diff-mobile-${width}-no-horizontal-overflow`);
      verify(await page.evaluate(() => [...document.querySelectorAll('#left-headers, #right-headers')].every((node) => Number.parseFloat(getComputedStyle(node).fontSize) >= 16)), `header-diff-mobile-${width}-input-font-at-least-16px`);
    }

    await page.click('#load-example');
    await page.click('#analyze-headers');
    await settle(page, () => document.querySelector('#compare-status')?.dataset.state === 'ready');
    verify(await page.evaluate(() => document.querySelector('#added-count').textContent === '1' && document.querySelector('#changed-count').textContent === '1'), 'header-diff-final-state-is-analyzed-synthetic-example');
    verify(externalRequests.length === 0, `header-diff-no-external-requests-${externalRequests.join('|')}`);
    verify(failedRequests.length === 0, `header-diff-no-failed-requests-${failedRequests.join('|')}`);
    verify(pageErrors.length === 0, `header-diff-no-page-errors-${pageErrors.join('|')}`);
    verify(consoleProblems.length === 0, `header-diff-no-console-problems-${consoleProblems.join('|')}`);
  } finally {
    for (const target of pages) detach(target);
    if (originalViewport) await page.setViewport(originalViewport);
  }
}
