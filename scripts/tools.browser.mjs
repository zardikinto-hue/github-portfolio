export default async function tools(page, { check }) {
  const visible = () => page.$$eval('.tool-entry', (nodes) => nodes.filter((node) => !node.hidden).length);
  check(await visible() === 27, 'tools-initial-count');
  await page.select('#tool-category', 'time');
  check(await visible() === 4, 'tools-time-filter');
  await page.select('#tool-category', 'data');
  check(await visible() === 10, 'tools-data-filter');
  await page.type('#tool-query', 'CSV');
  check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'tablecraft.html'), 'tools-search-intersection');
  await page.type('#tool-query', ' nonexistent');
  check(await visible() === 0 && await page.$eval('#tool-empty', (node) => !node.hidden), 'tools-empty-state');
  await page.click('#tool-clear');
  check(await visible() === 27 && await page.$eval('#tool-query', (node) => node === document.activeElement), 'tools-clear-focus');
  await page.select('#tool-category', 'planning');
  check(await visible() === 6, 'tools-planning-filter');
  await page.click('#tool-clear');
  await page.select('#tool-category', 'design');
  check(await visible() === 2, 'tools-design-filter');
  await page.click('#tool-clear');
  if (await page.$eval('html', (node) => node.lang === 'ru')) {
    await page.type('#tool-query', 'сортировка');
    check(await visible() === 1, 'tools-russian-search-alias');
    await page.click('#tool-clear');
    await page.type('#tool-query', 'дубликаты');
    check(await visible() === 2, 'tools-russian-duplicate-alias');
    await page.click('#tool-clear');
    await page.type('#tool-query', 'подсети');
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'netmask.html'), 'tools-russian-subnet-alias');
    await page.click('#tool-clear');
    await page.type('#tool-query', 'счисления');
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'radix.html'), 'tools-russian-radix-alias');
    await page.click('#tool-clear');
    await page.type('#tool-query', 'температура');
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'unitwise.html'), 'tools-russian-unit-alias');
    await page.click('#tool-clear');
    await page.type('#tool-query', 'clamp');
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'clampcraft.html'), 'tools-russian-clamp-alias');
    await page.click('#tool-clear');
    await page.type('#tool-query', 'расписание cron');
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'cronwell.html'), 'tools-russian-cron-alias');
    await page.click('#tool-clear');
  }
}
