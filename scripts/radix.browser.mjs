async function replaceField(page, selector, text) {
  await page.focus(selector);
  await page.$eval(selector, (node) => {
    node.select();
  });
  if (text) await page.keyboard.sendCharacter(text);
  else await page.keyboard.press('Backspace');
}

async function setField(page, selector, value) {
  await page.$eval(selector, (node, next) => {
    node.value = next;
    node.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

function groupFromLeft(text, size) {
  const groups = [];
  for (let end = text.length; end > 0; end -= size) groups.unshift(text.slice(Math.max(0, end - size), end));
  return groups.join(' ');
}

export default async function radix(page, { check, wait }) {
  const INITIAL_STATUS = 'Enter an integer and choose Convert. Everything stays in this browser tab.';
  const INITIAL_EMPTY = 'No number converted yet. Pick an input base, enter an integer and choose Convert.';
  const STALE_INPUT_STATUS = 'Input changed. Convert to refresh.';
  const STALE_INPUT_EMPTY = 'Results cleared because the input changed. Choose Convert to refresh.';
  const STALE_SETTINGS_STATUS = 'Base selection changed. Convert to refresh.';
  const STALE_SETTINGS_EMPTY = 'Results cleared because a base changed. Choose Convert to refresh.';
  const INVALID_EMPTY = 'Nothing converted. Fix the highlighted field and choose Convert again.';
  const CLEARED_STATUS = 'Cleared. Enter an integer and choose Convert.';
  const TOO_MANY = 'Too many digits: the limit is 1,024 digits after the sign and separators are removed.';
  const NORMAL_DESCRIBEDBY = {
    value: 'rx-value-help rx-limits',
    base: 'rx-base-help',
    custom: 'rx-custom-help',
  };
  const ERROR_DESCRIBEDBY = 'rx-value-error rx-value-help rx-limits';

  const statusIs = async (expected, label) => {
    await wait(page, (value) => document.querySelector('#rx-status').textContent === value, expected);
    check(await page.$eval('#rx-status', (node, value) => node.textContent === value, expected), label);
  };

  // 1. Initial state, labels, ARIA wiring and empty state.
  check(await page.evaluate(() => {
    const status = document.querySelector('#rx-status');
    const exportBox = document.querySelector('#rx-export-text');
    const value = document.querySelector('#rx-value');
    const base = document.querySelector('#rx-base');
    const custom = document.querySelector('#rx-custom');
    const buttons = ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'];
    const cells = ['#rx-out-bin', '#rx-out-oct', '#rx-out-dec', '#rx-out-hex', '#rx-out-custom', '#rx-fact-sign', '#rx-fact-bits', '#rx-fact-digits', '#rx-fact-custom'];
    const expectedOptions = Array.from({ length: 35 }, (_, index) => String(index + 2)).join(',');
    return document.querySelector('#page-title').textContent === 'Radix' &&
      status.textContent === 'Enter an integer and choose Convert. Everything stays in this browser tab.' &&
      status.getAttribute('role') === 'status' && status.getAttribute('aria-live') === 'polite' && !status.hasAttribute('data-state') &&
      document.querySelector('#rx-outputs').hidden &&
      document.querySelector('#rx-empty').hidden === false &&
      document.querySelector('#rx-empty').textContent === 'No number converted yet. Pick an input base, enter an integer and choose Convert.' &&
      buttons.every((id) => document.querySelector(id).disabled) &&
      cells.every((id) => document.querySelector(id).textContent === '—') &&
      exportBox.readOnly && exportBox.value === '' &&
      exportBox.labels.length === 1 && exportBox.labels[0].textContent.trim() === 'Plain-text export' &&
      value.labels.length === 1 && value.labels[0].textContent.trim() === 'Integer to convert' &&
      base.labels.length === 1 && base.labels[0].textContent.trim() === 'Input base' &&
      custom.labels.length === 1 && custom.labels[0].textContent.trim() === 'Custom output base' &&
      base.value === '10' && custom.value === '36' &&
      document.querySelector('#rx-group').checked === false &&
      document.querySelector('#rx-index-custom').textContent === '36' &&
      document.querySelector('#rx-meta-custom').textContent === 'base 36 · groups of 6' &&
      document.querySelector('#rx-base-help').textContent === 'Digits allowed: 0–9.' &&
      value.getAttribute('aria-describedby') === 'rx-value-help rx-limits' &&
      base.getAttribute('aria-describedby') === 'rx-base-help' &&
      custom.getAttribute('aria-describedby') === 'rx-custom-help' &&
      [value, base, custom].every((node) => !node.hasAttribute('aria-invalid')) &&
      ['#rx-value-error', '#rx-base-error', '#rx-custom-error'].every((id) => { const node = document.querySelector(id); return node.hidden && node.textContent === ''; }) &&
      document.querySelector('#rx-convert').disabled === false && document.querySelector('#rx-convert').type === 'submit' &&
      base.options.length === 35 && custom.options.length === 35 &&
      [...base.options].map((option) => option.value).join(',') === expectedOptions &&
      [...custom.options].map((option) => option.value).join(',') === expectedOptions;
  }), 'radix-initial-state-labels-and-disabled-exports');

  // 2. Example: negative hexadecimal with separators into base 36.
  const ones63 = '1'.repeat(63);
  const examplePlain = [
    'radix',
    `base 2: -${ones63}`,
    'base 8: -777777777777777777777',
    'base 10: -9223372036854775807',
    'base 16: -7FFFFFFFFFFFFFFF',
    'base 36: -1Y2P0IJ32E8E7',
    '',
  ].join('\n');
  await page.click('#rx-example');
  await statusIs('Example loaded: Converted 16 digits from base 16. Bit length 63.', 'radix-example-status');
  check(await page.evaluate((binary, plain) => {
    const text = (id) => document.querySelector(id).textContent;
    return document.querySelector('#rx-base').value === '16' &&
      document.querySelector('#rx-custom').value === '36' &&
      document.querySelector('#rx-value').value === '-7FFF_FFFF_FFFF_FFFF' &&
      text('#rx-out-bin') === binary && text('#rx-out-oct') === '-777777777777777777777' &&
      text('#rx-out-dec') === '-9223372036854775807' && text('#rx-out-hex') === '-7FFFFFFFFFFFFFFF' &&
      text('#rx-out-custom') === '-1Y2P0IJ32E8E7' &&
      text('#rx-fact-sign') === 'Negative' && text('#rx-fact-bits') === '63' && text('#rx-fact-digits') === '16' && text('#rx-fact-custom') === '13' &&
      document.querySelector('#rx-outputs').hidden === false && document.querySelector('#rx-empty').hidden === true &&
      document.querySelector('#rx-export-text').value === plain &&
      ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled === false) &&
      document.querySelector('#rx-base-help').textContent === 'Digits allowed: 0–9, A–F. Letter case is ignored.' &&
      document.querySelector('#rx-index-custom').textContent === '36' &&
      document.querySelector('#rx-meta-custom').textContent === 'base 36 · groups of 6' &&
      document.querySelectorAll('#rx-outputs > .rx-row').length === 5 &&
      [...document.querySelectorAll('#rx-outputs > .rx-row')].every((row) => row.children.length === 2 && row.children[0].tagName === 'DT' && row.children[1].tagName === 'DD') &&
      [...document.querySelectorAll('.rx-facts > .rx-fact')].every((row) => row.children.length === 2 && row.children[0].tagName === 'DT' && row.children[1].tagName === 'DD') &&
      document.querySelectorAll('#rx-outputs > .rx-row > dd, .rx-facts > .rx-fact > dd').length === 9;
  }, `-${ones63}`, examplePlain), 'radix-example-outputs-facts-export-and-dl-structure');

  // 3. Optional grouping is display-only and never reaches the raw export.
  const groupedExample = {
    binary: `-${groupFromLeft(ones63, 4)}`,
    octal: `-${groupFromLeft('7'.repeat(21), 3)}`,
    decimal: `-${groupFromLeft('9223372036854775807', 3)}`,
    hex: `-${groupFromLeft('7FFFFFFFFFFFFFFF', 4)}`,
    custom: `-${groupFromLeft('1Y2P0IJ32E8E7', 6)}`,
  };
  await page.click('#rx-group');
  check(await page.evaluate((grouped, plain) => {
    const text = (id) => document.querySelector(id).textContent;
    return document.querySelector('#rx-group').checked === true &&
      text('#rx-out-bin') === grouped.binary && text('#rx-out-oct') === grouped.octal && text('#rx-out-dec') === grouped.decimal &&
      text('#rx-out-hex') === grouped.hex && text('#rx-out-custom') === grouped.custom &&
      document.querySelector('#rx-export-text').value === plain;
  }, groupedExample, examplePlain), 'radix-grouping-display-only');
  await page.click('#rx-group');
  check(await page.evaluate((binary, plain) => {
    const text = (id) => document.querySelector(id).textContent;
    return document.querySelector('#rx-group').checked === false &&
      text('#rx-out-bin') === binary && text('#rx-out-dec') === '-9223372036854775807' &&
      text('#rx-out-custom') === '-1Y2P0IJ32E8E7' && document.querySelector('#rx-export-text').value === plain;
  }, `-${ones63}`, examplePlain), 'radix-grouping-toggled-off-restores-raw');

  // 4. Editing clears the current result, so nothing stale can be exported.
  await replaceField(page, '#rx-value', 'FF');
  await statusIs(STALE_INPUT_STATUS, 'radix-edit-input-stale-status');
  check(await page.evaluate((emptyText, normal) => {
    const cells = ['#rx-out-bin', '#rx-out-oct', '#rx-out-dec', '#rx-out-hex', '#rx-out-custom', '#rx-fact-sign', '#rx-fact-bits', '#rx-fact-digits', '#rx-fact-custom'];
    const value = document.querySelector('#rx-value');
    return value.value === 'FF' && document.querySelector('#rx-base').value === '16' && document.querySelector('#rx-custom').value === '36' &&
      document.querySelector('#rx-outputs').hidden && document.querySelector('#rx-empty').hidden === false &&
      document.querySelector('#rx-empty').textContent === emptyText &&
      cells.every((id) => document.querySelector(id).textContent === '—') &&
      document.querySelector('#rx-export-text').value === '' &&
      ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled) &&
      !document.querySelector('#rx-status').hasAttribute('data-state') &&
      !value.hasAttribute('aria-invalid') && value.getAttribute('aria-describedby') === normal &&
      document.querySelector('#rx-index-custom').textContent === '36';
  }, STALE_INPUT_EMPTY, NORMAL_DESCRIBEDBY.value), 'radix-edit-clears-result-and-disables-exports');

  // 5. Changing either base while a result is shown also clears it.
  await page.select('#rx-base', '10');
  await statusIs(STALE_SETTINGS_STATUS, 'radix-base-change-stale-status');
  check(await page.evaluate((emptyText) => document.querySelector('#rx-base').value === '10' &&
    document.querySelector('#rx-base-help').textContent === 'Digits allowed: 0–9.' &&
    document.querySelector('#rx-value').value === 'FF' &&
    document.querySelector('#rx-outputs').hidden && document.querySelector('#rx-empty').textContent === emptyText &&
    document.querySelector('#rx-export-text').value === '' &&
    ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled), STALE_SETTINGS_EMPTY), 'radix-base-change-clears-result');
  await page.select('#rx-custom', '12');
  await statusIs(STALE_SETTINGS_STATUS, 'radix-custom-change-stale-status');
  check(await page.evaluate(() => document.querySelector('#rx-index-custom').textContent === '12' &&
    document.querySelector('#rx-meta-custom').textContent === 'base 12 · groups of 4' &&
    document.querySelector('#rx-outputs').hidden && document.querySelector('#rx-export-text').value === '' &&
    ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled)), 'radix-custom-change-clears-result');

  // 6. Invalid digit: only the offending field is marked invalid, error is announced and focus moves to it.
  await page.click('#rx-convert');
  await statusIs('Not converted. "F" is not a valid digit in base 10. Valid digits: 0–9.', 'radix-invalid-digit-status');
  check(await page.evaluate((describedBy, emptyText) => {
    const value = document.querySelector('#rx-value');
    const base = document.querySelector('#rx-base');
    const custom = document.querySelector('#rx-custom');
    const error = document.querySelector('#rx-value-error');
    return value.getAttribute('aria-invalid') === 'true' && value.getAttribute('aria-describedby') === describedBy &&
      error.hidden === false && error.textContent === '"F" is not a valid digit in base 10. Valid digits: 0–9.' &&
      base.getAttribute('aria-invalid') === null && base.getAttribute('aria-describedby') === 'rx-base-help' &&
      custom.getAttribute('aria-invalid') === null && custom.getAttribute('aria-describedby') === 'rx-custom-help' &&
      document.querySelector('#rx-base-error').hidden && document.querySelector('#rx-custom-error').hidden &&
      document.querySelector('#rx-status').dataset.state === 'error' &&
      document.activeElement === value &&
      document.querySelector('#rx-outputs').hidden && document.querySelector('#rx-empty').textContent === emptyText &&
      document.querySelector('#rx-export-text').value === '' &&
      ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled) &&
      document.querySelector('#rx-out-dec').textContent === '—';
  }, ERROR_DESCRIBEDBY, INVALID_EMPTY), 'radix-invalid-digit-field-error-and-focus');

  // 7. Editing after an error returns to the calm initial state and clears aria wiring.
  await replaceField(page, '#rx-value', '255');
  await statusIs(INITIAL_STATUS, 'radix-edit-after-error-resets-status');
  check(await page.evaluate((normal, emptyText) => {
    const value = document.querySelector('#rx-value');
    const error = document.querySelector('#rx-value-error');
    return value.value === '255' && value.getAttribute('aria-invalid') === null && value.getAttribute('aria-describedby') === normal &&
      error.hidden === true && error.textContent === '' &&
      !document.querySelector('#rx-status').hasAttribute('data-state') &&
      document.querySelector('#rx-outputs').hidden && document.querySelector('#rx-empty').textContent === emptyText &&
      document.querySelector('#rx-export-text').value === '' &&
      ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled);
  }, NORMAL_DESCRIBEDBY.value, INITIAL_EMPTY), 'radix-edit-after-error-clears-aria-and-empty-state');

  // 8. Custom base 2: duplicates the binary line and is not repeated in the plain-text export.
  const plain255Base2 = 'radix\nbase 2: 11111111\nbase 8: 377\nbase 10: 255\nbase 16: FF\n';
  await page.select('#rx-custom', '2');
  await statusIs(INITIAL_STATUS, 'radix-idle-custom-change-keeps-initial-status');
  await page.click('#rx-convert');
  await statusIs('Converted 3 digits from base 10. Bit length 8.', 'radix-255-base2-status');
  check(await page.evaluate((plain) => {
    const text = (id) => document.querySelector(id).textContent;
    return document.querySelector('#rx-index-custom').textContent === '02' &&
      document.querySelector('#rx-meta-custom').textContent === 'base 2 · groups of 4' &&
      text('#rx-out-bin') === '11111111' && text('#rx-out-oct') === '377' && text('#rx-out-dec') === '255' &&
      text('#rx-out-hex') === 'FF' && text('#rx-out-custom') === '11111111' &&
      text('#rx-fact-sign') === 'Positive' && text('#rx-fact-bits') === '8' && text('#rx-fact-digits') === '3' && text('#rx-fact-custom') === '8' &&
      document.querySelector('#rx-outputs').hidden === false && document.querySelector('#rx-empty').hidden === true &&
      document.querySelector('#rx-export-text').value === plain &&
      ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled === false);
  }, plain255Base2), 'radix-255-custom-base2-outputs-and-export');

  // 9. Custom base 3: appended last in exports and announced as a stale setting change.
  const plain255Base3 = 'radix\nbase 2: 11111111\nbase 8: 377\nbase 10: 255\nbase 16: FF\nbase 3: 100110\n';
  await page.select('#rx-custom', '3');
  await statusIs(STALE_SETTINGS_STATUS, 'radix-custom-3-stale-status');
  check(await page.evaluate((emptyText) => document.querySelector('#rx-index-custom').textContent === '03' &&
    document.querySelector('#rx-meta-custom').textContent === 'base 3 · groups of 3' &&
    document.querySelector('#rx-outputs').hidden && document.querySelector('#rx-empty').textContent === emptyText &&
    document.querySelector('#rx-export-text').value === '' &&
    ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled), STALE_SETTINGS_EMPTY), 'radix-custom-3-clears-stale-result');
  await page.click('#rx-convert');
  await statusIs('Converted 3 digits from base 10. Bit length 8.', 'radix-255-base3-status');
  check(await page.evaluate((plain) => document.querySelector('#rx-out-custom').textContent === '100110' &&
    document.querySelector('#rx-fact-custom').textContent === '6' &&
    document.querySelector('#rx-export-text').value === plain &&
    document.querySelector('#rx-index-custom').textContent === '03' &&
    document.querySelector('#rx-meta-custom').textContent === 'base 3 · groups of 3', plain255Base3), 'radix-255-custom-base3-outputs-and-export');

  // 10. Keyboard: Ctrl+Enter in the field converts without inserting a newline.
  await page.select('#rx-custom', '16');
  await statusIs(STALE_SETTINGS_STATUS, 'radix-custom-16-stale-status');
  await replaceField(page, '#rx-value', '42');
  await statusIs(STALE_INPUT_STATUS, 'radix-keyboard-edit-stale-status');
  await page.focus('#rx-value');
  await page.keyboard.down('Control');
  await page.keyboard.press('Enter');
  await page.keyboard.up('Control');
  await statusIs('Converted 2 digits from base 10. Bit length 6.', 'radix-ctrl-enter-status');
  const plain42Base16 = 'radix\nbase 2: 101010\nbase 8: 52\nbase 10: 42\nbase 16: 2A\n';
  check(await page.evaluate((plain, normal) => {
    const text = (id) => document.querySelector(id).textContent;
    const value = document.querySelector('#rx-value');
    return value.value === '42' && document.activeElement === value &&
      value.getAttribute('aria-invalid') === null && value.getAttribute('aria-describedby') === normal &&
      text('#rx-out-bin') === '101010' && text('#rx-out-oct') === '52' && text('#rx-out-dec') === '42' &&
      text('#rx-out-hex') === '2A' && text('#rx-out-custom') === '2A' &&
      text('#rx-fact-bits') === '6' && text('#rx-fact-digits') === '2' && text('#rx-fact-custom') === '2' &&
      document.querySelector('#rx-export-text').value === plain &&
      document.querySelector('#rx-copy-text').disabled === false && document.querySelector('#rx-download-json').disabled === false;
  }, plain42Base16, NORMAL_DESCRIBEDBY.value), 'radix-ctrl-enter-outputs-and-export');

  // 11. Keyboard activation of the Convert button with Enter.
  await replaceField(page, '#rx-value', '7');
  await statusIs(STALE_INPUT_STATUS, 'radix-button-enter-edit-stale');
  await page.focus('#rx-convert');
  await page.keyboard.press('Enter');
  await statusIs('Converted 1 digit from base 10. Bit length 3.', 'radix-button-enter-status');
  check(await page.evaluate(() => {
    const text = (id) => document.querySelector(id).textContent;
    return document.querySelector('#rx-value').value === '7' &&
      document.activeElement === document.querySelector('#rx-convert') &&
      text('#rx-out-bin') === '111' && text('#rx-out-oct') === '7' && text('#rx-out-dec') === '7' &&
      text('#rx-out-hex') === '7' && text('#rx-out-custom') === '7' &&
      document.querySelector('#rx-export-text').value === 'radix\nbase 2: 111\nbase 8: 7\nbase 10: 7\nbase 16: 7\n';
  }), 'radix-button-enter-converts');

  // 12. Signed base-16 input, base 36 custom output, then exact copy and download checks.
  const smallPlain = 'radix\nbase 2: -101010\nbase 8: -52\nbase 10: -42\nbase 16: -2A\nbase 36: -16\n';
  const smallJson = [
    '{',
    '  "input": "-2A",',
    '  "inputBase": 16,',
    '  "customBase": 36,',
    '  "sign": "negative",',
    '  "negative": true,',
    '  "bitLength": 6,',
    '  "digits": 2,',
    '  "value": "-42",',
    '  "outputs": {',
    '    "binary": "-101010",',
    '    "octal": "-52",',
    '    "decimal": "-42",',
    '    "hex": "-2A",',
    '    "custom": {',
    '      "base": 36,',
    '      "value": "-16"',
    '    }',
    '  }',
    '}',
    '',
  ].join('\n');
  await page.select('#rx-base', '16');
  await statusIs(STALE_SETTINGS_STATUS, 'radix-base-16-stale-status');
  await page.select('#rx-custom', '36');
  await statusIs(STALE_SETTINGS_STATUS, 'radix-custom-36-stale-status');
  await replaceField(page, '#rx-value', '-2A');
  await statusIs(STALE_INPUT_STATUS, 'radix-signed-edit-stale');
  await page.click('#rx-convert');
  await statusIs('Converted 2 digits from base 16. Bit length 6.', 'radix-signed-status');
  check(await page.evaluate((plain) => {
    const text = (id) => document.querySelector(id).textContent;
    return document.querySelector('#rx-base-help').textContent === 'Digits allowed: 0–9, A–F. Letter case is ignored.' &&
      document.querySelector('#rx-index-custom').textContent === '36' &&
      document.querySelector('#rx-meta-custom').textContent === 'base 36 · groups of 6' &&
      text('#rx-out-bin') === '-101010' && text('#rx-out-oct') === '-52' && text('#rx-out-dec') === '-42' &&
      text('#rx-out-hex') === '-2A' && text('#rx-out-custom') === '-16' &&
      text('#rx-fact-sign') === 'Negative' && text('#rx-fact-bits') === '6' && text('#rx-fact-digits') === '2' && text('#rx-fact-custom') === '2' &&
      document.querySelector('#rx-export-text').value === plain &&
      ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled === false);
  }, smallPlain), 'radix-signed-outputs-facts-and-preview');

  await page.evaluate(() => {
    window.__radixCopied = null;
    window.__radixCopyMode = 'ok';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value) => {
        if (window.__radixCopyMode === 'fail') throw new Error('denied');
        window.__radixCopied = value;
      } },
    });
    window.__radixDownloads = [];
    window.__radixDownloadNames = [];
    window.__radixUrls = [];
    window.__radixRevoked = [];
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      window.__radixDownloads.push(blob);
      const url = create(blob);
      window.__radixUrls.push(url);
      return url;
    };
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url) => {
      window.__radixRevoked.push(url);
      return revoke(url);
    };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function captureDownload() {
      if (this.download) {
        window.__radixDownloadNames.push(this.download);
        return;
      }
      return click.call(this);
    };
  });

  await page.click('#rx-copy-text');
  await statusIs('Plain text copied to the clipboard.', 'radix-copy-text-status');
  check(await page.evaluate((expected) => window.__radixCopied === expected, smallPlain), 'radix-copy-text-exact-content');
  await page.click('#rx-copy-json');
  await statusIs('JSON copied to the clipboard.', 'radix-copy-json-status');
  check(await page.evaluate((expected) => window.__radixCopied === expected, smallJson), 'radix-copy-json-exact-content');

  await page.click('#rx-download-txt');
  await statusIs('Download started: radix.txt.', 'radix-download-txt-status');
  await page.click('#rx-download-json');
  await statusIs('Download started: radix.json.', 'radix-download-json-status');
  check(await page.evaluate(async (plain, json) => {
    const names = window.__radixDownloadNames;
    const blobs = window.__radixDownloads;
    if (names.length !== 2 || blobs.length !== 2) return false;
    const texts = await Promise.all(blobs.map((blob) => blob.text()));
    return names[0] === 'radix.txt' && names[1] === 'radix.json' &&
      blobs[0].type === 'text/plain;charset=utf-8' && blobs[1].type === 'application/json;charset=utf-8' &&
      texts[0] === plain && texts[1] === json &&
      window.__radixUrls.length === 2 && window.__radixUrls[0] !== window.__radixUrls[1] &&
      JSON.parse(texts[1]).outputs.custom.value === '-16';
  }, smallPlain, smallJson), 'radix-download-blob-names-types-and-content');
  await wait(page, () => window.__radixUrls.length === 2 && window.__radixUrls.every((url) => window.__radixRevoked.includes(url)));
  check(await page.evaluate(() => window.__radixRevoked.length === 2 &&
    window.__radixUrls.every((url) => window.__radixRevoked.filter((item) => item === url).length === 1)), 'radix-download-urls-revoked-once');

  // 13. Copy failure falls back to selecting the plain text, and never changes the result.
  await page.evaluate(() => {
    window.__radixCopyMode = 'fail';
    window.__radixCopied = null;
  });
  await page.click('#rx-copy-text');
  await statusIs('Copy is unavailable in this browser. The plain text is selected for manual copying.', 'radix-copy-text-fallback-status');
  check(await page.evaluate((plain) => {
    const box = document.querySelector('#rx-export-text');
    return document.activeElement === box && box.value === plain &&
      box.selectionStart === 0 && box.selectionEnd === plain.length &&
      window.__radixCopied === null && document.querySelector('#rx-out-dec').textContent === '-42';
  }, smallPlain), 'radix-copy-text-fallback-selects-export');
  await page.click('#rx-copy-json');
  await statusIs('Copy is unavailable in this browser. Download the .json file instead.', 'radix-copy-json-fallback-status');
  check(await page.evaluate((plain) => window.__radixCopied === null &&
    document.querySelector('#rx-export-text').value === plain &&
    document.querySelector('#rx-out-custom').textContent === '-16' &&
    document.querySelector('#rx-download-json').disabled === false, smallPlain), 'radix-copy-json-fallback-keeps-result');
  await page.evaluate(() => {
    window.__radixCopyMode = 'ok';
  });

  // 14. Hex prefix rejection, recovery, and the 1,024-digit UI bound.
  await replaceField(page, '#rx-value', '0x1F');
  await statusIs(STALE_INPUT_STATUS, 'radix-hex-prefix-edit-stale');
  await page.click('#rx-convert');
  await statusIs('Not converted. "x" is not a valid digit in base 16. Valid digits: 0–9, A–F.', 'radix-hex-prefix-error-status');
  check(await page.evaluate((describedBy, emptyText) => {
    const value = document.querySelector('#rx-value');
    return value.getAttribute('aria-invalid') === 'true' && value.getAttribute('aria-describedby') === describedBy &&
      document.querySelector('#rx-value-error').hidden === false &&
      document.querySelector('#rx-value-error').textContent === '"x" is not a valid digit in base 16. Valid digits: 0–9, A–F.' &&
      document.querySelector('#rx-base').getAttribute('aria-invalid') === null &&
      document.activeElement === value && document.querySelector('#rx-outputs').hidden &&
      document.querySelector('#rx-empty').textContent === emptyText &&
      document.querySelector('#rx-export-text').value === '' &&
      ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled);
  }, ERROR_DESCRIBEDBY, INVALID_EMPTY), 'radix-hex-prefix-invalid-state');

  // 15. Oversize decimal input is rejected, errors clear on edit, and base change from an error resets cleanly.
  await setField(page, '#rx-value', '1'.repeat(1025));
  await statusIs(INITIAL_STATUS, 'radix-edit-clears-error-before-bound');
  await page.click('#rx-convert');
  await statusIs(`Not converted. ${TOO_MANY}`, 'radix-oversize-decimal-status');
  check(await page.evaluate((describedBy, message, emptyText) => {
    const value = document.querySelector('#rx-value');
    return value.value.length === 1025 && value.getAttribute('aria-invalid') === 'true' &&
      value.getAttribute('aria-describedby') === describedBy &&
      document.querySelector('#rx-value-error').hidden === false && document.querySelector('#rx-value-error').textContent === message &&
      document.activeElement === value && document.querySelector('#rx-status').dataset.state === 'error' &&
      document.querySelector('#rx-outputs').hidden && document.querySelector('#rx-empty').textContent === emptyText &&
      document.querySelector('#rx-export-text').value === '' &&
      ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled);
  }, ERROR_DESCRIBEDBY, TOO_MANY, INVALID_EMPTY), 'radix-oversize-decimal-invalid-state');

  await page.select('#rx-base', '10');
  await statusIs(INITIAL_STATUS, 'radix-base-change-clears-error');
  check(await page.evaluate((normal) => document.querySelector('#rx-base').value === '10' &&
    document.querySelector('#rx-base-help').textContent === 'Digits allowed: 0–9.' &&
    document.querySelector('#rx-value-error').hidden && !document.querySelector('#rx-status').hasAttribute('data-state') &&
    document.querySelector('#rx-value').getAttribute('aria-invalid') === null &&
    document.querySelector('#rx-value').getAttribute('aria-describedby') === normal, NORMAL_DESCRIBEDBY.value), 'radix-base-change-from-error-resets-aria');

  // 16. Exactly 1,024 decimal digits converts; signatures are exact on both sides of the bound.
  const decimalInput = `1${'0'.repeat(1023)}`;
  const decimalValue = 10n ** 1023n;
  const decimalBinary = decimalValue.toString(2);
  const decimalOctal = decimalValue.toString(8);
  const decimalHex = decimalValue.toString(16).toUpperCase();
  const decimalBase36 = decimalValue.toString(36).toUpperCase();
  const decimalBits = decimalBinary.length;
  const decimalBitsText = decimalBits.toLocaleString('en-US');
  const decimalPlain = [
    'radix',
    `base 2: ${decimalBinary}`,
    `base 8: ${decimalOctal}`,
    `base 10: ${decimalInput}`,
    `base 16: ${decimalHex}`,
    `base 36: ${decimalBase36}`,
    '',
  ].join('\n');
  await setField(page, '#rx-value', decimalInput);
  await page.click('#rx-convert');
  await statusIs(`Converted 1,024 digits from base 10. Bit length ${decimalBitsText}.`, 'radix-max-decimal-status');
  check(await page.evaluate((expected) => {
    const text = (id) => document.querySelector(id).textContent;
    return text('#rx-out-bin') === expected.binary && text('#rx-out-oct') === expected.octal &&
      text('#rx-out-dec') === expected.decimal && text('#rx-out-hex') === expected.hex && text('#rx-out-custom') === expected.custom &&
      text('#rx-fact-sign') === 'Positive' && text('#rx-fact-bits') === expected.bits && text('#rx-fact-digits') === '1,024' &&
      text('#rx-fact-custom') === expected.customDigits &&
      document.querySelector('#rx-outputs').hidden === false && document.querySelector('#rx-empty').hidden === true &&
      document.querySelector('#rx-export-text').value === expected.plain &&
      document.querySelector('#rx-index-custom').textContent === '36' &&
      document.querySelector('#rx-value').getAttribute('aria-invalid') === null &&
      ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled === false);
  }, {
    binary: decimalBinary,
    octal: decimalOctal,
    decimal: decimalInput,
    hex: decimalHex,
    custom: decimalBase36,
    bits: decimalBitsText,
    customDigits: decimalBase36.length.toLocaleString('en-US'),
    plain: decimalPlain,
  }), 'radix-max-decimal-outputs-and-export');

  // 17. Hexadecimal bound: 1,024 digits = 4,096 bits; 1,025 digits is rejected.
  const hexInput1025 = 'F'.repeat(1025);
  await page.select('#rx-base', '16');
  await statusIs(STALE_SETTINGS_STATUS, 'radix-hex-bound-stale-status');
  await setField(page, '#rx-value', hexInput1025);
  await page.click('#rx-convert');
  await statusIs(`Not converted. ${TOO_MANY}`, 'radix-oversize-hex-status');
  check(await page.evaluate((message, describedBy) => {
    const value = document.querySelector('#rx-value');
    return value.value.length === 1025 && value.getAttribute('aria-invalid') === 'true' &&
      value.getAttribute('aria-describedby') === describedBy &&
      document.querySelector('#rx-value-error').textContent === message && document.activeElement === value &&
      document.querySelector('#rx-outputs').hidden && document.querySelector('#rx-export-text').value === '' &&
      ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled);
  }, TOO_MANY, ERROR_DESCRIBEDBY), 'radix-oversize-hex-invalid-state');

  const hexInput = 'F'.repeat(1024);
  const hexValue = (1n << 4096n) - 1n;
  const hexBinary = '1'.repeat(4096);
  const hexOctal = hexValue.toString(8);
  const hexDecimal = hexValue.toString();
  const hexBase36 = hexValue.toString(36).toUpperCase();
  const hexPlain = [
    'radix',
    `base 2: ${hexBinary}`,
    `base 8: ${hexOctal}`,
    `base 10: ${hexDecimal}`,
    `base 16: ${hexInput}`,
    `base 36: ${hexBase36}`,
    '',
  ].join('\n');
  await setField(page, '#rx-value', hexInput);
  await page.click('#rx-convert');
  await statusIs('Converted 1,024 digits from base 16. Bit length 4,096.', 'radix-max-hex-status');
  check(await page.evaluate((expected) => {
    const text = (id) => document.querySelector(id).textContent;
    const value = document.querySelector('#rx-value');
    return text('#rx-out-bin') === expected.binary && text('#rx-out-oct') === expected.octal &&
      text('#rx-out-dec') === expected.decimal && text('#rx-out-hex') === expected.hex && text('#rx-out-custom') === expected.custom &&
      text('#rx-fact-sign') === 'Positive' && text('#rx-fact-bits') === '4,096' && text('#rx-fact-digits') === '1,024' &&
      text('#rx-fact-custom') === expected.customDigits &&
      document.querySelector('#rx-outputs').hidden === false &&
      document.querySelector('#rx-export-text').value === expected.plain &&
      value.getAttribute('aria-invalid') === null && value.getAttribute('aria-describedby') === expected.describedBy &&
      document.querySelector('#rx-value-error').hidden === true &&
      ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled === false);
  }, {
    binary: hexBinary,
    octal: hexOctal,
    decimal: hexDecimal,
    hex: hexInput,
    custom: hexBase36,
    customDigits: hexBase36.length.toLocaleString('en-US'),
    plain: hexPlain,
    describedBy: NORMAL_DESCRIBEDBY.value,
  }), 'radix-max-hex-outputs-and-export');

  // 18. Clear resets the whole workspace, including bases, grouping, stale state and ARIA wiring.
  await page.select('#rx-custom', '12');
  await statusIs(STALE_SETTINGS_STATUS, 'radix-pre-clear-stale-status');
  await page.click('#rx-group');
  check(await page.$eval('#rx-group', (node) => node.checked === true), 'radix-pre-clear-group-checked');
  await page.click('#rx-clear');
  await statusIs(CLEARED_STATUS, 'radix-clear-status');
  check(await page.evaluate((normal, emptyText) => {
    const value = document.querySelector('#rx-value');
    const base = document.querySelector('#rx-base');
    const custom = document.querySelector('#rx-custom');
    const cells = ['#rx-out-bin', '#rx-out-oct', '#rx-out-dec', '#rx-out-hex', '#rx-out-custom', '#rx-fact-sign', '#rx-fact-bits', '#rx-fact-digits', '#rx-fact-custom'];
    return value.value === '' && base.value === '10' && custom.value === '36' &&
      document.querySelector('#rx-group').checked === false &&
      document.querySelector('#rx-index-custom').textContent === '36' &&
      document.querySelector('#rx-meta-custom').textContent === 'base 36 · groups of 6' &&
      document.querySelector('#rx-base-help').textContent === 'Digits allowed: 0–9.' &&
      document.querySelector('#rx-outputs').hidden && document.querySelector('#rx-empty').hidden === false &&
      document.querySelector('#rx-empty').textContent === emptyText &&
      cells.every((id) => document.querySelector(id).textContent === '—') &&
      document.querySelector('#rx-export-text').value === '' &&
      ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled) &&
      value.getAttribute('aria-invalid') === null && value.getAttribute('aria-describedby') === normal.value &&
      base.getAttribute('aria-invalid') === null && base.getAttribute('aria-describedby') === normal.base &&
      custom.getAttribute('aria-invalid') === null && custom.getAttribute('aria-describedby') === normal.custom &&
      ['#rx-value-error', '#rx-base-error', '#rx-custom-error'].every((id) => { const node = document.querySelector(id); return node.hidden && node.textContent === ''; }) &&
      !document.querySelector('#rx-status').hasAttribute('data-state') &&
      document.activeElement === value;
  }, NORMAL_DESCRIBEDBY, INITIAL_EMPTY), 'radix-clear-resets-workspace-and-focus');

  // 19. Empty submission is rejected with a focused, described error, then editing returns to idle.
  await page.click('#rx-convert');
  await statusIs('Not converted. Enter an integer to convert.', 'radix-empty-value-status');
  check(await page.evaluate((describedBy) => {
    const value = document.querySelector('#rx-value');
    return value.getAttribute('aria-invalid') === 'true' && value.getAttribute('aria-describedby') === describedBy &&
      document.querySelector('#rx-value-error').hidden === false &&
      document.querySelector('#rx-value-error').textContent === 'Enter an integer to convert.' &&
      document.querySelector('#rx-status').dataset.state === 'error' &&
      document.activeElement === value && document.querySelector('#rx-outputs').hidden &&
      document.querySelector('#rx-export-text').value === '' &&
      ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled);
  }, ERROR_DESCRIBEDBY), 'radix-empty-value-error-and-focus');
  await replaceField(page, '#rx-value', '10');
  await statusIs(INITIAL_STATUS, 'radix-final-edit-returns-to-idle');
  check(await page.evaluate((normal) => document.querySelector('#rx-value').value === '10' &&
    document.querySelector('#rx-value').getAttribute('aria-invalid') === null &&
    document.querySelector('#rx-value').getAttribute('aria-describedby') === normal &&
    document.querySelector('#rx-value-error').hidden && document.querySelector('#rx-outputs').hidden &&
    document.querySelector('#rx-empty').textContent === 'No number converted yet. Pick an input base, enter an integer and choose Convert.' &&
    ['#rx-copy-text', '#rx-copy-json', '#rx-download-txt', '#rx-download-json'].every((id) => document.querySelector(id).disabled), NORMAL_DESCRIBEDBY.value), 'radix-final-idle-state');
}
