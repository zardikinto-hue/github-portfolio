import { createHash } from 'node:crypto';

export default async function hashmark(page, { check, wait } = {}) {
  const verify = check ?? ((ok, label) => { if (!ok) throw new Error(label); });
  const settle = wait ?? ((target, fn, ...args) => target.waitForFunction(fn, { polling: 50, timeout: 3500 }, ...args));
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
  page.on('pageerror', onPageError);
  page.on('request', onRequest);

  const waitForResults = () => settle(page, () => !document.querySelector('#hash-results').hidden);
  const digest = (selector) => page.$eval(selector, (node) => node.textContent);

  verify(await page.$eval('#page-title', (node) => node.textContent === 'Hashmark'), 'hashmark-title');
  verify(await page.$eval('#hash-results', (node) => node.hidden), 'hashmark-no-initial-results');
  verify(await page.$eval('#generate-checksums', (node) => node.disabled), 'hashmark-generate-disabled-initially');
  verify(await page.$eval('#download-ledger', (node) => node.disabled), 'hashmark-download-disabled-initially');
  verify(await page.$eval('#clear-hashmark', (node) => node.disabled), 'hashmark-clear-disabled-initially');

  await page.focus('#source-text');
  verify(await page.$eval('#generate-checksums', (node) => !node.disabled), 'hashmark-empty-text-becomes-runnable-on-focus');
  await page.focus('#generate-checksums');
  await page.keyboard.press('Enter');
  await waitForResults();
  verify(await digest('#digest-sha-256') === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'hashmark-empty-text-vector');

  await page.focus('#source-text');
  await page.keyboard.type('abc');
  verify(await page.$eval('#hash-results', (node) => node.hidden), 'hashmark-text-entry-invalidates-empty-digest');
  await page.focus('#generate-checksums');
  await page.keyboard.press('Enter');
  await waitForResults();
  const standard = {
    'SHA-256': 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    'SHA-384': 'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7',
    'SHA-512': 'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
  };
  verify(await digest('#digest-sha-256') === standard['SHA-256'], 'hashmark-sha256-abc');
  verify(await digest('#digest-sha-384') === standard['SHA-384'], 'hashmark-sha384-abc');
  verify(await digest('#digest-sha-512') === standard['SHA-512'], 'hashmark-sha512-abc');

  await page.evaluate((value) => { const input = document.querySelector('#expected-digest'); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); }, standard['SHA-256'].toUpperCase());
  verify(await page.$eval('#hash-results', (node) => node.hidden), 'hashmark-expected-edit-invalidates-results');
  await page.click('#generate-checksums');
  await waitForResults();
  verify(await page.$eval('#compare-status', (node) => node.dataset.state === 'match' && node.textContent === 'Matches SHA-256.'), 'hashmark-expected-match');

  const mismatch = `0${standard['SHA-256'].slice(1)}`;
  await page.evaluate((value) => { const input = document.querySelector('#expected-digest'); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); }, mismatch);
  verify(await page.$eval('#hash-results', (node) => node.hidden), 'hashmark-mismatch-edit-invalidates-results');
  await page.click('#generate-checksums');
  await waitForResults();
  verify(await page.$eval('#compare-status', (node) => node.dataset.state === 'mismatch' && node.textContent === 'Does not match SHA-256.'), 'hashmark-expected-mismatch');

  await page.evaluate(() => { const input = document.querySelector('#expected-digest'); input.value = 'z'.repeat(64); input.dispatchEvent(new Event('input', { bubbles: true })); });
  verify(await page.$eval('#compare-status', (node) => node.dataset.state === 'invalid' && node.textContent.includes('64 hexadecimal characters')), 'hashmark-invalid-expected-visible');
  await page.click('#generate-checksums');
  await waitForResults();
  verify(await page.$eval('#compare-status', (node) => node.dataset.state === 'invalid'), 'hashmark-invalid-expected-persists-after-hash');

  await page.evaluate(() => {
    const downloads = [];
    const createObjectURL = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { downloads.push(blob); return createObjectURL(blob); };
    HTMLAnchorElement.prototype.click = function captureHashmarkDownload() {
      if (this.download === 'hashmark-checksums.txt') window.__hashmarkDownloadName = this.download;
    };
    window.__hashmarkDownloads = downloads;
  });
  await page.click('#download-ledger');
  const ledger = await page.evaluate(async () => ({
    name: window.__hashmarkDownloadName,
    type: window.__hashmarkDownloads[0]?.type,
    bytes: [...new Uint8Array(await window.__hashmarkDownloads[0].arrayBuffer())],
    text: await window.__hashmarkDownloads[0]?.text(),
  }));
  verify(ledger.name === 'hashmark-checksums.txt' && ledger.type === 'text/plain;charset=utf-8', 'hashmark-download-name-and-mime');
  const expectedLedger = [
    'Hashmark checksum ledger',
    'Source: pasted text (UTF-8)',
    'Input bytes: 3',
    '',
    `SHA-256: ${standard['SHA-256']}`,
    `SHA-384: ${standard['SHA-384']}`,
    `SHA-512: ${standard['SHA-512']}`,
    '',
  ].join('\n');
  const expectedLedgerBytes = [...new TextEncoder().encode(expectedLedger)];
  verify(ledger.text === expectedLedger, 'hashmark-download-ledger-content');
  verify(JSON.stringify(ledger.bytes) === JSON.stringify(expectedLedgerBytes), 'hashmark-download-blob-bytes');

  await page.focus('#source-text');
  await page.keyboard.type('!');
  verify(await page.$eval('#hash-results', (node) => node.hidden), 'hashmark-text-edit-invalidates-results');
  verify(await page.$eval('#download-ledger', (node) => node.disabled), 'hashmark-text-edit-disables-download');

  const binaryDigest = createHash('sha256').update(Buffer.from([0x00, 0xff])).digest('hex');
  await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array([0x00, 0xff])], 'checksum.bin', { type: 'application/octet-stream' }));
    const input = document.querySelector('#source-file');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  verify(await page.$eval('#file-name', (node) => node.textContent === 'Selected file: checksum.bin'), 'hashmark-file-selection-label');
  await page.click('#generate-checksums');
  await waitForResults();
  verify(await digest('#digest-sha-256') === binaryDigest, 'hashmark-exact-binary-file-bytes');
  verify(await page.$eval('#result-meta', (node) => node.textContent.includes('Exact selected file bytes') && node.textContent.includes('2 bytes')), 'hashmark-file-byte-count');

  await page.evaluate(() => {
    window.__hashmarkResolvePending = null;
    window.__hashmarkOriginalBlobArrayBuffer = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = function pendingHashmarkRead() {
      if (this.name !== 'pending.bin') return window.__hashmarkOriginalBlobArrayBuffer.call(this);
      return new Promise((resolve) => { window.__hashmarkResolvePending = resolve; });
    };
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array([1, 2, 3])], 'pending.bin'));
    const input = document.querySelector('#source-file');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.click('#generate-checksums');
  await settle(page, () => typeof window.__hashmarkResolvePending === 'function');
  await page.click('#clear-hashmark');
  await page.evaluate(() => {
    window.__hashmarkResolvePending(new Uint8Array([1, 2, 3]).buffer);
    Blob.prototype.arrayBuffer = window.__hashmarkOriginalBlobArrayBuffer;
  });
  await settle(page, () => document.querySelector('#hash-results').hidden && document.querySelector('#hashmark-status').textContent.startsWith('Cleared.'));
  verify(await page.$eval('#download-ledger', (node) => node.disabled), 'hashmark-clear-invalidates-pending-file');

  for (const width of [360, 320]) {
    await page.setViewport({ width, height: 900 });
    const layout = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      fields: [...document.querySelectorAll('textarea, input, select')].map((node) => Number.parseFloat(getComputedStyle(node).fontSize)),
    }));
    verify(layout.document <= layout.viewport, `hashmark-no-overflow-${width}`);
    verify(layout.fields.every((fontSize) => fontSize >= 16), `hashmark-touch-input-size-${width}`);
  }

  verify(externalRequests.length === 0, 'hashmark-no-external-requests');
  verify(pageErrors.length === 0, `hashmark-no-page-errors-${pageErrors.join('|')}`);
  page.off('pageerror', onPageError);
  page.off('request', onRequest);
}
