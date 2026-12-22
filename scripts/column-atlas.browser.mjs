export default async function columnAtlasBrowser(page, { check, wait }) {
  const replaceInput = async (value) => {
    await page.click('#input-data');
    await page.keyboard.down('Control');
    await page.keyboard.press('A');
    await page.keyboard.up('Control');
    await page.keyboard.sendCharacter(value);
  };
  const setInput = async (value) => page.$eval('#input-data', (node, text) => {
    node.value = text;
    node.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const clearIsImmediate = async () => page.$eval('#results-panel', (node) =>
    node.hidden && document.querySelector('#column-profile').textContent.trim() === '');

  await page.setJavaScriptEnabled(false);
  await page.reload({ waitUntil: 'networkidle0' });
  check(await page.evaluate(() => {
    const controls = [...document.querySelectorAll('#delimiter, #has-header, #input-data, #analyze, #load-example, #clear-input')];
    return controls.length === 6 && controls.every((node) => node.disabled) &&
      document.querySelectorAll('input[name], select[name], textarea[name], button[name]').length === 0;
  }), 'column-atlas-no-script-controls-disabled-and-unnamed');

  await page.setJavaScriptEnabled(true);
  await page.reload({ waitUntil: 'networkidle0' });
  await wait(page, () => window.ColumnAtlas && document.querySelector('#input-data') && !document.querySelector('#input-data').disabled);
  check(await page.evaluate(() => [...document.querySelectorAll('#delimiter, #has-header, #input-data, #load-example')].every((node) => !node.disabled) && document.querySelector('#analyze').disabled && document.querySelector('#clear-input').disabled && document.querySelector('#atlas-status').textContent.startsWith('Ready.')), 'column-atlas-initialized-controls-enabled');

  await page.click('#load-example');
  check(await page.$eval('#input-data', (node) => node.value.includes('"') && node.value.includes('\n') && node.value.includes(',')), 'column-atlas-example-is-quoted-synthetic-table');
  await setInput('label,count,active,note\nsample-a,4,true,"clear, sky"\nsample-b,9,false,"line one\nline two"\nsample-a,4,true,"clear, sky"');
  await page.click('#analyze');
  await wait(page, () => document.querySelector('#atlas-status').dataset.state === 'ready');
  check(await page.evaluate(() => document.querySelector('#record-count').textContent === '3' &&
    document.querySelector('#column-count').textContent === '4' &&
    document.querySelector('#duplicate-rows').textContent === '1' &&
    document.querySelector('#results-panel').hidden === false), 'column-atlas-quoted-record-profile');
  check(await page.$eval('#column-profile', (node) => node.textContent.includes('number') && node.textContent.includes('boolean')), 'column-atlas-inferred-type-counts');
  check(await page.$eval('#column-profile', (node) => node.textContent.includes('4') && node.textContent.includes('9')), 'column-atlas-numeric-range-summary');

  await setInput('label,label,value\nsample-a,sample-b,3\nsample-c,sample-d');
  await page.click('#analyze');
  await wait(page, () => document.querySelector('#atlas-status').dataset.state === 'ready');
  check(await page.evaluate(() => Number(document.querySelector('#duplicate-headers').textContent) === 1 &&
    Number(document.querySelector('#ragged-records').textContent) > 0 &&
    document.querySelector('#ragged-note').textContent.trim().length > 0), 'column-atlas-duplicate-header-and-ragged-notes');

  await page.select('#delimiter', '\t');
  await setInput('item\tcount\ncedar\t3\nstone\t7');
  check(await clearIsImmediate(), 'column-atlas-edit-clears-stale-results');
  await page.click('#analyze');
  await wait(page, () => document.querySelector('#atlas-status').dataset.state === 'ready');
  check(await page.evaluate(() => document.querySelector('#record-count').textContent === '2' &&
    document.querySelector('#column-count').textContent === '2'), 'column-atlas-tsv-choice');

  await page.select('#delimiter', ',');
  await page.click('#has-header');
  await setInput('north,5\nsouth,8');
  await page.click('#analyze');
  await wait(page, () => document.querySelector('#atlas-status').dataset.state === 'ready');
  check(await page.evaluate(() => document.querySelector('#record-count').textContent === '2' &&
    document.querySelector('#column-profile').textContent.includes('Column 1')), 'column-atlas-first-row-can-be-data');

  await setInput(await page.evaluate(() => {
    const formula = String.fromCharCode(61) + '1+1';
    const markup = '<' + 'b>synthetic</' + 'b>';
    return `kind,note\nformula,${formula}\nmarkup,${markup}`;
  }));
  await page.click('#analyze');
  await wait(page, () => document.querySelector('#atlas-status').dataset.state === 'ready');
  check(await page.evaluate(() => {
    const formula = String.fromCharCode(61) + '1+1';
    const markup = '<' + 'b>synthetic</' + 'b>';
    const report = document.querySelector('#results-panel');
    return !report.hidden && !report.textContent.includes(formula) && !report.textContent.includes(markup) &&
      !document.querySelector('#column-profile b, #column-profile img, #column-profile script');
  }), 'column-atlas-formula-and-markup-cells-are-not-rendered');

  await replaceInput('"open note\nunfinished');
  check(await clearIsImmediate(), 'column-atlas-invalid-edit-clears-old-profile');
  await page.click('#analyze');
  await wait(page, () => document.querySelector('#atlas-status').dataset.state === 'error');
  check(await clearIsImmediate(), 'column-atlas-malformed-quote-error-has-no-stale-profile');

  const inputLimit = await page.evaluate(() => window.ColumnAtlas.LIMITS.inputUnits);
  check(Number.isInteger(inputLimit) && inputLimit > 0, 'column-atlas-input-limit-available');
  await setInput('x'.repeat(inputLimit + 1));
  check(await clearIsImmediate(), 'column-atlas-oversize-edit-clears-profile');
  await page.click('#analyze');
  await wait(page, () => document.querySelector('#atlas-status').dataset.state === 'error');
  check(await clearIsImmediate(), 'column-atlas-oversize-error-has-no-stale-profile');

  await page.click('#clear-input');
  check(await page.$eval('#input-data', (node) => node.value === ''), 'column-atlas-clear-input');
  await page.click('#load-example');
  await page.click('#analyze');
  await wait(page, () => document.querySelector('#atlas-status').dataset.state === 'ready' && !document.querySelector('#results-panel').hidden);

  const originalViewport = page.viewport();
  for (const width of [320, 375]) {
    await page.setViewport({ ...originalViewport, width });
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 &&
      document.body.scrollWidth <= innerWidth + 1 &&
      Number.parseFloat(getComputedStyle(document.querySelector('#input-data')).fontSize) >= 16 &&
      getComputedStyle(document.querySelector('.atlas-scroll-note')).display !== 'none'), `column-atlas-mobile-${width}-no-overflow-readable-input-and-scroll-cue`);
  }
  await page.setViewport(originalViewport);
  check(await page.$eval('#atlas-status', (node) => node.dataset.state === 'ready') &&
    await page.$eval('#input-data', (node) => node.value.includes('"') && node.value.includes('\n')) &&
    await page.$eval('#delimiter', (node) => node.value === ',') &&
    await page.$eval('#has-header', (node) => node.checked) &&
    await page.$eval('#record-count', (node) => node.textContent === '4'), 'column-atlas-finishes-on-analyzed-default-example');
}
