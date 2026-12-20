async function checkFailClosed(page, check) {
  const source = new URL(page.url());
  source.search = source.hash = '';
  const scriptPath = new URL('calforge.js', source).pathname;
  for (const scenario of ['javascript-disabled', 'script-blocked']) {
    const fresh = await page.browser().newPage();
    const nativeRequests = [];
    const externalRequests = [];
    let submitting = false;
    try {
      if (scenario === 'javascript-disabled') await fresh.setJavaScriptEnabled(false);
      await fresh.setRequestInterception(true);
      fresh.on('request', (request) => {
        const target = new URL(request.url());
        if (target.origin !== source.origin) { externalRequests.push(request.url()); return request.abort(); }
        if (submitting && request.isNavigationRequest()) {
          nativeRequests.push({ url: request.url(), method: request.method(), body: request.postData() });
          return request.respond({ status: 200, contentType: 'text/html', body: '<!doctype html><link rel="icon" href="favicon.svg"><title>Native form submission probe</title>' });
        }
        if (scenario === 'script-blocked' && target.pathname === scriptPath) return request.abort();
        return request.continue();
      });
      await fresh.goto(source.href, { waitUntil: 'load' });
      check(await fresh.evaluate(() => !window.Calforge && !document.querySelector('#calforge-form').dataset.initialized && document.querySelector('#generate-event').disabled), `calforge-${scenario}-generation-fails-closed`);
      check(await fresh.evaluate(() => {
        document.querySelector('#event-title').value = 'private-calforge-title + 漢字';
        document.querySelector('#event-description').value = 'private-calforge-description & confidential\nsecond line';
        return Array.from(new FormData(document.querySelector('#calforge-form'))).length === 0;
      }), `calforge-${scenario}-no-successful-named-fields`);
      submitting = true;
      await Promise.all([
        fresh.waitForNavigation({ waitUntil: 'load' }),
        fresh.evaluate(() => HTMLFormElement.prototype.submit.call(document.querySelector('#calforge-form'))),
      ]);
      check(nativeRequests.length === 1 && nativeRequests[0].method === 'GET' && !new URL(nativeRequests[0].url).search && !nativeRequests[0].body, `calforge-${scenario}-forced-native-get-has-no-event-data`);
      check(externalRequests.length === 0, `calforge-${scenario}-same-origin-only`);
    } finally {
      await fresh.close();
    }
  }
}

