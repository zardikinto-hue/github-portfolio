export default async function claimviewBrowser(page, { check, wait } = {}) {
  const verify = check ?? ((ok, label) => { if (!ok) throw new Error(label); });
  const settle = wait ?? ((target, predicate) => target.waitForFunction(predicate, { polling: 50, timeout: 3500 }));
  const originalViewport = page.viewport();
  const pageErrors = [];
  const externalRequests = [];
  const pageUrl = new URL(page.url());
  const onPageError = (error) => pageErrors.push(error.message);
  const onRequest = (request) => {
    try {
      const url = new URL(request.url());
      if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== pageUrl.origin) externalRequests.push(url.origin);
    } catch {}
  };
  const setInput = (value) => page.$eval('#compact-input', (node, text) => {
    node.value = text;
    node.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const analyze = () => page.click('#analyze-compact');
  const emptyReadout = () => page.evaluate(() => document.querySelector('#header-output').value === '' && document.querySelector('#claims-output').value === '' && document.querySelector('#header-output').disabled && document.querySelector('#claims-output').disabled && document.querySelector('#claim-list').children.length === 0 && document.querySelector('#result-content').hidden);

  page.on('pageerror', onPageError);
  page.on('request', onRequest);
  try {
    await page.waitForSelector('#compact-input');
    await settle(page, () => document.querySelector('#claimview-form')?.dataset.initialized === 'true');

    const noScript = await page.browser().newPage();
    try {
      await noScript.setJavaScriptEnabled(false);
      await noScript.goto(page.url(), { waitUntil: 'load' });
      verify(await noScript.evaluate(() => [...document.querySelectorAll('button')].every((node) => node.disabled)), 'claimview-no-script-buttons-disabled');
      verify(await noScript.evaluate(() => [...document.querySelectorAll('input, textarea, select')].every((node) => !node.hasAttribute('name'))), 'claimview-no-named-form-controls');
    } finally {
      await noScript.close();
    }

    verify(await emptyReadout(), 'claimview-initial-output-empty');
    verify(await page.evaluate(() => !document.querySelector('#analyze-compact').disabled && document.querySelector('#load-example').disabled === false && document.querySelector('#clear-compact').disabled === false), 'claimview-initialization-enables-controls');
    verify(await page.$eval('.claimview-boundary', (node) => node.textContent.includes('verified: false') && node.textContent.includes('Do not use this page to authenticate')), 'claimview-prominent-verification-boundary');
    verify(await page.evaluate(() => [...document.querySelectorAll('#claimview-form input, #claimview-form textarea, #claimview-form select')].every((node) => !node.hasAttribute('name'))), 'claimview-no-named-fields');

    await page.click('#load-example');
    await analyze();
    await settle(page, () => !document.querySelector('#result-content').hidden);
    verify(await page.$eval('#header-output', (node) => { const header = JSON.parse(node.value); return header.alg === 'HS256' && header.typ === 'JWT'; }), 'claimview-example-header-json');
    verify(await page.$eval('#claims-output', (node) => { const claims = JSON.parse(node.value); return claims.iss === 'example.invalid' && claims.aud === 'demo' && claims.iat === 1893456000 && claims.exp === 1893463200; }), 'claimview-example-claims-json');
    verify(await page.$eval('#claim-list', (node) => node.textContent.includes('Issuer') && node.textContent.includes('example.invalid') && node.textContent.includes('Audience') && node.textContent.includes('Expiration time') && node.textContent.includes('2030-01-01T02:00:00.000Z UTC')), 'claimview-labeled-claims-and-utc-interpretation');
    verify(await page.$eval('#signature-count', (node) => /Signature segment: \d+ encoded characters\. Content is not shown\./.test(node.textContent)), 'claimview-signature-count-only');
    verify(await page.$eval('#readout-state', (node) => node.textContent.includes('not verified')), 'claimview-readout-not-verified');
    verify(await page.evaluate(() => !document.body.innerText.includes(document.querySelector('#compact-input').value.split('.')[2])), 'claimview-signature-segment-absent-from-page-output');

    await page.click('#load-example');
    const malformedSignature = await page.$eval('#compact-input', (node) => `${node.value.slice(0, node.value.lastIndexOf('.') + 1)}a=`);
    await setInput(malformedSignature);
    verify(await emptyReadout(), 'claimview-edit-clears-stale-readout');
    await analyze();
    verify(await page.$eval('#claimview-status', (node) => node.dataset.state === 'error' && node.textContent.includes('not valid unpadded base64url')), 'claimview-malformed-signature-segment-error');
    verify(await emptyReadout(), 'claimview-malformed-segment-keeps-readout-empty');

    const invalidJson = await page.evaluate(() => {
      const enc = (text) => {
        const bytes = new TextEncoder().encode(text);
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
      };
      const head = enc(JSON.stringify({ alg: 'HS256' }));
      const claimPart = enc('{"iss":');
      const tail = enc('synthetic fixture bytes');
      return `${head}.${claimPart}.${tail}`;
    });
    await setInput(invalidJson);
    await analyze();
    verify(await page.$eval('#claimview-status', (node) => node.dataset.state === 'error' && node.textContent.includes('Payload part:') && node.textContent.includes('valid JSON')), 'claimview-invalid-json-error');
    verify(await emptyReadout(), 'claimview-invalid-json-keeps-readout-empty');

    await page.click('#load-example');
    await analyze();
    await settle(page, () => !document.querySelector('#result-content').hidden);
    await page.click('#clear-compact');
    verify(await page.$eval('#compact-input', (node) => node.value === ''), 'claimview-clear-resets-input');
    verify(await emptyReadout(), 'claimview-clear-resets-readout');

    for (const width of [320, 375]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `claimview-mobile-${width}-no-overflow`);
      verify(await page.evaluate(() => [...document.querySelectorAll('textarea')].every((node) => Number.parseFloat(getComputedStyle(node).fontSize) >= 16)), `claimview-mobile-${width}-textarea-size`);
      verify(await page.evaluate(() => document.querySelector('.claimview-results-panel').getBoundingClientRect().top > document.querySelector('.claimview-input-panel').getBoundingClientRect().top), `claimview-mobile-${width}-stacked-panes`);
    }
    if (originalViewport) await page.setViewport(originalViewport);

    await page.click('#load-example');
    await analyze();
    await settle(page, () => !document.querySelector('#result-content').hidden && document.querySelector('#claim-list').children.length > 0);
    verify(await page.$eval('#claimview-status', (node) => node.dataset.state === 'ready'), 'claimview-final-synthetic-fixture-analyzed');
    verify(externalRequests.length === 0, `claimview-no-external-requests-${externalRequests.join('|')}`);
    verify(pageErrors.length === 0, `claimview-no-page-errors-${pageErrors.join('|')}`);
  } finally {
    page.off('pageerror', onPageError);
    page.off('request', onRequest);
    if (originalViewport) await page.setViewport(originalViewport);
  }
}
