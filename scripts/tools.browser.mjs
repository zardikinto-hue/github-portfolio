export default async function tools(page, { check }) {
  const visible = () => page.$$eval('.tool-entry', (nodes) => nodes.filter((node) => !node.hidden).length);
    check(await visible() === 48, 'tools-initial-count');
  await page.select('#tool-category', 'time');
  check(await visible() === 6, 'tools-time-filter');
  check(await page.$$eval('.tool-entry:not([hidden]) a', (nodes) => ['subshift.html', 'calforge.html'].every((href) => nodes.some((node) => node.getAttribute('href') === href))), 'tools-new-time-routes');
  await page.select('#tool-category', 'data');
      check(await visible() === 25, 'tools-data-filter');
   await page.type('#tool-query', await page.$eval('html', (node) => node.lang === 'ru' ? 'CSV дубликаты' : 'CSV clean'));
  check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'tablecraft.html'), 'tools-search-intersection');
  await page.type('#tool-query', ' nonexistent');
  check(await visible() === 0 && await page.$eval('#tool-empty', (node) => !node.hidden), 'tools-empty-state');
  await page.click('#tool-clear');
    check(await visible() === 48 && await page.$eval('#tool-query', (node) => node === document.activeElement), 'tools-clear-focus');
  await page.select('#tool-category', 'planning');
  check(await visible() === 6, 'tools-planning-filter');
  await page.click('#tool-clear');
  await page.select('#tool-category', 'design');
  check(await visible() === 6, 'tools-design-filter');
  await page.click('#tool-clear');
  for (const [query, href, label] of [
    ['semantic version', 'semview.html', 'tools-semview-semantic-version-search'],
    ['strict semver', 'semview.html', 'tools-semview-strict-semver-search'],
    ['css selector specificity', 'specwise.html', 'tools-specwise-specificity-search'],
    ['nth-child of', 'specwise.html', 'tools-specwise-nth-child-search'],
    ['sha512', 'hashmark.html', 'tools-hashmark-algorithm-search'],
    ['file checksum', 'hashmark.html', 'tools-hashmark-file-checksum-search'],
    ['http headers', 'headerwise.html', 'tools-headerwise-http-headers-search'],
    ['redact headers', 'headerwise.html', 'tools-headerwise-redact-search'],
    ['jwt claims', 'claimview.html', 'tools-claimview-jwt-claims-search'],
     ['decode compact jws', 'claimview.html', 'tools-claimview-compact-jws-search'],
     ['content security policy', 'policylens.html', 'tools-policylens-csp-search'],
     ['unsafe inline', 'policylens.html', 'tools-policylens-risk-search'],
     ['markdown reference links', 'link-ledger.html', 'tools-link-ledger-markdown-search'],
      ['unresolved definitions', 'link-ledger.html', 'tools-link-ledger-reference-search'],
      ['csv column profile', 'column-atlas.html', 'tools-column-atlas-csv-search'],
     ['csv numeric range', 'column-atlas.html', 'tools-column-atlas-profile-search'],
      ['json pointer path', 'pointer-studio.html', 'tools-pointer-studio-json-pointer-search'],
       ['set-cookie review', 'cookie-lens.html', 'tools-cookie-lens-set-cookie-search'],
        ['header diff', 'header-diff.html', 'tools-header-diff-search'],
        ['cache-control max-age', 'cache-map.html', 'tools-cache-map-search'],
  ]) {
    await page.select('#tool-category', 'data');
      await page.type('#tool-query', query);
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node, target) => node.getAttribute('href') === target, href), label);
    await page.click('#tool-clear');
  }
  await page.type('#tool-query', 'palette');
  check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'hueboard.html'), 'tools-hueboard-search');
  await page.click('#tool-clear');
  await page.type('#tool-query', 'object-fit');
  check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'framefit.html'), 'tools-framefit-search');
  await page.click('#tool-clear');
  await page.type('#tool-query', 'quartiles');
  check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'statwell.html'), 'tools-statwell-search');
  await page.click('#tool-clear');
  await page.type('#tool-query', 'print paper');
  check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'paperdesk.html'), 'tools-paperdesk-search');
  await page.click('#tool-clear');
  await page.type('#tool-query', 'json duplicate keys');
  check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'jsondesk.html'), 'tools-jsondesk-search');
  await page.click('#tool-clear');
  await page.type('#tool-query', 'webp resize');
  check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'pixelpress.html'), 'tools-pixelpress-search');
  await page.click('#tool-clear');
  await page.type('#tool-query', 'set difference');
  check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'setwise.html'), 'tools-setwise-search');
  await page.click('#tool-clear');
  for (const [query, href, label] of [
    ['subtitles shift', 'subshift.html', 'tools-subshift-search'],
    ['srt vtt', 'subshift.html', 'tools-subshift-formats-search'],
    ['calendar event', 'calforge.html', 'tools-calforge-search'],
    ['ics all-day', 'calforge.html', 'tools-calforge-format-search'],
  ]) {
    await page.select('#tool-category', 'time');
    await page.type('#tool-query', query);
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node, target) => node.getAttribute('href') === target, href), label);
    await page.click('#tool-clear');
  }
  if (await page.$eval('html', (node) => node.lang === 'ru')) {
    await page.type('#tool-query', 'сортировка');
    check(await visible() === 1, 'tools-russian-search-alias');
    await page.click('#tool-clear');
    await page.type('#tool-query', 'дубликаты');
      check(await visible() === 6 && await page.$$eval('.tool-entry:not([hidden]) a', (nodes) => ['headerwise.html', 'header-diff.html'].every((href) => nodes.some((node) => node.getAttribute('href') === href))), 'tools-russian-duplicate-alias-includes-headerwise-and-header-diff');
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
    await page.type('#tool-query', 'монохромная палитра');
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'hueboard.html'), 'tools-russian-hueboard-alias');
    await page.click('#tool-clear');
    await page.type('#tool-query', 'кадрирование object-fit');
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'framefit.html'), 'tools-russian-framefit-alias');
    await page.click('#tool-clear');
    await page.type('#tool-query', 'квартили статистика');
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'statwell.html'), 'tools-russian-statwell-alias');
    await page.click('#tool-clear');
    await page.type('#tool-query', 'печать бумага');
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'paperdesk.html'), 'tools-russian-paperdesk-alias');
    await page.click('#tool-clear');
    await page.type('#tool-query', 'форматирование json');
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'jsondesk.html'), 'tools-russian-jsondesk-alias');
    await page.click('#tool-clear');
    await page.type('#tool-query', 'изменение размера webp');
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'pixelpress.html'), 'tools-russian-pixelpress-alias');
    await page.click('#tool-clear');
    await page.type('#tool-query', 'списки разница пересечение');
    check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node) => node.getAttribute('href') === 'setwise.html'), 'tools-russian-setwise-alias');
    await page.click('#tool-clear');
    for (const [query, href, label] of [
      ['сдвиг субтитров', 'subshift.html', 'tools-russian-subshift-alias'],
      ['календарное событие', 'calforge.html', 'tools-russian-calforge-alias'],
    ]) {
      await page.select('#tool-category', 'time');
      await page.type('#tool-query', query);
      check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node, target) => node.getAttribute('href') === target, href), label);
      await page.click('#tool-clear');
    }
    for (const [query, href, label] of [
      ['контрольная сумма', 'hashmark.html', 'tools-russian-hashmark-checksum-alias'],
      ['отпечаток файла', 'hashmark.html', 'tools-russian-hashmark-file-fingerprint-alias'],
      ['хеш', 'hashmark.html', 'tools-russian-hashmark-hash-alias'],
      ['http заголовки', 'headerwise.html', 'tools-russian-headerwise-http-headers-alias'],
      ['скрыть токены заголовков', 'headerwise.html', 'tools-russian-headerwise-redact-alias'],
      ['декодировать jwt', 'claimview.html', 'tools-russian-claimview-jwt-alias'],
       ['срок истечения jwt', 'claimview.html', 'tools-russian-claimview-expiry-alias'],
       ['политика безопасности', 'policylens.html', 'tools-russian-policylens-csp-alias'],
       ['дубликаты директив', 'policylens.html', 'tools-russian-policylens-duplicate-alias'],
       ['markdown ссылки изображения', 'link-ledger.html', 'tools-russian-link-ledger-inventory-alias'],
       ['неразрешенные определения ссылок', 'link-ledger.html', 'tools-russian-link-ledger-reference-alias'],
        ['профиль csv столбцов', 'column-atlas.html', 'tools-russian-column-atlas-csv-alias'],
         ['пустые уникальные значения', 'column-atlas.html', 'tools-russian-column-atlas-missing-alias'],
       ['указатель json путь', 'pointer-studio.html', 'tools-russian-pointer-studio-pointer-alias'],
       ['cookie заголовки атрибуты', 'cookie-lens.html', 'tools-russian-cookie-lens-attributes-alias'],
        ['сравнение заголовков', 'header-diff.html', 'tools-russian-header-diff-search'],
        ['директивы cache-control', 'cache-map.html', 'tools-russian-cache-map-search'],
       ['семантическая версия', 'semview.html', 'tools-russian-semview-version-alias'],
      ['строгий semver', 'semview.html', 'tools-russian-semview-strict-alias'],
      ['специфичность css селектора', 'specwise.html', 'tools-russian-specwise-specificity-alias'],
      ['nth-child вложенность', 'specwise.html', 'tools-russian-specwise-nth-child-alias'],
    ]) {
      await page.select('#tool-category', 'data');
      await page.type('#tool-query', query);
      check(await visible() === 1 && await page.$eval('.tool-entry:not([hidden]) a', (node, target) => node.getAttribute('href') === target, href), label);
      await page.click('#tool-clear');
    }
  }
}
