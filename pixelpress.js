(function attachPixelpress(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.Pixelpress = api;
    if (root.document) {
      const start = () => api.initialize(root.document);
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start, { once: true });
      else start();
    }
  }
})(typeof globalThis === 'object' ? globalThis : this, function createPixelpress() {
  'use strict';

  const LIMITS = Object.freeze({ maxInputBytes: 20 * 1024 * 1024, maxInputDimension: 16384, maxInputPixels: 32_000_000, maxOutputDimension: 8192, maxOutputPixels: 16_000_000 });
  const TYPES = Object.freeze({ 'image/png': Object.freeze({ label: 'PNG', extension: 'png' }), 'image/jpeg': Object.freeze({ label: 'JPEG', extension: 'jpg' }), 'image/webp': Object.freeze({ label: 'WebP', extension: 'webp' }) });
  const ownType = (type) => Object.prototype.hasOwnProperty.call(TYPES, type);
  const mimeError = () => new RangeError('Choose a PNG, JPEG or WebP image. Other formats are not supported.');

  function parseDimension(value, maximum = LIMITS.maxOutputDimension) {
    if (typeof value === 'string') {
      if (!/^\d+$/.test(value.trim())) throw new RangeError('Enter a positive whole number of pixels.');
      value = Number(value.trim());
    }
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > maximum) throw new RangeError(`Enter a whole number from 1 to ${maximum.toLocaleString('en-US')}.`);
    return value;
  }

  function validateInputDimensions(width, height) {
    width = parseDimension(width, LIMITS.maxInputDimension);
    height = parseDimension(height, LIMITS.maxInputDimension);
    if (width * height > LIMITS.maxInputPixels) throw new RangeError('The original exceeds 32 million pixels. Choose a smaller image.');
    return { width, height };
  }

  function planResize({ width, height, maxWidth, maxHeight, allowUpscale = false } = {}) {
    ({ width, height } = validateInputDimensions(width, height));
    maxWidth = parseDimension(maxWidth);
    maxHeight = parseDimension(maxHeight);
    if (typeof allowUpscale !== 'boolean') throw new RangeError('Allow enlarging must be true or false.');
    const scale = Math.min(maxWidth / width, maxHeight / height, allowUpscale ? Infinity : 1);
    const outputWidth = Math.max(1, Math.min(maxWidth, Math.round(width * scale)));
    const outputHeight = Math.max(1, Math.min(maxHeight, Math.round(height * scale)));
    if (outputWidth * outputHeight > LIMITS.maxOutputPixels) throw new RangeError('The fitted image exceeds 16 million pixels. Lower a maximum dimension.');
    return { width: outputWidth, height: outputHeight, scale, upscaled: outputWidth > width || outputHeight > height };
  }

  function validateFile(file) {
    if (!file || !Number.isSafeInteger(file.size) || file.size < 1) throw new RangeError('The file is empty or unreadable. Choose an image.');
    if (file.size > LIMITS.maxInputBytes) throw new RangeError('The file exceeds 20 MiB. Choose a smaller image.');
    const type = typeof file.type === 'string' ? file.type.toLowerCase() : '';
    if (type && !ownType(type)) throw mimeError();
    return type;
  }

  function detectMime(input) {
    const b = input instanceof Uint8Array ? input : input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array();
    if (b.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => b[i] === n)) return 'image/png';
    if (b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255) return 'image/jpeg';
    if (b.length >= 12 && [82, 73, 70, 70].every((n, i) => b[i] === n) && [87, 69, 66, 80].every((n, i) => b[i + 8] === n)) return 'image/webp';
    return null;
  }

  function inspectImage(input, declaredType = '') {
    const b = input instanceof Uint8Array ? input : input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array();
    validateFile({ size: b.byteLength, type: declaredType });
    const mime = detectMime(b);
    if (!mime) throw mimeError();
    if (declaredType && mime !== declaredType.toLowerCase()) throw new RangeError('The file contents do not match its image type. Choose a valid PNG, JPEG or WebP.');
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const invalid = () => { throw new RangeError('The image header is incomplete or invalid. Choose another image.'); };
    const text = (offset, count) => String.fromCharCode(...b.subarray(offset, offset + count));
    let width = 0, height = 0, orientation = 1;
    const exif = (start, end) => {
      if (text(start, 6) === 'Exif\0\0') start += 6;
      if (start + 8 > end) return;
      const order = text(start, 2);
      if (order !== 'II' && order !== 'MM') return;
      const little = order === 'II';
      if (view.getUint16(start + 2, little) !== 42) return;
      const ifd = start + view.getUint32(start + 4, little);
      if (ifd < start + 8 || ifd + 2 > end) return;
      const count = view.getUint16(ifd, little);
      if (ifd + 2 + count * 12 > end) return;
      for (let i = 0; i < count; i++) {
        const entry = ifd + 2 + i * 12;
        if (view.getUint16(entry, little) === 274 && view.getUint16(entry + 2, little) === 3 && view.getUint32(entry + 4, little) === 1) {
          const value = view.getUint16(entry + 8, little);
          if (value >= 1 && value <= 8) orientation = value;
        }
      }
    };
    if (mime === 'image/png') {
      if (b.length < 33 || view.getUint32(8) !== 13 || text(12, 4) !== 'IHDR') invalid();
      width = view.getUint32(16); height = view.getUint32(20);
      validateInputDimensions(width, height);
      for (let offset = 8; offset + 12 <= b.length;) {
        const size = view.getUint32(offset), end = offset + 12 + size;
        if (end > b.length) invalid();
        const tag = text(offset + 4, 4);
        if (tag === 'eXIf') exif(offset + 8, end - 4);
        if (tag === 'IEND') break;
        offset = end;
      }
    } else if (mime === 'image/jpeg') {
      for (let offset = 2; offset < b.length;) {
        if (b[offset++] !== 255) invalid();
        while (b[offset] === 255) offset++;
        const marker = b[offset++];
        if (marker === 218 || marker === 217) break;
        if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
        if (offset + 2 > b.length) invalid();
        const size = view.getUint16(offset), end = offset + size;
        if (size < 2 || end > b.length) invalid();
        const start = offset + 2;
        if (marker === 225) exif(start, end);
        if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker)) {
          if (size < 8) invalid();
          height = view.getUint16(start + 1); width = view.getUint16(start + 3);
          validateInputDimensions(width, height);
        }
        offset = end;
      }
    } else {
      const end = view.getUint32(4, true) + 8;
      if (end > b.length || end < 20) invalid();
      for (let offset = 12; offset + 8 <= end;) {
        const tag = text(offset, 4), size = view.getUint32(offset + 4, true), start = offset + 8, next = start + size + (size % 2);
        if (next > end) invalid();
        if (tag === 'VP8X') {
          if (size < 10) invalid();
          width = 1 + b[start + 4] + b[start + 5] * 256 + b[start + 6] * 65536;
          height = 1 + b[start + 7] + b[start + 8] * 256 + b[start + 9] * 65536;
        } else if (!width && tag === 'VP8L') {
          if (size < 5 || b[start] !== 47) invalid();
          const bits = view.getUint32(start + 1, true);
          width = (bits & 16383) + 1; height = ((bits >>> 14) & 16383) + 1;
        } else if (!width && tag === 'VP8 ') {
          if (size < 10 || (b[start] & 1) || text(start + 3, 3) !== '\x9d\x01\x2a') invalid();
          width = view.getUint16(start + 6, true) & 16383; height = view.getUint16(start + 8, true) & 16383;
        }
        if (width) validateInputDimensions(width, height);
        if (tag === 'EXIF') exif(start, start + size);
        offset = next;
      }
    }
    validateInputDimensions(width, height);
    return { mime, width: orientation >= 5 ? height : width, height: orientation >= 5 ? width : height, encodedWidth: width, encodedHeight: height, orientation };
  }

  function outputFilename(name, mime) {
    if (!ownType(mime)) throw mimeError();
    const leaf = typeof name === 'string' ? name.split(/[\\/]/).pop() : '';
    const stem = leaf.replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'image';
    return `${stem}-pixelpress.${TYPES[mime].extension}`;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
  }

  function initialize(doc) {
    const form = doc.querySelector('#pixelpress-form');
    if (!form || form.dataset.initialized) return;
    form.dataset.initialized = 'true';
    const win = doc.defaultView;
    const get = (id) => doc.getElementById(id);
    const fileInput = get('image-file'), prepare = get('prepare-image'), download = get('download-image'), clear = get('clear-image');
    const widthInput = get('max-width'), heightInput = get('max-height'), upscale = get('allow-upscale'), typeInput = get('output-type'), quality = get('quality');
    const preview = get('image-preview'), empty = get('empty-preview'), originalView = get('view-original'), preparedView = get('view-prepared');
    const status = get('pixelpress-status');
    let selection = 0, revision = 0, source = null, prepared = null, pendingFile = null, decoding = false, loading = false, encoding = false, showingPrepared = false;
    const downloadURLs = new Map();
    const setText = (id, text) => { get(id).textContent = text; };
    const say = (text, state) => { status.textContent = text; status.dataset.state = state; };
    const dispose = (item) => {
      if (!item) return;
      if (item.url) win.URL.revokeObjectURL(item.url);
      if (item.close) item.close();
    };
    const show = (output) => {
      showingPrepared = Boolean(output && prepared);
      const item = showingPrepared ? prepared : source;
      if (item) { preview.src = item.url; preview.alt = showingPrepared ? 'Prepared image preview' : 'Selected image preview'; }
      else preview.removeAttribute('src');
      preview.hidden = !item; empty.hidden = Boolean(item);
      originalView.setAttribute('aria-pressed', String(!showingPrepared));
      preparedView.setAttribute('aria-pressed', String(showingPrepared));
    };
    const invalidate = () => {
      revision++;
      dispose(prepared); prepared = null;
      download.disabled = true; preparedView.disabled = true;
      setText('output-name', 'Prepare an image first');
      for (const id of ['output-dimensions', 'output-size', 'output-format']) setText(id, '—');
      show(false);
    };
    const readPlan = () => planResize({ width: source.width, height: source.height, maxWidth: widthInput.value, maxHeight: heightInput.value, allowUpscale: upscale.checked });
    const update = () => {
      const lossy = typeInput.value !== 'image/png';
      get('quality-control').hidden = !lossy; quality.disabled = !lossy;
      get('jpeg-help').hidden = typeInput.value !== 'image/jpeg';
      setText('quality-value', `${quality.value}%`);
      let error = '', plan = null;
      for (const input of [widthInput, heightInput]) {
        try { parseDimension(input.value); input.removeAttribute('aria-invalid'); }
        catch (e) { input.setAttribute('aria-invalid', 'true'); error = e.message; }
      }
      if (source && !error) {
        try { plan = readPlan(); }
        catch (e) { error = e.message; widthInput.setAttribute('aria-invalid', 'true'); heightInput.setAttribute('aria-invalid', 'true'); }
      }
      get('dimension-error').hidden = !error; setText('dimension-error', error);
      setText('resize-plan', error ? 'Adjust the maximum dimensions to continue.' : plan ? `${plan.width.toLocaleString('en-US')} × ${plan.height.toLocaleString('en-US')} px${plan.upscaled ? ' · enlarged' : ' · aspect ratio kept'}` : 'Choose an image to see its fitted size.');
      prepare.disabled = !source || loading || encoding || Boolean(error);
      clear.disabled = !source && !loading;
      originalView.disabled = !source;
      preparedView.disabled = !prepared;
      get('pixelpress-workspace').setAttribute('aria-busy', String(loading || encoding));
      return error;
    };
    const resetSource = () => {
      invalidate(); dispose(source); source = null;
      setText('source-name', 'No image selected');
      for (const id of ['source-dimensions', 'source-size', 'source-type']) setText(id, '—');
      show(false);
    };
    const clearImage = (focus = true) => {
      selection++; pendingFile = null; loading = false;
      resetSource(); fileInput.value = '';
      say('Choose a local image to start.', 'empty'); update();
      if (focus) fileInput.focus();
    };

    async function decode(file) {
      if (typeof win.createImageBitmap === 'function') {
        try {
          const bitmap = await win.createImageBitmap(file, { imageOrientation: 'from-image' });
          return { drawable: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
        } catch (_) { /* The image element also supports browsers without this bitmap decoder. */ }
      }
      const url = win.URL.createObjectURL(file), image = new win.Image();
      try {
        await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('This image could not be decoded. Try another PNG, JPEG or WebP.')); image.src = url; });
        return { drawable: image, width: image.naturalWidth, height: image.naturalHeight, close: () => { image.src = ''; } };
      } finally { win.URL.revokeObjectURL(url); }
    }

    async function pumpDecode() {
      if (decoding || !pendingFile) return;
      const request = pendingFile; pendingFile = null; decoding = true;
      let decoded = null;
      try {
        const declared = validateFile(request.file);
        const bytes = await request.file.arrayBuffer();
        if (request.requestRevision !== selection) return;
        const header = inspectImage(bytes, declared);
        decoded = await decode(request.file);
        if (request.requestRevision !== selection) return;
        validateInputDimensions(decoded.width, decoded.height);
        if (decoded.width !== header.width || decoded.height !== header.height) throw new Error('This browser could not read the image dimensions or orientation reliably. Choose another image.');
        source = { ...decoded, file: request.file, mime: header.mime, url: win.URL.createObjectURL(request.file) }; decoded = null;
        setText('source-name', request.file.name || 'Local image');
        setText('source-dimensions', `${source.width.toLocaleString('en-US')} × ${source.height.toLocaleString('en-US')} px`);
        setText('source-size', formatBytes(request.file.size)); setText('source-type', TYPES[source.mime].label);
        show(false);
        const error = update();
        say(error || 'Image ready. Choose settings, then Prepare image.', error ? 'error' : 'ready');
      } catch (e) {
        if (request.requestRevision === selection) say(e instanceof RangeError ? e.message : (e.message || 'This image could not be read. Choose another image.'), 'error');
      } finally {
        dispose(decoded); decoding = false;
        if (request.requestRevision === selection) loading = false;
        update();
        if (pendingFile) void pumpDecode();
      }
    }

    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      fileInput.value = '';
      selection++; resetSource(); pendingFile = null; loading = false;
      try { validateFile(file); }
      catch (e) { say(e.message, 'error'); update(); return; }
      loading = true; pendingFile = { file, requestRevision: selection };
      say('Reading image…', 'loading'); update(); void pumpDecode();
    });
    for (const input of [widthInput, heightInput, upscale, typeInput, quality]) {
      const edited = () => {
        invalidate(); const error = update();
        if (loading) say('Reading image…', 'loading');
        else if (source) say(error || 'Settings changed. Prepare image to apply them.', error ? 'error' : 'ready');
        else say(error || 'Choose a local image to start.', error ? 'error' : 'empty');
      };
      input.addEventListener('input', edited);
      input.addEventListener('change', edited);
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (prepare.disabled || !source) return;
      invalidate();
      const requestRevision = revision, original = source;
      let canvas;
      encoding = true; update(); say('Preparing image…', 'preparing');
      try {
        const plan = readPlan(), mime = typeInput.value, qualityValue = Number(quality.value) / 100;
        if (!ownType(mime)) throw mimeError();
        if (mime !== 'image/png' && (!Number.isFinite(qualityValue) || qualityValue < .1 || qualityValue > 1)) throw new RangeError('Choose a quality from 10% to 100%.');
        canvas = doc.createElement('canvas'); canvas.width = plan.width; canvas.height = plan.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('This browser could not create an image canvas. Try a smaller size or another browser.');
        if (mime === 'image/jpeg') { context.fillStyle = '#fff'; context.fillRect(0, 0, plan.width, plan.height); }
        context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high';
        context.drawImage(original.drawable, 0, 0, plan.width, plan.height);
        const blob = await new Promise((resolve, reject) => {
          canvas.toBlob((result) => result && result.size ? resolve(result) : reject(new Error('The image could not be encoded. Try a smaller size or PNG.')), mime, qualityValue);
        });
        if (requestRevision !== revision || original !== source) return;
        if (blob.type.toLowerCase() !== mime) throw new Error(`This browser cannot export ${TYPES[mime].label}. Choose a different format; no download was prepared.`);
        const name = outputFilename(original.file.name, mime);
        prepared = { blob, url: win.URL.createObjectURL(blob), width: plan.width, height: plan.height, mime, name };
        setText('output-name', name); setText('output-dimensions', `${plan.width.toLocaleString('en-US')} × ${plan.height.toLocaleString('en-US')} px`);
        setText('output-size', formatBytes(blob.size)); setText('output-format', TYPES[mime].label);
        download.disabled = false; show(true);
        say(`${TYPES[mime].label} prepared. Download image to save your copy.`, 'prepared');
      } catch (e) {
        if (requestRevision === revision && original === source) { invalidate(); say(e.message || 'The image could not be prepared. Try a smaller size or a different format.', 'error'); }
      } finally {
        if (canvas) { canvas.width = 1; canvas.height = 1; }
        encoding = false; update();
      }
    });
    download.addEventListener('click', () => {
      if (!prepared || download.disabled) return;
      const url = win.URL.createObjectURL(prepared.blob), anchor = doc.createElement('a');
      try {
        anchor.href = url; anchor.download = prepared.name; doc.body.append(anchor); anchor.click();
        say('Download started. Your prepared copy is still available.', 'prepared');
      } catch (_) { say('The download could not start. Try Download image again.', 'error'); }
      finally {
        anchor.remove();
        downloadURLs.set(url, win.setTimeout(() => { win.URL.revokeObjectURL(url); downloadURLs.delete(url); }, 30_000));
      }
    });
    originalView.addEventListener('click', () => show(false));
    preparedView.addEventListener('click', () => show(true));
    clear.addEventListener('click', () => clearImage());
    win.addEventListener('pagehide', () => {
      clearImage(false);
      for (const [url, timer] of downloadURLs) { win.clearTimeout(timer); win.URL.revokeObjectURL(url); }
      downloadURLs.clear();
    });
    update();
  }

  return Object.freeze({ LIMITS, TYPES, parseDimension, validateInputDimensions, planResize, validateFile, detectMime, inspectImage, outputFilename, formatBytes, initialize });
});