export default async function calforgeBrowser(page, { check, wait }) {
  const originalViewport = page.viewport();
  const set = async (id, value) => page.$eval(`#${id}`, (node, text) => { node.value = text; node.dispatchEvent(new Event('input', { bubbles: true })); }, value);
  const output = () => page.$eval('#ics-output', (node) => node.value);
  const status = () => page.$eval('#calforge-status', (node) => node.textContent);
  const generate = () => page.click('#generate-event');
  const exportsDisabled = () => page.evaluate(() => document.querySelector('#download-event').disabled && document.querySelector('#copy-event').disabled && document.querySelector('#ics-output').value === '');

  try {
    await checkFailClosed(page, check);
    await page.waitForSelector('#event-title');
    check(await page.$eval('#generate-event', (node) => !node.disabled), 'calforge-generation-enabled-after-initialization');
    await page.click('#example-event');
    check(await page.evaluate(() => typeof window.Calforge?.buildCalendar === 'function' && document.querySelector('#event-title').value === 'Studio planning'), 'calforge-pure-api-and-fixed-example');
    check(await exportsDisabled(), 'calforge-no-file-before-explicit-generation');
    check(await page.$eval('#ics-details', (node) => !node.open), 'calforge-raw-preview-collapsed');
    await generate();
    check((await status()).includes('Calendar file generated') && (await output()).includes('DTSTART:20270415T090000Z\nDTEND:20270415T100000Z'), 'calforge-explicit-utc-generation');
    check(await page.$eval('#summary-state', (node) => node.textContent === 'Generated'), 'calforge-summary-reflects-generated-state');
    const firstUID = (await output()).split('\n').find((line) => line.startsWith('UID:'));
    await generate();
    check((await output()).split('\n').find((line) => line.startsWith('UID:')) !== firstUID, 'calforge-new-id-only-on-generation');

    await set('event-title', '<img src=x onerror=alert(1)>');
    check(await exportsDisabled(), 'calforge-edit-invalidates-current-file');
    check(await page.evaluate(() => document.querySelector('#summary-title').textContent === '<img src=x onerror=alert(1)>' && !document.querySelector('#summary-title img')), 'calforge-summary-is-safe-text');
    await generate();
    check((await output()).includes('SUMMARY:<img src=x onerror=alert(1)>'), 'calforge-markup-serialized-as-text');
    await set('end-time', '08:00');
    await generate();
    check(await exportsDisabled() && await page.$eval('#end-date', (node) => node.getAttribute('aria-invalid') === 'true' && node === document.activeElement), 'calforge-invalid-end-clears-file-and-focuses-error');
    check((await status()).includes('End must be later'), 'calforge-accessible-end-error');
    await set('end-date', '2027-04-16');
    await set('start-time', '23:30');
    await set('end-time', '00:30');
    await page.select('#event-mode', 'floating');
    check(await exportsDisabled(), 'calforge-mode-change-invalidates-file');
    await generate();
    check((await output()).includes('DTSTART:20270415T233000\nDTEND:20270416T003000\n') && !(await output()).includes('TZID'), 'calforge-floating-wall-clock-no-conversion');
    check(await page.$eval('#mode-help', (node) => node.textContent.includes('No time zone conversion') && node.textContent.includes('ambiguity')), 'calforge-floating-warning-explicit');
    check(await page.$eval('#summary-duration', (node) => node.textContent === '1 hour by wall clock'), 'calforge-overnight-duration');

    await page.select('#event-mode', 'all-day');
    await set('start-date', '2028-02-28');
    await set('end-date', '2028-02-29');
    check(await page.evaluate(() => document.querySelector('#time-fields').hidden && document.querySelector('#start-time').disabled && document.querySelector('#end-date-label').textContent === 'Last day'), 'calforge-all-day-accessible-controls');
    await generate();
    check((await output()).includes('DTSTART;VALUE=DATE:20280228\nDTEND;VALUE=DATE:20280301\n') && !(await output()).includes('DTSTART:'), 'calforge-all-day-exclusive-leap-end');
    check(await page.$eval('#summary-duration', (node) => node.textContent === '2 days, inclusive'), 'calforge-all-day-summary');

    await page.evaluate(() => {
      const state = { descriptor: Object.getOwnPropertyDescriptor(navigator, 'clipboard'), create: URL.createObjectURL, revoke: URL.revokeObjectURL, click: HTMLAnchorElement.prototype.click, copied: '', downloaded: null, revoked: false };
      window.__calforgeBrowserTest = state;
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { state.copied = text; } } });
      URL.createObjectURL = (blob) => { state.downloaded = { blob }; state.revoked = false; return 'blob:calforge-browser-test'; };
      URL.revokeObjectURL = (url) => { if (url === 'blob:calforge-browser-test') state.revoked = true; };
      HTMLAnchorElement.prototype.click = function capture() {
        if (this.download === 'calforge.ics') { state.downloaded.filename = this.download; state.downloaded.href = this.href; state.downloaded.revokedAtClick = state.revoked; }
        else state.click.call(this);
      };
    });
    await page.click('#download-event');
    check(await page.evaluate(async () => {
      const state = window.__calforgeBrowserTest;
      const text = await state.downloaded.blob.text();
      state.downloaded.text = text;
      return state.downloaded.filename === 'calforge.ics' && state.downloaded.blob.type === 'text/calendar;charset=utf-8' && state.downloaded.href === 'blob:calforge-browser-test' && !state.downloaded.revokedAtClick && text.endsWith('\r\n') && text.replaceAll('\r\n', '\n') === document.querySelector('#ics-output').value;
    }), 'calforge-actual-download-blob-filename-mime-and-crlf');
    await wait(page, () => window.__calforgeBrowserTest.revoked);
    check(await page.evaluate(() => window.__calforgeBrowserTest.revoked), 'calforge-download-url-revoked-after-start');
    await page.click('#copy-event');
    await wait(page, () => document.querySelector('#export-status').textContent === 'ICS copied.');
    check(await page.evaluate(() => window.__calforgeBrowserTest.copied === window.__calforgeBrowserTest.downloaded.text), 'calforge-copy-identical-file-and-id');
    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('denied'); }; });
    await page.click('#copy-event');
    await wait(page, () => document.querySelector('#export-status').textContent.includes('Clipboard unavailable'));
    check(await page.evaluate(() => document.querySelector('#ics-details').open && document.activeElement.id === 'ics-output' && document.activeElement.selectionStart === 0 && document.activeElement.selectionEnd === document.activeElement.value.length), 'calforge-copy-failure-expands-and-selects-preview');

    await page.evaluate(() => { navigator.clipboard.writeText = () => new Promise((resolve, reject) => { window.__calforgeBrowserTest.oldCopy = { resolve, reject }; }); });
    await page.click('#copy-event');
    await set('event-location', 'Changed location');
    await page.evaluate(() => window.__calforgeBrowserTest.oldCopy.reject(new Error('old denied')));
    check(await exportsDisabled() && await page.$eval('#export-status', (node) => node.textContent === '') && await page.$eval('#ics-output', (node) => node !== document.activeElement), 'calforge-stale-copy-failure-does-not-select-or-announce');
    await generate();
    await page.evaluate(() => {
      const state = window.__calforgeBrowserTest;
      state.copies = [];
      navigator.clipboard.writeText = () => new Promise((resolve, reject) => state.copies.push({ resolve, reject }));
    });
    await page.click('#copy-event');
    await page.click('#copy-event');
    await page.evaluate(() => window.__calforgeBrowserTest.copies[1].resolve());
    await wait(page, () => document.querySelector('#export-status').textContent === 'ICS copied.');
    await page.evaluate(() => window.__calforgeBrowserTest.copies[0].reject(new Error('older failure')));
    check(await page.$eval('#export-status', (node) => node.textContent === 'ICS copied.'), 'calforge-latest-copy-operation-wins');

    await page.click('#clear-event');
    check(await page.evaluate(() => ['event-title', 'start-date', 'end-date', 'start-time', 'end-time', 'event-location', 'event-description'].every((id) => document.querySelector(`#${id}`).value === '' && !document.querySelector(`#${id}`).hasAttribute('aria-invalid')) && document.querySelector('#event-mode').value === 'utc' && document.activeElement.id === 'event-title' && !document.querySelector('#ics-details').open), 'calforge-clear-resets-all-field-states-and-focus');
    check(await exportsDisabled(), 'calforge-clear-removes-generated-file');
    await generate();
    check(await page.$eval('#event-title', (node) => node.getAttribute('aria-invalid') === 'true') && await exportsDisabled(), 'calforge-required-title-invalid');
    await page.click('#example-event');
    check(await page.evaluate(() => !document.querySelector('[aria-invalid=true]') && document.querySelector('#event-title').value === 'Studio planning' && !document.querySelector('#start-time').disabled), 'calforge-example-resets-errors-and-mode');
    await page.focus('#event-description');
    await page.keyboard.down('Control');
    await page.keyboard.press('Enter');
    await page.keyboard.up('Control');
    await wait(page, () => !document.querySelector('#download-event').disabled);
    check((await output()).includes('BEGIN:VEVENT'), 'calforge-keyboard-generation');
    await page.keyboard.press('Tab');
    check(await page.$eval('#generate-event', (node) => node === document.activeElement && node.matches(':focus-visible') && getComputedStyle(node).outlineStyle !== 'none'), 'calforge-visible-keyboard-focus');

    for (const width of [375, 320]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `calforge-mobile-${width}-no-overflow`);
      check(await page.evaluate(() => [...document.querySelectorAll('input,select,textarea')].filter((node) => !node.disabled).every((node) => Number.parseFloat(getComputedStyle(node).fontSize) >= 16) && [...document.querySelectorAll('label,button,summary')].every((node) => Number.parseFloat(getComputedStyle(node).fontSize) >= 12)), `calforge-mobile-${width}-legible-controls`);
      check(await page.evaluate(() => document.querySelector('.event-result').getBoundingClientRect().top > document.querySelector('.event-form').getBoundingClientRect().top), `calforge-mobile-${width}-stacked-summary`);
    }
  } finally {
    await page.evaluate(() => {
      const state = window.__calforgeBrowserTest;
      if (state) {
        if (state.descriptor) Object.defineProperty(navigator, 'clipboard', state.descriptor);
        else delete navigator.clipboard;
        URL.createObjectURL = state.create;
        URL.revokeObjectURL = state.revoke;
        HTMLAnchorElement.prototype.click = state.click;
        delete window.__calforgeBrowserTest;
      }
      document.querySelector('#clear-event')?.click();
      document.activeElement?.blur();
      window.scrollTo(0, 0);
    });
    if (originalViewport) await page.setViewport(originalViewport);
  }
}
