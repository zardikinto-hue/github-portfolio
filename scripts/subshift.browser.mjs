export default async function subshiftBrowser(page, { check, wait }) {
  const originalViewport = page.viewport();
  const setInput = (value) => page.$eval('#subtitle-input', (node, text) => { node.value = text; node.dispatchEvent(new Event('input', { bubbles: true })); }, value);
  const setOffset = (value) => page.$eval('#offset-seconds', (node, text) => { node.value = text; node.dispatchEvent(new Event('input', { bubbles: true })); }, value);
  const output = () => page.$eval('#subtitle-output', (node) => node.value);
  const status = () => page.$eval('#subshift-status', (node) => node.textContent);
  const run = () => page.click('#apply-subtitles');
  const noOutput = () => page.evaluate(() => !document.querySelector('#subtitle-output').value && document.querySelector('#subtitle-output').disabled && document.querySelector('#copy-subtitles').disabled && document.querySelector('#download-subtitles').disabled);
  try {
    await page.waitForSelector('#subtitle-input');
    check(await page.evaluate(() => typeof window.Subshift?.shiftSubtitles === 'function' && typeof window.Subshift?.parseOffset === 'function'), 'subshift-browser-pure-api');
    check(await page.evaluate(() => !document.querySelector('#subshift-form [name]')), 'subshift-form-fields-not-successful-submission-controls');
    check(await noOutput(), 'subshift-initial-exports-disabled');
    await page.click('#example-subtitles'); await run();
    const exampleVtt = await output();
    check(exampleVtt.startsWith('WEBVTT\n\n00:00:00.750 --> 00:00:03.250') && exampleVtt.includes('We follow it home.'), 'subshift-real-source-shift-and-conversion');
    check(await page.$eval('#cue-overview', (node) => node.textContent.includes('00:00:00.750') && node.textContent.includes('The paper boat')) && (await status()).includes('1250 ms'), 'subshift-overview-and-status-match-generated-cues');

    await setInput(exampleVtt); await setOffset('1.250'); await page.select('#target-format', 'srt');
    check(await noOutput(), 'subshift-input-and-options-invalidate-exports');
    await run();
    check(await page.evaluate(() => document.querySelector('#subtitle-output').value === window.Subshift.EXAMPLE), 'subshift-srt-vtt-roundtrip-through-ui');
    await setInput('not subtitles');
    check(await noOutput(), 'subshift-source-edit-clears-stale-output'); await run();
    check((await status()).includes('Cue 1') && await page.$eval('#subtitle-input', (node) => node.getAttribute('aria-invalid') === 'true'), 'subshift-invalid-source-accessible-error');
    check(await noOutput(), 'subshift-invalid-source-no-stale-export');

    const sample = '00:00:00,001 --> 00:00:01,000\n<img src=x onerror=alert(1)>\nSecond line';
    await setInput(sample); await setOffset('-0.001'); await run();
    check((await output()).includes('00:00:00,000') && await page.$eval('#cue-overview', (node) => !node.querySelector('img') && node.textContent.includes('<img src=x onerror=alert(1)>')), 'subshift-exact-one-ms-shift-and-safe-text-preview');
    await setOffset('-0.002'); check(await noOutput(), 'subshift-offset-edit-invalidates'); await run();
    check((await status()).includes('Cue 1 would start before') && await noOutput() && await page.$eval('#offset-seconds', (node) => node.getAttribute('aria-invalid') === 'true'), 'subshift-negative-rejection-no-clipping');
    await setOffset('0.0001'); await run(); check((await status()).includes('3 decimal') && await noOutput(), 'subshift-excess-offset-precision-rejected');
    await setInput('99:59:59,000 --> 99:59:59,999\nHigh cue'); await setOffset('0.001'); await run();
    check((await status()).includes('Cue 1 would end after') && await noOutput(), 'subshift-overflow-rejection');
    await setInput('WEBVTT\n\n00:01.000 --> 00:02.000 line:20%\nText'); await setOffset('0'); await run();
    check((await status()).includes('Timing settings are not supported') && await noOutput(), 'subshift-style-settings-explicitly-rejected');

    await setInput('WEBVTT\n\nSTYLE\n00:01.000 --> 00:02.000\nA named cue'); await page.select('#target-format', 'vtt'); await run();
    check((await output()).includes('\n\nSTYLE\n00:00:01.000'), 'subshift-reserved-looking-cue-identifier-preserved');
    await page.select('#target-format', 'srt'); check(await noOutput(), 'subshift-format-change-clears-output'); await run();
    check((await output()).startsWith('1\n') && (await status()).includes('identifiers were dropped'), 'subshift-identifier-loss-explained-for-srt');

    await setInput('WEBVTT\n\n00:01.000 --> 00:03.000\nA <00:01.500>B'); await setOffset('1'); await page.select('#target-format', 'vtt'); await run();
    check((await status()).includes('Timed cue tags are not supported') && (await status()).includes('internal timing cannot be preserved') && await noOutput(), 'subshift-vtt-timed-tags-rejected-without-stale-output');
    await setInput('00:00:01,000 --> 00:00:03,000\n<b>Bold</b> <i>Italic</i>'); await setOffset('0'); await run();
    check((await output()).includes('<b>Bold</b> <i>Italic</i>') && await page.$eval('#cue-overview', (node) => !node.querySelector('b, i') && node.textContent.includes('<b>Bold</b> <i>Italic</i>')), 'subshift-ordinary-bold-italic-markup-stays-literal');
    await setInput('00:00:01,000 --> 00:00:03,000\nA <100:00:01.500>B'); await run();
    check((await status()).includes('Timed cue tags are not supported') && await noOutput() && await page.$eval('#subtitle-input', (node) => node.getAttribute('aria-invalid') === 'true'), 'subshift-srt-to-vtt-timed-tags-rejected-without-stale-output');
    await page.select('#target-format', 'srt'); await run();
    check((await status()).includes('Timed cue tags are not supported') && await noOutput(), 'subshift-srt-to-srt-timed-tags-rejected');

    await setInput(sample); await setOffset('0'); await page.focus('#subtitle-input');
    await page.keyboard.down('Control'); await page.keyboard.press('Enter'); await page.keyboard.up('Control');
    await wait(page, () => !document.querySelector('#copy-subtitles').disabled);
    check((await output()).startsWith('1\n00:00:00,001'), 'subshift-keyboard-shortcut-applies');
    check(await page.$eval('#subtitle-input', (node) => node === document.activeElement && node.matches(':focus-visible') && getComputedStyle(node).outlineStyle !== 'none'), 'subshift-keyboard-visible-focus');

    await page.evaluate(() => {
      window.__subshiftBrowserTest = { descriptor: Object.getOwnPropertyDescriptor(navigator, 'clipboard'), fileDescriptor: Object.getOwnPropertyDescriptor(document.querySelector('#subtitle-file'), 'files'), copied: '', create: URL.createObjectURL, revoke: URL.revokeObjectURL, click: HTMLAnchorElement.prototype.click, downloaded: null, revoked: false };
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__subshiftBrowserTest.copied = text; } } });
    });
    await page.click('#copy-subtitles'); await wait(page, () => document.querySelector('#export-status').textContent === 'Output copied.');
    check(await page.evaluate(() => window.__subshiftBrowserTest.copied === document.querySelector('#subtitle-output').value), 'subshift-explicit-copy');
    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('denied'); }; });
    await page.click('#copy-subtitles'); await wait(page, () => document.querySelector('#export-status').textContent.includes('Clipboard unavailable'));
    check(await page.$eval('#subtitle-output', (node) => node === document.activeElement && node.selectionEnd === node.value.length), 'subshift-copy-failure-selects-output');
    await page.evaluate(() => { navigator.clipboard.writeText = () => new Promise((resolve) => { window.__subshiftBrowserTest.resolveCopy = resolve; }); });
    await page.click('#copy-subtitles'); await setOffset('0.001');
    await page.evaluate(() => window.__subshiftBrowserTest.resolveCopy());
    check(await page.$eval('#export-status', (node) => node.textContent === '') && await noOutput(), 'subshift-pending-clipboard-cannot-restore-stale-state');

    await run();
    await page.evaluate(() => {
      const state = window.__subshiftBrowserTest;
      URL.createObjectURL = (blob) => { state.downloaded = { blob }; state.revoked = false; return 'blob:subshift-browser-test'; };
      URL.revokeObjectURL = (url) => { if (url === 'blob:subshift-browser-test') state.revoked = true; };
      HTMLAnchorElement.prototype.click = function capture() { if (this.download.startsWith('subshift.')) state.downloaded.filename = this.download; else state.click.call(this); };
    });
    for (const format of ['srt', 'vtt']) {
      await page.select('#target-format', format); await run(); await page.click('#download-subtitles');
      check(await page.evaluate((extension) => { const state = window.__subshiftBrowserTest; return state.downloaded.filename === `subshift.${extension}` && !state.revoked; }, format), `subshift-download-${format}-delays-revocation`);
      await wait(page, () => window.__subshiftBrowserTest.revoked);
      check(await page.evaluate(async (extension) => { const state = window.__subshiftBrowserTest; return state.downloaded.blob.type === (extension === 'vtt' ? 'text/vtt;charset=utf-8' : 'application/x-subrip;charset=utf-8') && await state.downloaded.blob.text() === document.querySelector('#subtitle-output').value; }, format), `subshift-download-${format}-fixture-and-mime`);
    }

    await page.evaluate(() => {
      const file = document.querySelector('#subtitle-file');
      window.__subshiftBrowserTest.fileRead = false;
      Object.defineProperty(file, 'files', { configurable: true, value: [{ size: window.Subshift.LIMITS.fileBytes + 1, arrayBuffer: async () => { window.__subshiftBrowserTest.fileRead = true; return new ArrayBuffer(0); } }] });
      file.dispatchEvent(new Event('change', { bubbles: true }));
    });
    check(await page.evaluate(() => !window.__subshiftBrowserTest.fileRead) && (await status()).includes('it was not read') && await noOutput(), 'subshift-import-checks-byte-limit-before-array-buffer');
    await page.evaluate(() => {
      const file = document.querySelector('#subtitle-file');
      Object.defineProperty(file, 'files', { configurable: true, value: [{ size: 40, arrayBuffer: () => new Promise((resolve) => { window.__subshiftBrowserTest.resolveFile = resolve; }) }] });
      file.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.click('#clear-subtitles'); await page.evaluate(() => window.__subshiftBrowserTest.resolveFile(new TextEncoder().encode('00:01.000 --> 00:02.000\nOld import').buffer));
    check(await page.$eval('#subtitle-input', (node) => node.value === '') && await noOutput(), 'subshift-clear-cancels-pending-import');
    await page.evaluate(() => {
      const file = document.querySelector('#subtitle-file');
      Object.defineProperty(file, 'files', { configurable: true, value: [{ size: 40, arrayBuffer: () => new Promise((resolve) => { window.__subshiftBrowserTest.resolveFile = resolve; }) }] });
      file.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await setInput('00:00:01,000 --> 00:00:02,000\nNewer edit');
    await page.evaluate(() => window.__subshiftBrowserTest.resolveFile(new TextEncoder().encode('00:01.000 --> 00:02.000\nOlder file').buffer));
    check(await page.$eval('#subtitle-input', (node) => node.value.includes('Newer edit')), 'subshift-later-edit-wins-over-pending-import');
    await page.evaluate(() => {
      const file = document.querySelector('#subtitle-file');
      Object.defineProperty(file, 'files', { configurable: true, value: [{ size: 40, arrayBuffer: () => new Promise((resolve) => { window.__subshiftBrowserTest.resolveFile = resolve; }) }] });
      file.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.evaluate(() => {
      const file = document.querySelector('#subtitle-file');
      Object.defineProperty(file, 'files', { configurable: true, value: [{ size: 100, arrayBuffer: async () => new TextEncoder().encode('WEBVTT\n\n00:01.000 --> 00:02.000\nImported synthetic text').buffer }] });
      file.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await wait(page, () => document.querySelector('#subtitle-input').value.includes('Imported synthetic text'));
    await page.evaluate(() => window.__subshiftBrowserTest.resolveFile(new TextEncoder().encode('00:01.000 --> 00:02.000\nOlder file').buffer));
    check(await page.$eval('#subtitle-input', (node) => node.value.includes('Imported synthetic text')), 'subshift-latest-import-wins');
    await run(); check((await output()).includes('Imported synthetic text'), 'subshift-local-file-import-then-apply');
    await page.evaluate(() => {
      const file = document.querySelector('#subtitle-file');
      Object.defineProperty(file, 'files', { configurable: true, value: [{ size: 600_000, arrayBuffer: async () => new TextEncoder().encode('x'.repeat(window.Subshift.LIMITS.inputUnits + 1)).buffer }] });
      file.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await wait(page, () => document.querySelector('#subshift-status').textContent.includes('500,000 UTF-16'));
    check(await noOutput() && await page.$eval('#subtitle-input', (node) => node.value.includes('Imported synthetic text')), 'subshift-decoded-import-limit-preserves-source-without-stale-output');
    await page.evaluate(() => {
      const file = document.querySelector('#subtitle-file');
      Object.defineProperty(file, 'files', { configurable: true, value: [{ size: 40, arrayBuffer: async () => { throw new Error('unreadable'); } }] });
      file.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await wait(page, () => document.querySelector('#subshift-status').textContent.includes('could not be read'));
    check(await noOutput(), 'subshift-import-failure-no-stale-output');

    await run();
    await page.evaluate(() => {
      const state = window.__subshiftBrowserTest, file = document.querySelector('#subtitle-file');
      if (state.fileDescriptor) Object.defineProperty(file, 'files', state.fileDescriptor); else delete file.files;
      state.sourceBeforeEncoding = document.querySelector('#subtitle-input').value;
      const bytes = new Uint8Array([...new TextEncoder().encode('1\n00:00:01,000 --> 00:00:02,000\ncaf'), 0xe9]);
      const transfer = new DataTransfer(); transfer.items.add(new File([bytes], 'windows-1252.srt', { type: 'application/x-subrip' }));
      file.files = transfer.files; state.realInvalidFile = file.files[0] instanceof File;
      file.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await wait(page, () => document.querySelector('#subshift-status').textContent.includes('not valid UTF-8'));
    check(await page.evaluate(() => window.__subshiftBrowserTest.realInvalidFile && document.querySelector('#subtitle-input').value === window.__subshiftBrowserTest.sourceBeforeEncoding) && (await status()).includes('Re-save it as UTF-8 or paste converted text') && await noOutput(), 'subshift-real-invalid-utf8-file-keeps-source-and-clears-exports');
    await page.evaluate(() => {
      const source = '\uFEFF1\n00:00:01,000 --> 00:00:02,000\nCafé — Привет 😀 �\n<b>Bold</b> <i>Italic</i>';
      const transfer = new DataTransfer(); transfer.items.add(new File([new TextEncoder().encode(source)], 'unicode-bom.srt', { type: 'application/x-subrip' }));
      const file = document.querySelector('#subtitle-file'); file.files = transfer.files;
      file.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await wait(page, () => document.querySelector('#subtitle-input').value.startsWith('\uFEFF1'));
    check(await page.evaluate(() => window.Subshift.parseSubtitles(document.querySelector('#subtitle-input').value).bom === true) && await noOutput(), 'subshift-real-utf8-unicode-file-preserves-leading-bom-for-parser');
    await setOffset('0'); await page.select('#target-format', 'vtt'); await run();
    check((await output()).startsWith('WEBVTT\n\n') && (await output()).includes('Café — Привет 😀 �\n<b>Bold</b> <i>Italic</i>') && await page.$eval('#cue-overview', (node) => !node.querySelector('b, i') && node.textContent.includes('Привет 😀 �')), 'subshift-real-utf8-unicode-and-intentional-replacement-glyph-survive-export');

    await page.click('#clear-subtitles');
    check(await noOutput() && await page.evaluate(() => document.querySelector('#subtitle-input').value === '' && document.activeElement.id === 'subtitle-input' && document.querySelector('#offset-seconds').value === '0'), 'subshift-clear-resets-and-focuses');
    await page.click('#example-subtitles'); await run();
    for (const width of [375, 320]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `subshift-mobile-${width}-no-overflow`);
      check(await page.evaluate(() => [...document.querySelectorAll('input, select, textarea')].every((node) => Number.parseFloat(getComputedStyle(node).fontSize) >= 16 && node.getBoundingClientRect().right <= innerWidth)), `subshift-mobile-${width}-legible-inputs`);
    }
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    check(await page.$eval('#apply-subtitles', (node) => getComputedStyle(node).animationName === 'none'), 'subshift-reduced-motion-no-animation');
  } finally {
    await page.evaluate(() => {
      const state = window.__subshiftBrowserTest;
      if (state) {
        if (state.descriptor) Object.defineProperty(navigator, 'clipboard', state.descriptor); else delete navigator.clipboard;
        const file = document.querySelector('#subtitle-file');
        if (state.fileDescriptor) Object.defineProperty(file, 'files', state.fileDescriptor); else delete file.files;
        URL.createObjectURL = state.create; URL.revokeObjectURL = state.revoke; HTMLAnchorElement.prototype.click = state.click;
        delete window.__subshiftBrowserTest;
      }
      document.querySelector('#clear-subtitles')?.click(); document.activeElement?.blur(); window.scrollTo(0, 0);
    });
    await page.emulateMediaFeatures([]);
    await page.setViewport(originalViewport);
  }
}
