export default async function tablecraftBrowser(page, { check, wait }) {
  const replaceInput = async (value) => {
    await page.click('#input-data');
    await page.keyboard.down('Control');
    await page.keyboard.press('A');
    await page.keyboard.up('Control');
    await page.keyboard.sendCharacter(value);
  };

  await page.select('#delimiter', ',');
  await replaceInput('name,notes\r\nAda,"line one\nline two"\r\nAda,"line one\nline two"\r\nBram,"said ""keep it"""');
  await wait(page, () => document.querySelector('#table-status').dataset.state === 'ready');
  check(await page.$eval('#row-count', (node) => node.textContent === '4'), 'tablecraft-parsed-row-count');
  check(await page.$eval('#csv-output', (node) => node.value.includes('"line one\nline two"') && node.value.includes('"said ""keep it"""')), 'tablecraft-quoted-csv');

  await page.click('#dedupe-rows');
  await wait(page, () => document.querySelector('#row-count').textContent === '3');
  check(await page.$eval('#duplicate-note', (node) => node.textContent.includes('1 duplicate')), 'tablecraft-dedupe');
  check(await page.$eval('#download-csv', (node) => !node.disabled && node.textContent === 'Download CSV'), 'tablecraft-csv-download-enabled');

  await replaceInput('value\n=SUM(A1:A2)');
  await wait(page, () => document.querySelector('#table-status').dataset.state === 'ready');
  check(await page.$eval('#csv-output', (node) => node.value.includes("'=SUM(A1:A2)")), 'tablecraft-formula-protection');
  await page.click('#protect-formulas');
  check(await page.$eval('#csv-output', (node) => node.value.includes('=SUM(A1:A2)') && !node.value.includes("'=SUM(A1:A2)")), 'tablecraft-formula-toggle');

  await replaceInput('a,b\n1');
  await wait(page, () => document.querySelector('#table-status').dataset.state === 'error');
  check(await page.$eval('#table-status', (node) => node.textContent.includes('Row 2 has 1 cells')), 'tablecraft-width-error');
  check(await page.$eval('#download-csv', (node) => node.disabled), 'tablecraft-invalid-disables-csv');
  check(await page.$eval('#csv-output', (node) => node.value.includes('=SUM(A1:A2)')), 'tablecraft-retains-last-valid-output');

  await replaceInput('"unfinished,2');
  await wait(page, () => document.querySelector('#table-status').dataset.state === 'error');
  check(await page.$eval('#table-status', (node) => node.textContent.includes('Unclosed quote')), 'tablecraft-quote-error');
  await page.evaluate(() => {
    const file = new File(['item,value\nSignal,4'], 'fictional.csv', {type: 'text/csv'});
    const transfer = new DataTransfer(); transfer.items.add(file);
    const input = document.querySelector('input[type="file"]');
    input.files = transfer.files; input.dispatchEvent(new Event('change', {bubbles:true}));
  });
  await wait(page, () => document.querySelector('#table-status').dataset.state === 'ready');
  check(await page.$eval('#json-output', (node) => node.value.includes('Signal')), 'tablecraft-local-file-import');
  await page.evaluate(() => {
    const transfer = new DataTransfer(); transfer.items.add(new File(['old,data'], 'fictional-slow.csv'));
    const input = document.querySelector('input[type="file"]'); input.files = transfer.files;
    Object.defineProperty(input.files[0], 'text', {value: () => new Promise((resolve) => { window.__finishTableImport = resolve; })});
    input.dispatchEvent(new Event('change', {bubbles:true}));
  });
  await page.click('#clear-input');
  check(await page.evaluate(async () => { window.__finishTableImport('old,data\nStale,5'); await Promise.resolve(); return document.querySelector('#input-data').value === ''; }), 'tablecraft-clear-cancels-pending-import');
  check(await page.$eval('#download-csv', (node) => node.disabled), 'tablecraft-cancelled-import-disables-export');
}
