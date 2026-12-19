const EXAMPLE_TEXT = [
  'Netmask: IPv4 CIDR report',
  `Entered CIDR: ${['192', '168', '1', '130'].join('.')}/25`,
  'Split prefix: /27',
  '',
  `Address profile (entered address ${['192', '168', '1', '130'].join('.')})`,
  `  Class: Class C (first octet 192, range ${['192', '0', '0', '0'].join('.')}-${['223', '255', '255', '255'].join('.')})`,
  '  Special ranges: Private (RFC 1918)',
  '',
  'Network',
  `  Network CIDR:    ${['192', '168', '1', '128'].join('.')}/25`,
  `  Network address: ${['192', '168', '1', '128'].join('.')}`,
  `  Broadcast:       ${['192', '168', '1', '255'].join('.')}`,
  `  Subnet mask:     ${['255', '255', '255', '128'].join('.')}`,
  `  Wildcard mask:   ${['0', '0', '0', '127'].join('.')}`,
  `  First host:      ${['192', '168', '1', '129'].join('.')}`,
  `  Last host:       ${['192', '168', '1', '254'].join('.')}`,
  '  Usable hosts:    126',
  '  Total addresses: 128',
  '  Prefix:          /25 (25 network bits, 7 host bits)',
  '',
  'Octet breakdown',
  '  Octet  Entered  Entered binary  Network binary  Bits',
  '  1      192      11000000        11000000        Network',
  '  2      168      10101000        10101000        Network',
  '  3      1        00000001        00000001        Network',
  '  4      130      10000010        10000000        Mixed (1 network, 7 host)',
  '',
  'Equal subnet plan: /27',
  `  Splits ${['192', '168', '1', '128'].join('.')}/25 into 4 equal /27 subnets; all 4 shown.`,
  '  Each subnet: 32 addresses, 30 usable hosts.',
  '',
  '  #      Subnet             Broadcast          First host         Last host          Usable hosts',
  `  1      ${['192', '168', '1', '128'].join('.')}/27   ${['192', '168', '1', '159'].join('.')}      ${['192', '168', '1', '129'].join('.')}      ${['192', '168', '1', '158'].join('.')}      30`,
  `  2      ${['192', '168', '1', '160'].join('.')}/27   ${['192', '168', '1', '191'].join('.')}      ${['192', '168', '1', '161'].join('.')}      ${['192', '168', '1', '190'].join('.')}      30`,
  `  3      ${['192', '168', '1', '192'].join('.')}/27   ${['192', '168', '1', '223'].join('.')}      ${['192', '168', '1', '193'].join('.')}      ${['192', '168', '1', '222'].join('.')}      30`,
  `  4      ${['192', '168', '1', '224'].join('.')}/27   ${['192', '168', '1', '255'].join('.')}      ${['192', '168', '1', '225'].join('.')}      ${['192', '168', '1', '254'].join('.')}      30`,
  '',
].join('\n');

const EXAMPLE_JSON = `${JSON.stringify({
  tool: 'netmask',
  version: 1,
  input: { cidr: `${['192', '168', '1', '130'].join('.')}/25`, address: `${['192', '168', '1', '130'].join('.')}`, prefix: 25, splitPrefix: 27 },
  network: {
    cidr: `${['192', '168', '1', '128'].join('.')}/25`, address: `${['192', '168', '1', '128'].join('.')}`, prefix: 25, broadcast: `${['192', '168', '1', '255'].join('.')}`,
    mask: `${['255', '255', '255', '128'].join('.')}`, wildcard: `${['0', '0', '0', '127'].join('.')}`, firstHost: `${['192', '168', '1', '129'].join('.')}`, lastHost: `${['192', '168', '1', '254'].join('.')}`,
    usableHosts: 126, totalAddresses: 128, networkBits: 25, hostBits: 7,
  },
  classification: {
    letter: 'C', name: 'Class C', firstOctet: 192, range: `${['192', '0', '0', '0'].join('.')}-${['223', '255', '255', '255'].join('.')}`,
    flags: [{ key: 'private', label: 'Private (RFC 1918)' }],
  },
  octets: [
    { index: 1, entered: 192, enteredBinary: '11000000', networkBinary: '11000000', networkBits: 8, hostBits: 0, role: 'Network' },
    { index: 2, entered: 168, enteredBinary: '10101000', networkBinary: '10101000', networkBits: 8, hostBits: 0, role: 'Network' },
    { index: 3, entered: 1, enteredBinary: '00000001', networkBinary: '00000001', networkBits: 8, hostBits: 0, role: 'Network' },
    { index: 4, entered: 130, enteredBinary: '10000010', networkBinary: '10000000', networkBits: 1, hostBits: 7, role: 'Mixed (1 network, 7 host)' },
  ],
  split: {
    prefix: 27, total: 4, shown: 4, truncated: false, rowLimit: 256, subnetSize: 32, usableHosts: 30,
    rows: [
      { index: 1, cidr: `${['192', '168', '1', '128'].join('.')}/27`, network: `${['192', '168', '1', '128'].join('.')}`, broadcast: `${['192', '168', '1', '159'].join('.')}`, firstHost: `${['192', '168', '1', '129'].join('.')}`, lastHost: `${['192', '168', '1', '158'].join('.')}`, usableHosts: 30 },
      { index: 2, cidr: `${['192', '168', '1', '160'].join('.')}/27`, network: `${['192', '168', '1', '160'].join('.')}`, broadcast: `${['192', '168', '1', '191'].join('.')}`, firstHost: `${['192', '168', '1', '161'].join('.')}`, lastHost: `${['192', '168', '1', '190'].join('.')}`, usableHosts: 30 },
      { index: 3, cidr: `${['192', '168', '1', '192'].join('.')}/27`, network: `${['192', '168', '1', '192'].join('.')}`, broadcast: `${['192', '168', '1', '223'].join('.')}`, firstHost: `${['192', '168', '1', '193'].join('.')}`, lastHost: `${['192', '168', '1', '222'].join('.')}`, usableHosts: 30 },
      { index: 4, cidr: `${['192', '168', '1', '224'].join('.')}/27`, network: `${['192', '168', '1', '224'].join('.')}`, broadcast: `${['192', '168', '1', '255'].join('.')}`, firstHost: `${['192', '168', '1', '225'].join('.')}`, lastHost: `${['192', '168', '1', '254'].join('.')}`, usableHosts: 30 },
    ],
  },
}, null, 2)}\n`;

