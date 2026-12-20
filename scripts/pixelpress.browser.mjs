export default async function pixelpressBrowser(page, { check, wait }) {
  const originalViewport = page.viewport();
  const set = async (selector, value) => page.$eval(selector, (node, next) => {
    node.value = String(next); node.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const state = (value) => wait(page, (next) => document.querySelector('#pixelpress-status').dataset.state === next, value);
  const selectImage = async (width = 320, height = 180, mime = 'image/png', orientation = 1) => {
    await page.evaluate(async ({ width, height, mime, orientation }) => {
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
      const context = canvas.getContext('2d'); context.fillStyle = '#176d63'; context.fillRect(0, 0, width / 2, height);
      let blob = await new Promise((resolve) => canvas.toBlob(resolve, mime));
      if (orientation !== 1) {
        const exif = new Uint8Array(36), view = new DataView(exif.buffer);
        exif.set([255, 225, 0, 34, 69, 120, 105, 102, 0, 0, 73, 73]);
        view.setUint16(12, 42, true); view.setUint32(14, 8, true); view.setUint16(18, 1, true);
        view.setUint16(20, 274, true); view.setUint16(22, 3, true); view.setUint32(24, 1, true); view.setUint16(28, orientation, true);
        const bytes = new Uint8Array(await blob.arrayBuffer()); blob = new Blob([bytes.subarray(0, 2), exif, bytes.subarray(2)], { type: mime });
      }
      const file = new File([blob], 'synthetic-image.' + (mime === 'image/jpeg' ? 'jpg' : 'png'), { type: mime });
      const transfer = new DataTransfer(); transfer.items.add(file);
      const input = document.querySelector('#image-file'); input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    }, { width, height, mime, orientation });
  };
  const selectBad = async (kind) => page.evaluate((kind) => {
    let file;
    if (kind === 'svg') file = new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], 'image.svg', { type: 'image/svg+xml' });
    else if (kind === 'oversize') file = new File([new Uint8Array(20 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' });
    else if (kind === 'header') {
      const bytes = new Uint8Array(45), view = new DataView(bytes.buffer);
      bytes.set([137, 80, 78, 71, 13, 10, 26, 10]); view.setUint32(8, 13); bytes.set([73, 72, 68, 82], 12); view.setUint32(16, 16385); view.setUint32(20, 1);
      file = new File([bytes], 'large-dimensions.png', { type: 'image/png' });
    } else if (kind === 'truncated') {
      const bytes = new Uint8Array(33), view = new DataView(bytes.buffer);
      bytes.set([137, 80, 78, 71, 13, 10, 26, 10]); view.setUint32(8, 13); bytes.set([73, 72, 68, 82], 12); view.setUint32(16, 20); view.setUint32(20, 10); bytes[24] = 8; bytes[25] = 6;
      file = new File([bytes], 'truncated-image.png', { type: 'image/png' });
    } else file = new File(['this is not an image'], '<img onerror=alert(1)>.png', { type: 'image/png' });
    const transfer = new DataTransfer(); transfer.items.add(file); const input = document.querySelector('#image-file');
    input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  }, kind);
  const proof = async () => page.evaluate(async () => {
    const state = window.__pixelpressBrowser;
    const url = document.querySelector('#image-preview').src;
    const blob = state.blobs.get(url);
    if (!blob) return null;
    const bitmap = await state.bitmap(blob), canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0);
    const corner = Array.from(context.getImageData(bitmap.width - 1, bitmap.height - 1, 1, 1).data);
    const result = { width: bitmap.width, height: bitmap.height, mime: blob.type, bytes: blob.size, corner, sizeLabel: document.querySelector('#output-size').textContent };
    bitmap.close(); return result;
  });
  const prepare = async () => { await wait(page, () => !document.querySelector('#prepare-image').disabled); await page.click('#prepare-image'); await state('prepared'); };
  try {
    await page.evaluate(() => {
      const state = { create: URL.createObjectURL, revoke: URL.revokeObjectURL, bitmap: window.createImageBitmap.bind(window), toBlob: HTMLCanvasElement.prototype.toBlob, click: HTMLAnchorElement.prototype.click, blobs: new Map(), revoked: new Set(), downloads: [], closeCount: 0 };
      URL.createObjectURL = (blob) => { const url = state.create.call(URL, blob); state.blobs.set(url, blob); return url; };
      URL.revokeObjectURL = (url) => { state.revoked.add(url); state.blobs.delete(url); state.revoke.call(URL, url); };
      HTMLAnchorElement.prototype.click = function () { state.downloads.push({ href: this.href, name: this.download }); };
      window.__pixelpressBrowser = state;
    });
    check(await page.$eval('#download-image', (node) => node.disabled), 'pixelpress-no-initial-download');
    await page.focus('#image-file'); check(await page.$eval('#image-file', (node) => document.activeElement === node && node.labels.length > 0), 'pixelpress-keyboard-file-picker');
    await selectImage(); await state('ready');
    check(await page.$eval('#source-dimensions', (node) => node.textContent === '320 × 180 px'), 'pixelpress-real-png-decode');
    check(await page.$eval('#download-image', (node) => node.disabled), 'pixelpress-requires-explicit-prepare');
    await prepare();
    let result = await proof();
    check(result.width === 320 && result.height === 180 && result.mime === 'image/png' && result.bytes > 0, 'pixelpress-png-encode-no-default-upscale');
    check(result.corner[3] === 0, 'pixelpress-png-keeps-transparency');
    check(result.sizeLabel === await page.evaluate((bytes) => window.Pixelpress.formatBytes(bytes), result.bytes), 'pixelpress-actual-encoded-byte-size');
    await page.focus('#download-image'); await page.keyboard.press('Enter');
    check(await page.evaluate(() => { const state = window.__pixelpressBrowser, last = state.downloads.at(-1); return last && last.name === 'synthetic-image-pixelpress.png' && state.blobs.get(last.href)?.type === 'image/png' && !state.revoked.has(last.href); }), 'pixelpress-explicit-download-correct-name-delayed-revoke');
    await page.focus('#max-width'); await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control'); await page.keyboard.type('160');
    check(await page.evaluate(() => document.querySelector('#download-image').disabled && document.querySelector('#output-size').textContent === '—'), 'pixelpress-keyboard-edit-invalidates-output');
    await prepare(); result = await proof(); check(result.width === 160 && result.height === 90, 'pixelpress-real-proportional-resize');
    await set('#output-type', 'image/jpeg');
    check(await page.evaluate(() => document.querySelector('#download-image').disabled && !document.querySelector('#quality-control').hidden && !document.querySelector('#jpeg-help').hidden), 'pixelpress-format-invalidates-and-explains-jpeg');
    await prepare(); result = await proof();
    check(result.mime === 'image/jpeg' && result.width === 160 && result.height === 90 && result.corner[0] >= 250 && result.corner[1] >= 250 && result.corner[2] >= 250 && result.corner[3] === 255, 'pixelpress-jpeg-real-encoding-white-transparency');
    await page.focus('#quality'); await page.keyboard.press('ArrowLeft');
    check(await page.$eval('#download-image', (node) => node.disabled), 'pixelpress-quality-keyboard-invalidates');
    await set('#output-type', 'image/webp'); await prepare(); result = await proof();
    check(result.mime === 'image/webp' && result.width === 160 && result.height === 90, 'pixelpress-webp-real-encoding');
    await page.click('#view-original'); check(await page.$eval('#view-original', (node) => node.getAttribute('aria-pressed') === 'true'), 'pixelpress-original-preview-toggle');
    await page.focus('#view-prepared'); await page.keyboard.press('Space'); check(await page.$eval('#view-prepared', (node) => node.getAttribute('aria-pressed') === 'true'), 'pixelpress-prepared-preview-keyboard');
    await set('#max-width', '640'); await set('#max-height', '640'); await page.click('#allow-upscale'); await prepare(); result = await proof();
    check(result.width === 640 && result.height === 360, 'pixelpress-explicit-upscale');
    await set('#max-width', '');
    check(await page.evaluate(() => document.querySelector('#prepare-image').disabled && document.querySelector('#download-image').disabled && document.querySelector('#max-width').getAttribute('aria-invalid') === 'true'), 'pixelpress-invalid-dimensions-block-export');
    await set('#max-width', '1200'); await set('#max-height', '1200'); await page.click('#allow-upscale');
    await selectImage(80, 40, 'image/jpeg', 6); await state('ready');
    check(await page.$eval('#source-dimensions', (node) => node.textContent === '40 × 80 px'), 'pixelpress-exif-oriented-source');
    await prepare(); result = await proof(); check(result.width === 40 && result.height === 80, 'pixelpress-exif-oriented-export');
    for (const kind of ['svg', 'invalid', 'oversize', 'header', 'truncated']) {
      await selectBad(kind); await state('error');
      check(await page.evaluate(() => document.querySelector('#download-image').disabled && document.querySelector('#prepare-image').disabled && document.querySelector('#image-preview').hidden), `pixelpress-${kind}-rejected-no-stale-output`);
    }
    await selectImage(); await state('ready'); await set('#output-type', 'image/webp');
    await page.evaluate(() => {
      const state = window.__pixelpressBrowser;
      HTMLCanvasElement.prototype.toBlob = function (callback) { return state.toBlob.call(this, callback, 'image/png'); };
    });
    await page.click('#prepare-image'); await state('error');
    check(await page.evaluate(() => document.querySelector('#download-image').disabled && document.querySelector('#pixelpress-status').textContent.includes('cannot export WebP')), 'pixelpress-unsupported-encoder-mime-not-mislabeled');
    await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = (callback) => callback(null); });
    await page.click('#prepare-image'); await state('error');
    check(await page.$eval('#download-image', (node) => node.disabled), 'pixelpress-null-encode-no-download');
    await page.evaluate(() => {
      const state = window.__pixelpressBrowser;
      HTMLCanvasElement.prototype.toBlob = function (callback, ...args) { return state.toBlob.call(this, (blob) => { state.releaseEncode = () => callback(blob); }, ...args); };
    });
    await page.click('#prepare-image'); await wait(page, () => typeof window.__pixelpressBrowser.releaseEncode === 'function');
    await set('#max-width', '100'); await page.evaluate(() => { window.__pixelpressBrowser.releaseEncode(); delete window.__pixelpressBrowser.releaseEncode; });
    await wait(page, () => !document.querySelector('#prepare-image').disabled);
    check(await page.$eval('#download-image', (node) => node.disabled), 'pixelpress-edit-during-encode-discards-stale-result');
    await page.click('#prepare-image'); await wait(page, () => typeof window.__pixelpressBrowser.releaseEncode === 'function');
    await page.click('#clear-image'); await page.evaluate(() => { window.__pixelpressBrowser.releaseEncode(); delete window.__pixelpressBrowser.releaseEncode; });
    await state('empty');
    check(await page.evaluate(() => document.querySelector('#download-image').disabled && document.querySelector('#image-preview').hidden && document.activeElement.id === 'image-file'), 'pixelpress-clear-pending-encode-keeps-empty-and-focuses-picker');
    await page.evaluate(() => {
      const state = window.__pixelpressBrowser;
      HTMLCanvasElement.prototype.toBlob = state.toBlob;
      window.createImageBitmap = async (...args) => {
        const bitmap = await state.bitmap(...args), close = bitmap.close.bind(bitmap);
        bitmap.close = () => { state.closeCount++; close(); };
        return new Promise((resolve) => { state.releaseDecode = () => resolve(bitmap); });
      };
    });
    await selectImage(111, 55); await wait(page, () => typeof window.__pixelpressBrowser.releaseDecode === 'function');
    await page.click('#clear-image'); await selectImage(72, 36);
    await page.evaluate(() => { const state = window.__pixelpressBrowser; window.createImageBitmap = state.bitmap; state.releaseDecode(); delete state.releaseDecode; });
    await state('ready');
    check(await page.$eval('#source-dimensions', (node) => node.textContent === '72 × 36 px'), 'pixelpress-latest-decode-wins-after-clear-and-replace');
    check(await page.evaluate(() => window.__pixelpressBrowser.closeCount >= 1), 'pixelpress-stale-imagebitmap-closed');
    await set('#output-type', 'image/png'); await prepare();
    await page.click('#clear-image');
    check(await page.evaluate(() => { const state = window.__pixelpressBrowser; return [...state.blobs.keys()].every((url) => state.downloads.some((download) => download.href === url)); }), 'pixelpress-replaced-source-and-preview-urls-revoked');
    for (const width of [375, 320]) {
      await page.setViewport({ ...(originalViewport || {}), width, height: 812 });
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), `pixelpress-mobile-${width}-no-overflow`);
      check(await page.$eval('#max-width', (node) => Number.parseFloat(getComputedStyle(node).fontSize) >= 16), `pixelpress-mobile-${width}-readable-input`);
    }
  } finally {
    await page.evaluate(() => {
      const state = window.__pixelpressBrowser;
      if (state) {
        HTMLCanvasElement.prototype.toBlob = state.toBlob; window.createImageBitmap = state.bitmap;
        state.releaseEncode?.(); state.releaseDecode?.();
        document.querySelector('#clear-image')?.click();
        URL.createObjectURL = state.create; URL.revokeObjectURL = state.revoke; HTMLAnchorElement.prototype.click = state.click;
        for (const url of state.blobs.keys()) state.revoke.call(URL, url);
        delete window.__pixelpressBrowser;
      }
      document.querySelector('#pixelpress-form').reset();
      document.querySelector('#output-type').dispatchEvent(new Event('input', { bubbles: true }));
      document.activeElement?.blur(); window.scrollTo(0, 0);
    });
    await page.setViewport(originalViewport);
  }
}
