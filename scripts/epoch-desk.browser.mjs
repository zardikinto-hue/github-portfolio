export default async function epochDeskBrowser(page, { check, wait } = {}) {
  const verify = check ?? ((condition, message) => { if (!condition) throw new Error(message); });
  const settle = wait ?? ((target, fn, ...args) => target.waitForFunction(fn, { polling: 50, timeout: 3500 }, ...args));
  const fill = async (selector, value) => {
    await page.click(selector);
    await page.keyboard.down('Control');
    await page.keyboard.press('A');
    await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');
    await page.type(selector, value);
  };

  await page.click('#mode-unix');
  await page.select('#unix-unit', 'seconds');
  await fill('#unix-input', '0');
  await page.click('#convert');
  await settle(page, () => document.querySelector('#utc-iso')?.textContent === '1970-01-01T00:00:00.000Z');
  await verify(await page.$eval('#unix-seconds', (node) => node.textContent === '0'), 'epoch-zero-unix-seconds');

  await page.click('#mode-iso');
  const springInstant = new Date(Date.UTC(2024, 2, 10, 7, 30));
  await fill('#iso-input', springInstant.toISOString());
  await page.select('#zone-select', 'America/New_York');
  await page.click('#convert');
  await settle(page, () => document.querySelector('#zoned-value')?.textContent.endsWith('03:30:00.000 GMT-4'));
  await verify(await page.$eval('#zone-heading', (node) => node.textContent === 'America/New_York'), 'zoned-iso-zone');

  await fill('#iso-input', '2024-02-30T12:00:00Z');
  await page.click('#convert');
  await settle(page, () => document.querySelector('#form-status')?.classList.contains('is-error'));
  await verify(await page.$eval('#form-status', (node) => node.textContent.includes('calendar date')), 'malformed-calendar-guidance');

  const winterInstant = new Date(Date.UTC(2024, 10, 3, 6, 30));
  await fill('#iso-input', winterInstant.toISOString());
  await page.click('#convert');
  await settle(page, () => document.querySelector('#zoned-value')?.textContent.endsWith('01:30:00.000 GMT-5'));
  await verify(await page.$eval('#zoned-value', (node) => node.textContent.includes('01:30:00.000 GMT-5')), 'dst-winter-offset');
}