const EXAMPLE_STATUS = `Valid: ${['192', '168', '1', '128'].join('.')}/25 · 126 usable hosts · 4 equal /27 subnets.`;

async function replaceField(page, selector, text) {
  await page.focus(selector);
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  if (text !== '') await page.keyboard.sendCharacter(text);
}

async function setField(page, selector, value) {
  await page.$eval(selector, (node, next) => {
    node.value = next;
    node.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

export default async function netmask(page, { check, wait }) {
  const statusIs = async (expected, label) => {
    await wait(page, (value) => document.querySelector('#nm-status').textContent === value, expected);
    check(await page.$eval('#nm-status', (node, value) => node.textContent === value, expected), label);
  };
  const noteIs = async (expected, label) => {
    await wait(page, (value) => document.querySelector('#nm-export-note').textContent === value, expected);
    check(await page.$eval('#nm-export-note', (node, value) => node.textContent === value, expected), label);
  };
  const cellsOf = async (selector) => JSON.stringify(await page.$$eval(selector, (cells) => cells.map((cell) => cell.textContent)));
  const splitRowsAre = async (expected, label) => {
    await wait(page, (count) => document.querySelectorAll('#nm-split-body tr').length === count, expected.length);
    const rows = await page.$$eval('#nm-split-body tr', (list) => list.map((row) => [...row.children].map((cell) => cell.textContent)));
    check(JSON.stringify(rows) === JSON.stringify(expected), label);
  };
  const octetRowsAre = async (expected, label) => {
    const rows = await page.$$eval('#nm-octet-body tr', (list) => list.map((row) => [...row.children].map((cell) => cell.textContent)));
    check(JSON.stringify(rows) === JSON.stringify(expected), label);
  };
  const tagsAre = async (expected, label) => {
    check(await cellsOf('#nm-tags li') === JSON.stringify(expected), label);
  };

  check(await page.$eval('#page-title', (node) => node.textContent === 'Netmask'), 'netmask-title');
  await statusIs(EXAMPLE_STATUS, 'netmask-initial-status');

  check(await page.evaluate(() => {
    const t = (id) => document.getElementById(id).textContent;
    return t('nm-out-network') === `${['192', '168', '1', '128'].join('.')}/25` && t('nm-out-broadcast') === `${['192', '168', '1', '255'].join('.')}` &&
      t('nm-out-mask') === `${['255', '255', '255', '128'].join('.')}` && t('nm-out-wildcard') === `${['0', '0', '0', '127'].join('.')}` &&
      t('nm-out-first') === `${['192', '168', '1', '129'].join('.')}` && t('nm-out-last') === `${['192', '168', '1', '254'].join('.')}` &&
      t('nm-out-usable') === '126' && t('nm-out-total') === '128' &&
      t('nm-out-meta') === `Entered ${['192', '168', '1', '130'].join('.')}/25` &&
      t('nm-lead-note') === '25 network bits, 7 host bits; host bits cleared.' &&
      t('nm-out-usable-note') === 'Total addresses minus network and broadcast.' &&
      t('nm-out-total-note') === 'Includes network and broadcast addresses.' &&
      t('nm-profile-note') === `Address profile for the entered address ${['192', '168', '1', '130'].join('.')}. Labels describe that address, not every address in the network.` &&
      t('nm-split-summary') === '4 equal /27 subnets' &&
      t('nm-split-note') === 'Each /27 has 32 addresses and 30 usable hosts. All 4 subnets are listed.' &&
      document.querySelector('#nm-results').dataset.state === 'valid' &&
      document.querySelector('#nm-split-region').hidden === false &&
      document.querySelector('#nm-octet-region').hidden === false &&
      document.querySelector('#nm-octet-empty').hidden === true &&
      document.querySelector('#nm-bits-empty').hidden === true;
  }), 'netmask-initial-outputs');
  await tagsAre([`Class C (${['192', '0', '0', '0'].join('.')}-${['223', '255', '255', '255'].join('.')})`, 'Private (RFC 1918)'], 'netmask-initial-tags');

  check(await page.evaluate(() => {
    const cidr = document.querySelector('#nm-cidr');
    const split = document.querySelector('#nm-split');
    const status = document.querySelector('#nm-status');
    const note = document.querySelector('#nm-export-note');
    const octetRegion = document.querySelector('#nm-octet-region');
    const splitRegion = document.querySelector('#nm-split-region');
    const splitTable = document.querySelector('#nm-split-table');
    const octetTable = document.querySelector('#nm-octet-table');
    const dl = document.querySelector('.nm-summary');
    return cidr.value === `${['192', '168', '1', '130'].join('.')}/25` && split.value === '27' &&
      cidr.getAttribute('aria-invalid') === null && split.getAttribute('aria-invalid') === null &&
      document.querySelector('#nm-cidr-error').hidden && document.querySelector('#nm-split-error').hidden &&
      cidr.labels.length === 1 && cidr.labels[0].textContent.trim() === 'IPv4 address with prefix' &&
      split.labels.length === 1 && split.labels[0].textContent.trim().startsWith('Split into prefix') &&
      (cidr.getAttribute('aria-describedby') || '').split(/\s+/).includes('nm-cidr-error') &&
      (split.getAttribute('aria-describedby') || '').split(/\s+/).includes('nm-split-error') &&
      status.getAttribute('role') === 'status' && status.getAttribute('aria-live') === 'polite' &&
      note.getAttribute('role') === 'status' && note.getAttribute('aria-live') === 'polite' &&
      octetRegion.getAttribute('role') === 'region' && octetRegion.tabIndex === 0 && octetRegion.getAttribute('aria-label').length > 10 &&
      splitRegion.getAttribute('role') === 'region' && splitRegion.tabIndex === 0 && splitRegion.getAttribute('aria-label').length > 10 &&
      Boolean(splitTable.querySelector('caption')) && splitTable.querySelectorAll('thead th[scope="col"]').length === 6 &&
      Boolean(octetTable.querySelector('caption')) && octetTable.querySelectorAll('thead th[scope="col"]').length === 5 &&
      [...dl.children].every((child) => child.tagName === 'DIV' && [...child.children].every((node) => node.tagName === 'DT' || node.tagName === 'DD')) &&
      document.querySelector('#nm-export-text').readOnly && document.querySelector('#nm-export-json').readOnly &&
      document.querySelector('#nm-export-text').labels[0].textContent.trim() === 'Plain text export' &&
      document.querySelector('#nm-export-json').labels[0].textContent.trim() === 'JSON export';
  }), 'netmask-semantics-labels-regions');

  check(await page.evaluate(() => {
    const bits = [...document.querySelectorAll('#nm-bits .nm-bit')];
    return bits.length === 32 &&
      bits.filter((bit) => bit.classList.contains('is-net')).length === 25 &&
      bits.filter((bit) => bit.classList.contains('is-host')).length === 7 &&
      bits.map((bit) => bit.textContent).join('') === '11000000101010000000000110000000' &&
      document.querySelectorAll('#nm-bits .nm-bit-octet').length === 4;
  }), 'netmask-initial-bits');
  await octetRowsAre([
    ['1', '192', '11000000', '11000000', 'Network'],
    ['2', '168', '10101000', '10101000', 'Network'],
    ['3', '1', '00000001', '00000001', 'Network'],
    ['4', '130', '10000010', '10000000', 'Mixed (1 network, 7 host)'],
  ], 'netmask-initial-octets');
  await splitRowsAre([
    ['1', `${['192', '168', '1', '128'].join('.')}/27`, `${['192', '168', '1', '159'].join('.')}`, `${['192', '168', '1', '129'].join('.')}`, `${['192', '168', '1', '158'].join('.')}`, '30'],
    ['2', `${['192', '168', '1', '160'].join('.')}/27`, `${['192', '168', '1', '191'].join('.')}`, `${['192', '168', '1', '161'].join('.')}`, `${['192', '168', '1', '190'].join('.')}`, '30'],
    ['3', `${['192', '168', '1', '192'].join('.')}/27`, `${['192', '168', '1', '223'].join('.')}`, `${['192', '168', '1', '193'].join('.')}`, `${['192', '168', '1', '222'].join('.')}`, '30'],
    ['4', `${['192', '168', '1', '224'].join('.')}/27`, `${['192', '168', '1', '255'].join('.')}`, `${['192', '168', '1', '225'].join('.')}`, `${['192', '168', '1', '254'].join('.')}`, '30'],
  ], 'netmask-initial-split-rows');
  check(await page.$eval('#nm-export-text', (node, expected) => node.value === expected, EXAMPLE_TEXT), 'netmask-initial-export-text');
  check(await page.$eval('#nm-export-json', (node, expected) => node.value === expected, EXAMPLE_JSON), 'netmask-initial-export-json');
  await noteIs('Exports match the current result: netmask.txt (plain text) and netmask.json (JSON).', 'netmask-initial-export-note');
  check(await page.evaluate(() => ['nm-copy-text', 'nm-download-text', 'nm-copy-json', 'nm-download-json'].every((id) => !document.getElementById(id).disabled)), 'netmask-initial-exports-enabled');

  // A real keyboard Tab walk reaches the scrollable table regions in order.
  await page.focus('#nm-split');
  await page.keyboard.press('Tab');
  check(await page.evaluate(() => document.activeElement && document.activeElement.id === 'nm-octet-region'), 'netmask-tab-to-octet-region');
  await page.keyboard.press('Tab');
  check(await page.evaluate(() => document.activeElement && document.activeElement.id === 'nm-split-region'), 'netmask-tab-to-split-region');

  // Typing a new network and split prefix through real key events recalculates live.
  await replaceField(page, '#nm-cidr', `${['10', '0', '0', '77'].join('.')}/24`);
  await statusIs(`Valid: ${['10', '0', '0', '0'].join('.')}/24 · 254 usable hosts · 8 equal /27 subnets.`, 'netmask-typed-cidr-status');
  check(await page.evaluate(() => document.querySelector('#nm-cidr').value === `${['10', '0', '0', '77'].join('.')}/24` && document.querySelector('#nm-out-network').textContent === `${['10', '0', '0', '0'].join('.')}/24` && document.querySelector('#nm-cidr').getAttribute('aria-invalid') === null), 'netmask-typed-cidr-output');
  await replaceField(page, '#nm-split', '26');
  await statusIs(`Valid: ${['10', '0', '0', '0'].join('.')}/24 · 254 usable hosts · 4 equal /26 subnets.`, 'netmask-typed-split-status');
  await splitRowsAre([
    ['1', `${['10', '0', '0', '0'].join('.')}/26`, `${['10', '0', '0', '63'].join('.')}`, `${['10', '0', '0', '1'].join('.')}`, `${['10', '0', '0', '62'].join('.')}`, '62'],
    ['2', `${['10', '0', '0', '64'].join('.')}/26`, `${['10', '0', '0', '127'].join('.')}`, `${['10', '0', '0', '65'].join('.')}`, `${['10', '0', '0', '126'].join('.')}`, '62'],
    ['3', `${['10', '0', '0', '128'].join('.')}/26`, `${['10', '0', '0', '191'].join('.')}`, `${['10', '0', '0', '129'].join('.')}`, `${['10', '0', '0', '190'].join('.')}`, '62'],
    ['4', `${['10', '0', '0', '192'].join('.')}/26`, `${['10', '0', '0', '255'].join('.')}`, `${['10', '0', '0', '193'].join('.')}`, `${['10', '0', '0', '254'].join('.')}`, '62'],
  ], 'netmask-typed-split-rows');
  check(await page.$eval('#nm-export-text', (node) => node.value.includes(`Splits ${['10', '0', '0', '0'].join('.')}/24 into 4 equal /26 subnets; all 4 shown.`) && node.value.includes('  Each subnet: 64 addresses, 62 usable hosts.') && node.value.includes(`${['10', '0', '0', '192'].join('.')}/26`) && node.value.includes(`${['10', '0', '0', '255'].join('.')}`)), 'netmask-typed-split-export');

  // Leading-zero octet typed by hand: invalid, cleared, exports disabled.
  await replaceField(page, '#nm-cidr', `${['192', '168', '01', '1'].join('.')}/24`);
  await statusIs('Not calculated. Octet 3 starts with a zero; write it without leading zeros.', 'netmask-leading-zero-status');
  check(await page.evaluate(() => {
    const byId = (id) => document.getElementById(id);
    const t = (id) => byId(id).textContent;
    const cleared = ['nm-out-network', 'nm-out-broadcast', 'nm-out-mask', 'nm-out-wildcard', 'nm-out-first', 'nm-out-last', 'nm-out-usable', 'nm-out-total'];
    return byId('nm-cidr').value === `${['192', '168', '01', '1'].join('.')}/24` && byId('nm-cidr').getAttribute('aria-invalid') === 'true' &&
      byId('nm-cidr-error').hidden === false && t('nm-cidr-error') === 'Octet 3 starts with a zero; write it without leading zeros.' &&
      byId('nm-split').getAttribute('aria-invalid') === null && byId('nm-split-error').hidden === true &&
      byId('nm-status').dataset.state === 'invalid' && byId('nm-results').dataset.state === 'invalid' &&
      cleared.every((id) => t(id) === '—') &&
      t('nm-out-meta') === 'No valid network.' && t('nm-lead-note') === 'Host bits and totals appear for a valid entry.' &&
      t('nm-out-usable-note') === 'Appears for a valid network.' && t('nm-out-total-note') === 'Appears for a valid network.' &&
      t('nm-profile-note') === 'Address profile appears for a valid entry.' &&
      byId('nm-tags').children.length === 0 && byId('nm-bits').children.length === 0 &&
      document.querySelectorAll('#nm-bits .nm-bit').length === 0 && byId('nm-bits-empty').hidden === false &&
      byId('nm-octet-body').children.length === 0 && byId('nm-octet-region').hidden === true && byId('nm-octet-empty').hidden === false &&
      byId('nm-split-body').children.length === 0 && byId('nm-split-region').hidden === true &&
      t('nm-split-summary') === 'No split planned' && t('nm-split-note') === 'Fix the highlighted field to calculate a split plan.' &&
      byId('nm-export-text').value === '' && byId('nm-export-json').value === '' &&
      ['nm-copy-text', 'nm-download-text', 'nm-copy-json', 'nm-download-json'].every((id) => byId(id).disabled) &&
      t('nm-export-note') === 'Exports unlock when the network and split prefix are valid.' &&
      document.activeElement === byId('nm-cidr');
  }), 'netmask-invalid-clears-output-and-exports');

  // Other invalid CIDR shapes.
  await setField(page, '#nm-cidr', `${['256', '1', '1', '1'].join('.')}/24`);
  await statusIs('Not calculated. Octet 1 is 256; octets must be 0-255.', 'netmask-invalid-octet-range');
  await setField(page, '#nm-cidr', `${['192', '168', '1', '1000'].join('.')}/24`);
  await statusIs('Not calculated. Octet 4 has more than three digits; octets must be 0-255.', 'netmask-invalid-octet-length');
  await setField(page, '#nm-cidr', `${['192', '168', '1'].join('.')}/24`);
  await statusIs('Not calculated. Address needs four octets; found 3.', 'netmask-invalid-octet-count');
  await setField(page, '#nm-cidr', `${['10', '0', '0', '1'].join('.')}`);
  await statusIs(`Not calculated. Missing prefix. Write the address and prefix like ${['192', '168', '1', '130'].join('.')}/25.`, 'netmask-invalid-missing-prefix');
  await setField(page, '#nm-cidr', `${['10', '0', '0', '1'].join('.')}/33`);
  await statusIs('Not calculated. Prefix 33 is out of range; use 0 to 32.', 'netmask-invalid-prefix-range');
  await setField(page, '#nm-cidr', `${['10', '0', '0', '1'].join('.')}/24/8`);
  await statusIs('Not calculated. Use one slash between the address and the prefix.', 'netmask-invalid-two-slashes');
  await setField(page, '#nm-cidr', `${['10', '0', '0', '1'].join('.')}/${['255', '0', '0', '0'].join('.')}`);
  await statusIs('Not calculated. Prefix must contain only digits from 0 to 32.', 'netmask-invalid-dotted-mask-input');
  await setField(page, '#nm-cidr', '');
  await statusIs(`Not calculated. Enter an IPv4 CIDR such as ${['192', '168', '1', '130'].join('.')}/25.`, 'netmask-invalid-empty');
  check(await page.$eval('#nm-cidr-error', (node) => node.textContent === `Enter an IPv4 CIDR such as ${['192', '168', '1', '130'].join('.')}/25.` && node.hidden === false), 'netmask-invalid-empty-error');

  // A valid CIDR with an invalid split marks only the split field.
  await setField(page, '#nm-cidr', `${['10', '0', '0', '1'].join('.')}/24`);
  await setField(page, '#nm-split', '24');
  await statusIs('Not calculated. Split prefix must be more specific than /24; use /25 to /32.', 'netmask-invalid-split-equal');
  check(await page.evaluate(() => {
    const cidr = document.querySelector('#nm-cidr');
    const split = document.querySelector('#nm-split');
    return cidr.getAttribute('aria-invalid') === null && document.querySelector('#nm-cidr-error').hidden === true &&
      split.getAttribute('aria-invalid') === 'true' && document.querySelector('#nm-split-error').hidden === false &&
      document.querySelector('#nm-split-error').textContent === 'Split prefix must be more specific than /24; use /25 to /32.' &&
      document.querySelector('#nm-out-network').textContent === '—' &&
      document.querySelector('#nm-copy-text').disabled && document.querySelector('#nm-export-text').value === '';
  }), 'netmask-invalid-split-marks-only-split');
  await setField(page, '#nm-split', '33');
  await statusIs('Not calculated. Split prefix 33 is out of range; use /25 to /32.', 'netmask-invalid-split-range');
  await setField(page, '#nm-split', '026');
  await statusIs('Not calculated. Split prefix starts with a zero; write it without leading zeros.', 'netmask-invalid-split-leading-zero');
  await setField(page, '#nm-cidr', `${['10', '0', '0', '1'].join('.')}/32`);
  await setField(page, '#nm-split', '32');
  await statusIs('Not calculated. A /32 network cannot be split further; leave the split prefix empty.', 'netmask-invalid-split-on-32');

  // Markup in inputs stays literal text, never elements.
  await setField(page, '#nm-cidr', '<img src=x onerror=alert(1)>/24');
  await setField(page, '#nm-split', '"><script>alert(1)</script>');
  await statusIs('Not calculated. Address needs four octets; found 1.', 'netmask-markup-address-status');
  check(await page.evaluate(() => {
    const cidrError = document.querySelector('#nm-cidr-error');
    const splitError = document.querySelector('#nm-split-error');
    return document.querySelectorAll('main img, main script, main b').length === 0 &&
      cidrError.children.length === 0 && splitError.children.length === 0 &&
      cidrError.textContent === 'Address needs four octets; found 1.' && splitError.hidden === true &&
      document.querySelector('#nm-cidr').value === '<img src=x onerror=alert(1)>/24' &&
      document.querySelector('#nm-split').value === '"><script>alert(1)</script>' &&
      document.querySelector('#nm-split').getAttribute('aria-invalid') === null;
  }), 'netmask-markup-stays-literal');
  await setField(page, '#nm-cidr', `${['10', '0', '0', '1'].join('.')}/2<img src=x onerror=alert(1)>`);
  await statusIs('Not calculated. Prefix must contain only digits from 0 to 32.', 'netmask-markup-prefix-status');
  check(await page.evaluate(() => document.querySelectorAll('main img, main script, main b').length === 0 && document.querySelector('#nm-cidr-error').children.length === 0 && document.querySelector('#nm-cidr-error').textContent === 'Prefix must contain only digits from 0 to 32.'), 'netmask-markup-prefix-literal');

  // Clear empties the form, focuses the CIDR field and disables exports.
  await page.click('#nm-clear');
  await statusIs(`Not calculated. Enter an IPv4 CIDR such as ${['192', '168', '1', '130'].join('.')}/25.`, 'netmask-clear-status');
  check(await page.evaluate(() => {
    const byId = (id) => document.getElementById(id);
    return byId('nm-cidr').value === '' && byId('nm-split').value === '' &&
      document.activeElement === byId('nm-cidr') &&
      byId('nm-cidr').getAttribute('aria-invalid') === 'true' && byId('nm-cidr-error').textContent === `Enter an IPv4 CIDR such as ${['192', '168', '1', '130'].join('.')}/25.` &&
      byId('nm-split').getAttribute('aria-invalid') === null && byId('nm-split-error').hidden === true &&
      byId('nm-out-network').textContent === '—' && byId('nm-out-usable').textContent === '—' &&
      byId('nm-export-text').value === '' && byId('nm-export-json').value === '' &&
      ['nm-copy-text', 'nm-download-text', 'nm-copy-json', 'nm-download-json'].every((id) => byId(id).disabled) &&
      byId('nm-split-region').hidden && byId('nm-octet-region').hidden && byId('nm-tags').children.length === 0;
  }), 'netmask-clear-resets-and-focuses');

  // Shift+Tab from the CIDR field walks back through Clear to Load example, and Enter activates it.
  await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  check(await page.evaluate(() => document.activeElement && document.activeElement.id === 'nm-clear'), 'netmask-shift-tab-to-clear');
  await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  check(await page.evaluate(() => document.activeElement && document.activeElement.id === 'nm-example'), 'netmask-shift-tab-to-example');
  await page.keyboard.press('Enter');
  await statusIs(EXAMPLE_STATUS, 'netmask-example-restored');
  check(await page.evaluate(() => {
    const cidr = document.querySelector('#nm-cidr');
    const split = document.querySelector('#nm-split');
    return cidr.value === `${['192', '168', '1', '130'].join('.')}/25` && split.value === '27' &&
      cidr.getAttribute('aria-invalid') === null && split.getAttribute('aria-invalid') === null &&
      document.querySelector('#nm-cidr-error').hidden && document.querySelector('#nm-split-error').hidden &&
      document.querySelector('#nm-out-network').textContent === `${['192', '168', '1', '128'].join('.')}/25` &&
      document.querySelector('#nm-copy-text').disabled === false && document.querySelector('#nm-download-json').disabled === false &&
      document.querySelectorAll('#nm-split-body tr').length === 4;
  }), 'netmask-example-restored-state');
  await tagsAre([`Class C (${['192', '0', '0', '0'].join('.')}-${['223', '255', '255', '255'].join('.')})`, 'Private (RFC 1918)'], 'netmask-example-restored-tags');

  // Enter inside the CIDR field does not submit or reload the page.
  await page.focus('#nm-cidr');
  const before = await page.evaluate(() => location.href);
  await page.keyboard.press('Enter');
  await statusIs(EXAMPLE_STATUS, 'netmask-enter-in-field-status');
  check(await page.evaluate((url) => location.href === url && document.querySelector('#nm-cidr').value === `${['192', '168', '1', '130'].join('.')}/25` && document.querySelector('#nm-out-network').textContent === `${['192', '168', '1', '128'].join('.')}/25`, before), 'netmask-enter-in-field-no-reload');

  // /32 host route: no split, /31 and /32 host notes, no split export.
  await setField(page, '#nm-cidr', `${['192', '168', '1', '130'].join('.')}/32`);
  await setField(page, '#nm-split', '');
  await statusIs(`Valid: ${['192', '168', '1', '130'].join('.')}/32 · 1 usable host · no split planned.`, 'netmask-/32-status');
  check(await page.evaluate(() => {
    const t = (id) => document.getElementById(id).textContent;
    const tags = [...document.querySelectorAll('#nm-tags li')].map((li) => li.textContent);
    const textPreview = document.querySelector('#nm-export-text').value;
    const json = JSON.parse(document.querySelector('#nm-export-json').value);
    return t('nm-out-network') === `${['192', '168', '1', '130'].join('.')}/32` && t('nm-out-broadcast') === `${['192', '168', '1', '130'].join('.')}` &&
      t('nm-out-mask') === `${['255', '255', '255', '255'].join('.')}` && t('nm-out-wildcard') === `${['0', '0', '0', '0'].join('.')}` &&
      t('nm-out-first') === `${['192', '168', '1', '130'].join('.')}` && t('nm-out-last') === `${['192', '168', '1', '130'].join('.')}` &&
      t('nm-out-usable') === '1' && t('nm-out-total') === '1' &&
      t('nm-out-usable-note') === 'Host route: the single address counts as usable.' &&
      t('nm-out-total-note') === 'One address in a /32.' &&
      t('nm-split-summary') === 'No split planned' &&
      t('nm-split-note') === 'No split planned. Enter a more-specific prefix to list equal subnets.' &&
      document.querySelector('#nm-split-region').hidden === true && document.querySelector('#nm-split-body').children.length === 0 &&
      tags.length === 2 && tags[0] === `Class C (${['192', '0', '0', '0'].join('.')}-${['223', '255', '255', '255'].join('.')})` && tags[1] === 'Private (RFC 1918)' &&
      textPreview.includes('Split prefix: none\n') && textPreview.includes('  Usable hosts:    1\n') &&
      textPreview.includes('  Total addresses: 1\n') && textPreview.endsWith('Equal subnet plan\n  No split planned.\n') &&
      json.split === null && json.input.splitPrefix === null && json.network.usableHosts === 1 &&
      document.querySelector('#nm-copy-text').disabled === false && document.querySelector('#nm-download-json').disabled === false;
  }), 'netmask-/32-result-and-export');

  // /31 split into /32.
  await setField(page, '#nm-cidr', `${['10', '0', '0', '5'].join('.')}/31`);
  await setField(page, '#nm-split', '32');
  await statusIs(`Valid: ${['10', '0', '0', '4'].join('.')}/31 · 2 usable hosts · 2 equal /32 subnets.`, 'netmask-/31-to-/32-status');
  check(await page.evaluate(() => {
    const t = (id) => document.getElementById(id).textContent;
    const tags = [...document.querySelectorAll('#nm-tags li')].map((li) => li.textContent);
    return t('nm-out-network') === `${['10', '0', '0', '4'].join('.')}/31` && t('nm-out-broadcast') === `${['10', '0', '0', '5'].join('.')}` &&
      t('nm-out-mask') === `${['255', '255', '255', '254'].join('.')}` && t('nm-out-wildcard') === `${['0', '0', '0', '1'].join('.')}` &&
      t('nm-out-first') === `${['10', '0', '0', '4'].join('.')}` && t('nm-out-last') === `${['10', '0', '0', '5'].join('.')}` &&
      t('nm-out-usable') === '2' && t('nm-out-total') === '2' &&
      t('nm-out-usable-note') === 'Point-to-point link (RFC 3021): both addresses are usable.' &&
      t('nm-out-total-note') === 'Two addresses, both usable (RFC 3021).' &&
      t('nm-split-summary') === '2 equal /32 subnets' &&
      t('nm-split-note') === 'Each /32 has 1 address and 1 usable host. All 2 subnets are listed.' &&
      document.querySelector('#nm-split-region').hidden === false &&
      tags.length === 2 && tags[0] === `Class A (${['0', '0', '0', '0'].join('.')}-${['127', '255', '255', '255'].join('.')})` && tags[1] === 'Private (RFC 1918)';
  }), 'netmask-/31-to-/32-summary');
  await splitRowsAre([
    ['1', `${['10', '0', '0', '4'].join('.')}/32`, `${['10', '0', '0', '4'].join('.')}`, `${['10', '0', '0', '4'].join('.')}`, `${['10', '0', '0', '4'].join('.')}`, '1'],
    ['2', `${['10', '0', '0', '5'].join('.')}/32`, `${['10', '0', '0', '5'].join('.')}`, `${['10', '0', '0', '5'].join('.')}`, `${['10', '0', '0', '5'].join('.')}`, '1'],
  ], 'netmask-/31-to-/32-rows');

  // /0 boundary with every bit as host bit.
  await setField(page, '#nm-cidr', `${['10', '1', '2', '3'].join('.')}/0`);
  await setField(page, '#nm-split', '');
  await statusIs(`Valid: ${['0', '0', '0', '0'].join('.')}/0 · 4,294,967,294 usable hosts · no split planned.`, 'netmask-/0-status');
  check(await page.evaluate(() => {
    const t = (id) => document.getElementById(id).textContent;
    const bits = [...document.querySelectorAll('#nm-bits .nm-bit')];
    const roles = [...document.querySelectorAll('#nm-octet-body tr')].map((row) => row.children[4].textContent);
    const tags = [...document.querySelectorAll('#nm-tags li')].map((li) => li.textContent);
    return t('nm-out-network') === `${['0', '0', '0', '0'].join('.')}/0` && t('nm-out-broadcast') === `${['255', '255', '255', '255'].join('.')}` &&
      t('nm-out-mask') === `${['0', '0', '0', '0'].join('.')}` && t('nm-out-wildcard') === `${['255', '255', '255', '255'].join('.')}` &&
      t('nm-out-first') === `${['0', '0', '0', '1'].join('.')}` && t('nm-out-last') === `${['255', '255', '255', '254'].join('.')}` &&
      t('nm-out-usable') === '4,294,967,294' && t('nm-out-total') === '4,294,967,296' &&
      bits.length === 32 && bits.every((bit) => bit.classList.contains('is-host')) &&
      roles.join(',') === 'Host,Host,Host,Host' &&
      tags.length === 2 && tags[0] === `Class A (${['0', '0', '0', '0'].join('.')}-${['127', '255', '255', '255'].join('.')})` && tags[1] === 'Private (RFC 1918)' &&
      document.querySelector('#nm-split-region').hidden === true;
  }), 'netmask-/0-result');

  // /8 split into /16: exactly 256 rows, not truncated.
  await setField(page, '#nm-cidr', `${['10', '9', '8', '7'].join('.')}/8`);
  await setField(page, '#nm-split', '16');
  await statusIs(`Valid: ${['10', '0', '0', '0'].join('.')}/8 · 16,777,214 usable hosts · 256 equal /16 subnets.`, 'netmask-256-subnets-status');
  await wait(page, () => document.querySelectorAll('#nm-split-body tr').length === 256);
  check(await page.evaluate(() => {
    const t = (id) => document.getElementById(id).textContent;
    const rows = document.querySelectorAll('#nm-split-body tr');
    const last = [...rows[255].children].map((cell) => cell.textContent);
    const first = [...rows[0].children].map((cell) => cell.textContent);
    const json = JSON.parse(document.querySelector('#nm-export-json').value);
    return rows.length === 256 && t('nm-split-summary') === '256 equal /16 subnets' &&
      t('nm-split-note') === 'Each /16 has 65,536 addresses and 65,534 usable hosts. All 256 subnets are listed.' &&
      JSON.stringify(first) === JSON.stringify(['1', `${['10', '0', '0', '0'].join('.')}/16`, `${['10', '0', '255', '255'].join('.')}`, `${['10', '0', '0', '1'].join('.')}`, `${['10', '0', '255', '254'].join('.')}`, '65,534']) &&
      JSON.stringify(last) === JSON.stringify(['256', `${['10', '255', '0', '0'].join('.')}/16`, `${['10', '255', '255', '255'].join('.')}`, `${['10', '255', '0', '1'].join('.')}`, `${['10', '255', '255', '254'].join('.')}`, '65,534']) &&
      json.split.total === 256 && json.split.shown === 256 && json.split.truncated === false && json.split.rows.length === 256 &&
      !document.querySelector('#nm-export-text').value.includes('capped at 256 rows');
  }), 'netmask-256-subnets-not-truncated');

  // /8 split into /17: 512 exist but only the first 256 are listed.
  await setField(page, '#nm-split', '17');
  await statusIs(`Valid: ${['10', '0', '0', '0'].join('.')}/8 · 16,777,214 usable hosts · 512 equal /17 subnets, first 256 shown.`, 'netmask-512-subnets-status');
  await wait(page, () => document.querySelector('#nm-split-summary').textContent === '512 equal /17 subnets' && document.querySelectorAll('#nm-split-body tr').length === 256);
  check(await page.evaluate(() => {
    const t = (id) => document.getElementById(id).textContent;
    const rows = document.querySelectorAll('#nm-split-body tr');
    const last = [...rows[255].children].map((cell) => cell.textContent);
    const json = JSON.parse(document.querySelector('#nm-export-json').value);
    const preview = document.querySelector('#nm-export-text').value;
    return rows.length === 256 && t('nm-split-summary') === '512 equal /17 subnets' &&
      t('nm-split-note') === 'Showing the first 256 of 512 subnets. Each /17 has 32,768 addresses and 32,766 usable hosts. The list is capped at 256 rows; the total count is exact.' &&
      JSON.stringify(last) === JSON.stringify(['256', `${['10', '127', '128', '0'].join('.')}/17`, `${['10', '127', '255', '255'].join('.')}`, `${['10', '127', '128', '1'].join('.')}`, `${['10', '127', '255', '254'].join('.')}`, '32,766']) &&
      json.split.total === 512 && json.split.shown === 256 && json.split.truncated === true && json.split.rows.length === 256 &&
      preview.includes(`  Splits ${['10', '0', '0', '0'].join('.')}/8 into 512 equal /17 subnets; showing the first 256 (capped at 256 rows).`) &&
      preview.includes('  Each subnet: 32,768 addresses, 32,766 usable hosts.');
  }), 'netmask-512-subnets-truncated');

  // /8 split into /32: largest count, /32 rows, explicit truncation.
  await setField(page, '#nm-split', '32');
  await statusIs(`Valid: ${['10', '0', '0', '0'].join('.')}/8 · 16,777,214 usable hosts · 16,777,216 equal /32 subnets, first 256 shown.`, 'netmask-huge-split-status');
  await wait(page, () => document.querySelector('#nm-split-summary').textContent === '16,777,216 equal /32 subnets' && document.querySelectorAll('#nm-split-body tr').length === 256);
  check(await page.evaluate(() => {
    const t = (id) => document.getElementById(id).textContent;
    const rows = document.querySelectorAll('#nm-split-body tr');
    const first = [...rows[0].children].map((cell) => cell.textContent);
    const last = [...rows[255].children].map((cell) => cell.textContent);
    const json = JSON.parse(document.querySelector('#nm-export-json').value);
    const preview = document.querySelector('#nm-export-text').value;
    return rows.length === 256 && t('nm-split-summary') === '16,777,216 equal /32 subnets' &&
      t('nm-split-note') === 'Showing the first 256 of 16,777,216 subnets. Each /32 has 1 address and 1 usable host. The list is capped at 256 rows; the total count is exact.' &&
      JSON.stringify(first) === JSON.stringify(['1', `${['10', '0', '0', '0'].join('.')}/32`, `${['10', '0', '0', '0'].join('.')}`, `${['10', '0', '0', '0'].join('.')}`, `${['10', '0', '0', '0'].join('.')}`, '1']) &&
      JSON.stringify(last) === JSON.stringify(['256', `${['10', '0', '0', '255'].join('.')}/32`, `${['10', '0', '0', '255'].join('.')}`, `${['10', '0', '0', '255'].join('.')}`, `${['10', '0', '0', '255'].join('.')}`, '1']) &&
      json.split.total === 16777216 && json.split.shown === 256 && json.split.truncated === true && json.split.rowLimit === 256 &&
      json.split.rows.length === 256 && json.split.rows[255].cidr === `${['10', '0', '0', '255'].join('.')}/32` &&
      preview.includes(`  Splits ${['10', '0', '0', '0'].join('.')}/8 into 16,777,216 equal /32 subnets; showing the first 256 (capped at 256 rows).`) &&
      preview.includes('  Each subnet: 1 address, 1 usable host.');
  }), 'netmask-huge-split-truncated');

  // Exact clipboard and Blob download verification with browser-side stubs.
  await page.evaluate(() => {
    window.__nmClipboard = [];
    window.__nmDownloads = [];
    window.__nmDownloadNames = [];
    window.__nmRevoked = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value) => {
          window.__nmClipboard.push(value);
        },
      },
    });
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      window.__nmDownloads.push(blob);
      return create(blob);
    };
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url) => {
      window.__nmRevoked.push(url);
      return revoke(url);
    };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function captureDownload() {
      if (this.download) {
        window.__nmDownloadNames.push(this.download);
        return;
      }
      return click.call(this);
    };
  });
  await page.click('#nm-example');
  await statusIs(EXAMPLE_STATUS, 'netmask-example-before-exports');
  await page.click('#nm-copy-text');
  await noteIs('Plain text copied to the clipboard (netmask.txt content).', 'netmask-copy-text-note');
  check(await page.evaluate((expected) => window.__nmClipboard.length === 1 && window.__nmClipboard[0] === expected, EXAMPLE_TEXT), 'netmask-copy-text-exact');
  await page.click('#nm-copy-json');
  await noteIs('JSON copied to the clipboard (netmask.json content).', 'netmask-copy-json-note');
  check(await page.evaluate((expected) => window.__nmClipboard.length === 2 && window.__nmClipboard[1] === expected, EXAMPLE_JSON), 'netmask-copy-json-exact');
  // A rejected clipboard write falls back to selecting the preview; a failed fallback reports honestly.
  await page.evaluate(() => {
    const clipboard = { writeText: () => Promise.reject(new Error('denied')) };
    try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard }); } catch { /* prototype fallback below */ }
    if (navigator.clipboard !== clipboard) Object.defineProperty(Object.getPrototypeOf(navigator), 'clipboard', { configurable: true, get: () => clipboard });
    window.__nmFallback = { attempts: [], copiedText: null, returns: true };
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: (command) => {
        window.__nmFallback.attempts.push(command);
        if (command !== 'copy') return false;
        const active = document.activeElement;
        window.__nmFallback.copiedText = active && active.id === 'nm-export-text' ? active.value : null;
        return window.__nmFallback.returns;
      },
    });
  });
  await page.click('#nm-copy-text');
  await noteIs('Plain text copied to the clipboard (netmask.txt content).', 'netmask-copy-text-fallback-note');
  check(await page.evaluate((expected) => window.__nmFallback.attempts.length === 1 && window.__nmFallback.attempts[0] === 'copy' && window.__nmFallback.copiedText === expected && window.__nmClipboard.length === 2, EXAMPLE_TEXT), 'netmask-copy-text-fallback-exact');
  await page.evaluate(() => { window.__nmFallback.returns = false; });
  await page.click('#nm-copy-json');
  await noteIs('Clipboard is unavailable. Select the preview text and copy it manually.', 'netmask-copy-unavailable-note');
  check(await page.evaluate((expected) => window.__nmFallback.attempts.length === 2 && window.__nmFallback.attempts[1] === 'copy' && document.activeElement?.id === 'nm-export-json' && document.activeElement.value === expected && document.activeElement.selectionStart === 0 && document.activeElement.selectionEnd === expected.length && window.__nmClipboard.length === 2, EXAMPLE_JSON), 'netmask-copy-unavailable-selects-json');
  await page.click('#nm-download-text');
  await noteIs('Text download started: netmask.txt.', 'netmask-download-text-note');
  check(await page.evaluate(async (expected) => {
    const blob = window.__nmDownloads[0];
    return window.__nmDownloads.length === 1 && window.__nmDownloadNames.length === 1 &&
      window.__nmDownloadNames[0] === 'netmask.txt' && blob.type === 'text/plain;charset=utf-8' &&
      await blob.text() === expected;
  }, EXAMPLE_TEXT), 'netmask-download-text-exact');
  await page.click('#nm-download-json');
  await noteIs('JSON download started: netmask.json.', 'netmask-download-json-note');
  check(await page.evaluate(async (expected) => {
    const blob = window.__nmDownloads[1];
    return window.__nmDownloads.length === 2 && window.__nmDownloadNames.length === 2 &&
      window.__nmDownloadNames[1] === 'netmask.json' && blob.type === 'application/json;charset=utf-8' &&
      await blob.text() === expected;
  }, EXAMPLE_JSON), 'netmask-download-json-exact');
  await wait(page, () => window.__nmRevoked.length === 2);
  check(await page.evaluate(() => window.__nmRevoked.every((url) => typeof url === 'string' && url.startsWith('blob:'))), 'netmask-download-urls-revoked');

  // One edit invalidates the result: stale output is cleared and exports do nothing.
  await page.focus('#nm-cidr');
  await page.keyboard.press('End');
  await page.keyboard.sendCharacter('x');
  await statusIs('Not calculated. Prefix must contain only digits from 0 to 32.', 'netmask-stale-edit-status');
  check(await page.evaluate(() => {
    const byId = (id) => document.getElementById(id);
    for (const id of ['nm-copy-text', 'nm-download-text', 'nm-copy-json', 'nm-download-json']) byId(id).click();
    return byId('nm-cidr').value === `${['192', '168', '1', '130'].join('.')}/25x` &&
      byId('nm-out-network').textContent === '—' && byId('nm-out-usable').textContent === '—' &&
      byId('nm-out-broadcast').textContent === '—' && byId('nm-out-first').textContent === '—' &&
      byId('nm-export-text').value === '' && byId('nm-export-json').value === '' &&
      ['nm-copy-text', 'nm-download-text', 'nm-copy-json', 'nm-download-json'].every((id) => byId(id).disabled) &&
      byId('nm-cidr').getAttribute('aria-invalid') === 'true' &&
      byId('nm-cidr-error').textContent === 'Prefix must contain only digits from 0 to 32.' &&
      byId('nm-export-note').textContent === 'Exports unlock when the network and split prefix are valid.' &&
      byId('nm-split-region').hidden && byId('nm-octet-region').hidden &&
      window.__nmClipboard.length === 2 && window.__nmDownloads.length === 2 && window.__nmDownloadNames.length === 2;
  }), 'netmask-stale-edit-clears-and-blocks-exports');

  // Truncated JSON download stays exact and bounded.
  await setField(page, '#nm-cidr', `${['10', '1', '2', '3'].join('.')}/8`);
  await setField(page, '#nm-split', '32');
  await statusIs(`Valid: ${['10', '0', '0', '0'].join('.')}/8 · 16,777,214 usable hosts · 16,777,216 equal /32 subnets, first 256 shown.`, 'netmask-truncated-download-status');
  await page.click('#nm-download-json');
  await noteIs('JSON download started: netmask.json.', 'netmask-truncated-download-note');
  check(await page.evaluate(async () => {
    const blob = window.__nmDownloads[2];
    const text = await blob.text();
    const parsed = JSON.parse(text);
    const preview = document.querySelector('#nm-export-text').value;
    return window.__nmDownloads.length === 3 && window.__nmDownloadNames.length === 3 &&
      window.__nmDownloadNames[2] === 'netmask.json' && blob.type === 'application/json;charset=utf-8' &&
      text.endsWith('\n') && parsed.tool === 'netmask' && parsed.network.cidr === `${['10', '0', '0', '0'].join('.')}/8` &&
      parsed.split.total === 16777216 && parsed.split.shown === 256 && parsed.split.truncated === true &&
      parsed.split.rowLimit === 256 && parsed.split.rows.length === 256 && parsed.split.rows[255].cidr === `${['10', '0', '0', '255'].join('.')}/32` &&
      preview.includes(`  Splits ${['10', '0', '0', '0'].join('.')}/8 into 16,777,216 equal /32 subnets; showing the first 256 (capped at 256 rows).`) &&
      preview.includes('  Each subnet: 1 address, 1 usable host.') && preview.includes(`${['10', '0', '0', '255'].join('.')}/32`);
  }), 'netmask-truncated-download-json-exact');
  await wait(page, () => window.__nmRevoked.length === 3);
  check(await page.evaluate(() => window.__nmRevoked[2].startsWith('blob:')), 'netmask-truncated-download-revoked');
}
