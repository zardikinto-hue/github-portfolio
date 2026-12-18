async function replaceField(page, selector, text) {
  await page.focus(selector);
  await page.$eval(selector, (node) => {
    node.select();
  });
  await page.keyboard.sendCharacter(text);
}

async function setField(page, selector, value) {
  await page.$eval(selector, (node, next) => {
    node.value = next;
    node.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

export default async function linePatch(page, { check, wait }) {
  const statusIs = async (expected, label) => {
    await wait(page, (value) => document.querySelector('#lp-status').textContent === value, expected);
    check(await page.$eval('#lp-status', (node, value) => node.textContent === value, expected), label);
  };

  check(await page.$eval('#page-title', (node) => node.textContent === 'Line Patch'), 'line-patch-title');
  check(await page.$eval('#lp-status', (node) => node.textContent === 'Paste an old and a new version, then choose Compare. Everything stays in this browser tab.'), 'line-patch-initial-status');
  check(await page.$eval('#lp-table', (node) => node.hidden), 'line-patch-initial-table-hidden');
  check(await page.$eval('#lp-empty', (node) => node.textContent === 'Nothing compared yet. Paste two versions and choose Compare.'), 'line-patch-initial-empty-note');
  check(await page.evaluate(() => {
    const copy = document.querySelector('#lp-copy');
    const download = document.querySelector('#lp-download');
    const exportBox = document.querySelector('#lp-export');
    const oldField = document.querySelector('#lp-old');
    const newField = document.querySelector('#lp-new');
    return copy.disabled && download.disabled && exportBox.readOnly && exportBox.value === '' &&
      exportBox.labels.length === 1 && exportBox.labels[0].textContent.trim() === 'Unified diff text' &&
      oldField.labels.length === 1 && oldField.labels[0].textContent.trim() === 'Old text' &&
      newField.labels.length === 1 && newField.labels[0].textContent.trim() === 'New text' &&
      oldField.getAttribute('aria-describedby') === 'lp-limits' && newField.getAttribute('aria-describedby') === 'lp-limits' &&
      document.querySelector('#lp-old-count').textContent === '0 lines · 0 characters' &&
      document.querySelector('#lp-new-count').textContent === '0 lines · 0 characters' &&
      document.querySelector('#lp-compare').disabled === false;
  }), 'line-patch-initial-controls-and-labels');

  await page.click('#lp-example');
  await statusIs('Example loaded: 4 added, 3 removed, 7 unchanged.', 'line-patch-example-status');
  check(await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#lp-diff-body tr')];
    const added = rows.filter((row) => row.classList.contains('lp-row-add'));
    const removed = rows.filter((row) => row.classList.contains('lp-row-del'));
    const context = rows.filter((row) => row.classList.contains('lp-row-ctx'));
    const hunks = rows.filter((row) => row.classList.contains('lp-hunk-row'));
    return added.length === 4 && removed.length === 3 && context.length === 7 && hunks.length === 1 &&
      hunks[0].textContent === '@@ -1,10 +1,11 @@' &&
      added.every((row) => row.querySelector('.lp-mark').textContent === '+Added') &&
      removed.every((row) => row.querySelector('.lp-mark').textContent === '-Removed') &&
      context.every((row) => row.querySelector('.lp-mark').textContent === 'Unchanged') &&
      rows.every((row) => row.children.length === 1 || row.children.length === 4);
  }), 'line-patch-example-rows-and-markers');
  check(await page.evaluate(() => {
    const stats = ['#lp-added', '#lp-removed', '#lp-unchanged'].map((id) => document.querySelector(id).textContent).join(',');
    const exportText = document.querySelector('#lp-export').value;
    return stats === '4,3,7' &&
      document.querySelector('#lp-table').hidden === false &&
      document.querySelector('#lp-empty').hidden === true &&
      document.querySelector('#lp-copy').disabled === false && document.querySelector('#lp-download').disabled === false &&
      exportText.startsWith('--- old\n+++ new\n@@ -1,10 +1,11 @@\n') &&
      exportText.includes(' Harbor Lights Festival — volunteer notes\n-Version 1 · Saturday crew\n+Version 2 · Saturday crew\n \n') &&
      exportText.includes('-17:45  Lock the ticket tin\n+17:55  Lock the ticket tin and key cabinet\n 18:00  Close the east gate\n+18:15  Walk the lantern path one last time\n') &&
      exportText.endsWith('\n') && !exportText.includes('\r');
  }), 'line-patch-example-summary-and-export');

  await replaceField(page, '#lp-old', 'red\nfox\nfox\nblue\n');
  await statusIs('Inputs changed. Compare to refresh.', 'line-patch-edit-invalidates');
  check(await page.evaluate(() => {
    const copy = document.querySelector('#lp-copy');
    const download = document.querySelector('#lp-download');
    return document.querySelector('#lp-table').hidden && document.querySelector('#lp-diff-body').children.length === 0 &&
      copy.disabled && download.disabled && document.querySelector('#lp-export').value === '' &&
      document.querySelector('#lp-added').textContent === '—' &&
      document.querySelector('#lp-empty').textContent === 'Results cleared because the inputs changed. Choose Compare to refresh.' &&
      document.querySelector('#lp-old').value === 'red\nfox\nfox\nblue\n';
  }), 'line-patch-edit-clears-stale-result-and-export');

  await replaceField(page, '#lp-new', 'red\nfox\nfox\nfox\nblue\n');
  check(await page.$eval('#lp-old-count', (node) => node.textContent === '4 lines · 17 characters'), 'line-patch-old-counter');
  check(await page.$eval('#lp-new-count', (node) => node.textContent === '5 lines · 21 characters'), 'line-patch-new-counter');
  await page.click('#lp-compare');
  await statusIs('Compared: 1 added, 0 removed, 4 unchanged.', 'line-patch-compare-repeated');
  check(await page.evaluate(() => {
    const added = [...document.querySelectorAll('.lp-row-add')];
    const exportText = document.querySelector('#lp-export').value;
    return added.length === 1 &&
      added[0].children[1].textContent === '' && added[0].children[2].textContent === '4' &&
      added[0].children[3].textContent === 'fox' &&
      exportText === '--- old\n+++ new\n@@ -1,4 +1,5 @@\n red\n fox\n fox\n+fox\n blue\n' &&
      document.querySelector('#lp-copy').disabled === false && document.querySelector('#lp-download').disabled === false;
  }), 'line-patch-repeated-line-insert');

  await replaceField(page, '#lp-old', 'café ☕\nnaïve\n');
  await replaceField(page, '#lp-new', 'café ☕\nnaïve 😀\n');
  await page.click('#lp-compare');
  await statusIs('Compared: 1 added, 1 removed, 1 unchanged.', 'line-patch-compare-unicode');
  check(await page.evaluate(() => {
    const removed = document.querySelector('.lp-row-del .lp-text');
    const added = document.querySelector('.lp-row-add .lp-text');
    const counts = ['#lp-old-count', '#lp-new-count'].map((id) => document.querySelector(id).textContent).join('|');
    const exportText = document.querySelector('#lp-export').value;
    return removed.textContent === 'naïve' && added.textContent === 'naïve 😀' &&
      counts === '2 lines · 13 characters|2 lines · 15 characters' &&
      exportText === '--- old\n+++ new\n@@ -1,2 +1,2 @@\n café ☕\n-naïve\n+naïve 😀\n';
  }), 'line-patch-unicode-content-and-counters');

  await replaceField(page, '#lp-old', 'alpha  \nbeta\n');
  await replaceField(page, '#lp-new', 'alpha\nbeta\n');
  await page.click('#lp-compare');
  await statusIs('Compared: 1 added, 1 removed, 1 unchanged.', 'line-patch-compare-trailing-strict');
  check(await page.$eval('#lp-export', (node) => node.value === '--- old\n+++ new\n@@ -1,2 +1,2 @@\n-alpha  \n+alpha\n beta\n'), 'line-patch-trailing-strict-export');
  await page.click('#lp-ignore-ws');
  await statusIs('Trailing whitespace setting changed. Compare to refresh.', 'line-patch-option-invalidates');
  check(await page.evaluate(() => {
    return document.querySelector('#lp-table').hidden && document.querySelector('#lp-copy').disabled &&
      document.querySelector('#lp-download').disabled && document.querySelector('#lp-export').value === '' &&
      document.querySelector('#lp-ignore-ws').checked === true;
  }), 'line-patch-option-clears-export');
  await page.click('#lp-compare');
  await statusIs('Compared: No differences; 2 unchanged.', 'line-patch-compare-trailing-ignored');
  check(await page.evaluate(() => {
    return document.querySelector('#lp-empty').hidden === false &&
      document.querySelector('#lp-empty').textContent === 'No differences between the two versions. There is nothing to export.' &&
      document.querySelector('#lp-table').hidden === true &&
      document.querySelector('#lp-diff-body').children.length === 0 &&
      document.querySelector('#lp-export').value === '' &&
      document.querySelector('#lp-copy').disabled && document.querySelector('#lp-download').disabled &&
      document.querySelector('#lp-added').textContent === '0' &&
      document.querySelector('#lp-removed').textContent === '0' &&
      document.querySelector('#lp-unchanged').textContent === '2';
  }), 'line-patch-identical-result-disables-export');
  await page.click('#lp-ignore-ws');
  await statusIs('Trailing whitespace setting changed. Compare to refresh.', 'line-patch-option-change-after-identical');
  await page.click('#lp-compare');
  await statusIs('Compared: 1 added, 1 removed, 1 unchanged.', 'line-patch-compare-trailing-strict-again');
  check(await page.$eval('#lp-export', (node) => node.value === '--- old\n+++ new\n@@ -1,2 +1,2 @@\n-alpha  \n+alpha\n beta\n'), 'line-patch-trailing-strict-export-restored');

  await page.click('#lp-clear');
  await statusIs('Cleared. Both sides are empty.', 'line-patch-clear-status');
  check(await page.evaluate(() => {
    const oldField = document.querySelector('#lp-old');
    const newField = document.querySelector('#lp-new');
    return oldField.value === '' && newField.value === '' &&
      document.querySelector('#lp-old-count').textContent === '0 lines · 0 characters' &&
      document.querySelector('#lp-new-count').textContent === '0 lines · 0 characters' &&
      document.querySelector('#lp-empty').textContent === 'Nothing compared yet. Paste two versions and choose Compare.' &&
      document.querySelector('#lp-table').hidden && document.querySelector('#lp-diff-body').children.length === 0 &&
      document.querySelector('#lp-copy').disabled && document.querySelector('#lp-download').disabled &&
      document.querySelector('#lp-export').value === '' && document.querySelector('#lp-added').textContent === '—' &&
      document.querySelector('#lp-ignore-ws').checked === false &&
      oldField.getAttribute('aria-invalid') === null && newField.getAttribute('aria-invalid') === null;
  }), 'line-patch-clear-resets-workspace');

  await replaceField(page, '#lp-new', 'first\nsecond');
  await statusIs('Paste an old and a new version, then choose Compare. Everything stays in this browser tab.', 'line-patch-edit-before-first-compare');
  await page.click('#lp-compare');
  await statusIs('Compared: 2 added, 0 removed, 0 unchanged.', 'line-patch-compare-empty-old');
  check(await page.evaluate(() => {
    const added = [...document.querySelectorAll('.lp-row-add')];
    const exportText = document.querySelector('#lp-export').value;
    return added.length === 2 && added.every((row) => row.children[1].textContent === '') &&
      added[0].children[2].textContent === '1' && added[1].children[2].textContent === '2' &&
      document.querySelector('.lp-hunk-row').textContent === '@@ -0,0 +1,2 @@' &&
      document.querySelector('#lp-new-count').textContent === '2 lines · 12 characters' &&
      exportText === '--- old\n+++ new\n@@ -0,0 +1,2 @@\n+first\n+second\n' + '\\ No newline at end of file\n';
  }), 'line-patch-empty-old-hunk-and-no-newline-marker');

  await replaceField(page, '#lp-old', '<b>bold</b>\n');
  await replaceField(page, '#lp-new', '<img src=x onerror=alert(1)>\n');
  await page.click('#lp-compare');
  await statusIs('Compared: 1 added, 1 removed, 0 unchanged.', 'line-patch-compare-markup');
  check(await page.evaluate(() => {
    const added = document.querySelector('.lp-row-add .lp-text');
    const removed = document.querySelector('.lp-row-del .lp-text');
    return document.querySelectorAll('main img, main b').length === 0 && document.querySelectorAll('main script').length === 0 &&
      added.children.length === 0 && added.textContent === '<img src=x onerror=alert(1)>' &&
      removed.children.length === 0 && removed.textContent === '<b>bold</b>' &&
      document.querySelector('#lp-export').value === '--- old\n+++ new\n@@ -1 +1 @@\n-<b>bold</b>\n+<img src=x onerror=alert(1)>\n';
  }), 'line-patch-markup-stays-literal-text');

  await replaceField(page, '#lp-old', 'one\ntwo\nthree\n');
  await replaceField(page, '#lp-new', 'one\nthree\n');
  await page.focus('#lp-old');
  await page.keyboard.down('Control');
  await page.keyboard.press('Enter');
  await page.keyboard.up('Control');
  await statusIs('Compared: 0 added, 1 removed, 2 unchanged.', 'line-patch-ctrl-enter-compare');
  check(await page.evaluate(() => {
    const oldField = document.querySelector('#lp-old');
    return oldField.value === 'one\ntwo\nthree\n' &&
      document.querySelector('#lp-export').value === '--- old\n+++ new\n@@ -1,3 +1,2 @@\n one\n-two\n three\n' &&
      document.querySelector('#lp-removed').textContent === '1';
  }), 'line-patch-ctrl-enter-keeps-text-and-updates-export');

  await setField(page, '#lp-old', 'a'.repeat(200001));
  await statusIs('Inputs changed. Compare to refresh.', 'line-patch-oversize-edit-invalidates');
  check(await page.evaluate(() => {
    const oldField = document.querySelector('#lp-old');
    const count = document.querySelector('#lp-old-count');
    return oldField.getAttribute('aria-invalid') === 'true' && count.classList.contains('is-over') &&
      count.textContent === '1 line · 200,001 characters · over limit' &&
      document.querySelector('#lp-copy').disabled && document.querySelector('#lp-download').disabled &&
      document.querySelector('#lp-table').hidden && document.querySelector('#lp-export').value === '' &&
      document.querySelector('#lp-new').getAttribute('aria-invalid') === null;
  }), 'line-patch-oversize-characters-live-bounds');
  await page.click('#lp-compare');
  await statusIs('Not compared. Old text is too long: 200,001 characters (limit 200,000).', 'line-patch-oversize-characters-rejected');
  check(await page.evaluate(() => {
    const table = document.querySelector('#lp-table');
    const copy = document.querySelector('#lp-copy');
    return document.querySelector('#lp-old').getAttribute('aria-invalid') === 'true' &&
      document.querySelector('#lp-status').dataset.state === 'error' &&
      document.querySelector('#lp-empty').hidden === false &&
      document.querySelector('#lp-empty').textContent === 'Nothing compared. Check the limits and choose Compare again.' &&
      table.hidden && copy.disabled && document.querySelector('#lp-download').disabled &&
      document.querySelector('#lp-export').value === '' && document.querySelector('#lp-added').textContent === '—';
  }), 'line-patch-oversize-characters-invalid-state');

  await setField(page, '#lp-old', 'line\n'.repeat(5001));
  await statusIs('Inputs changed. Compare to refresh.', 'line-patch-oversize-lines-edit-invalidates');
  await page.click('#lp-compare');
  await statusIs('Not compared. Old text has too many lines: 5,001 (limit 5,000).', 'line-patch-oversize-lines-rejected');
  check(await page.$eval('#lp-old-count', (node) => node.textContent === '5,001 lines · 25,005 characters · over limit'), 'line-patch-oversize-lines-counter');

  await setField(page, '#lp-new', 'b'.repeat(200001));
  await page.click('#lp-compare');
  await statusIs('Not compared. Old text has too many lines: 5,001 (limit 5,000). New text is too long: 200,001 characters (limit 200,000).', 'line-patch-oversize-mixed-sides');
  check(await page.evaluate(() => {
    return document.querySelector('#lp-old').getAttribute('aria-invalid') === 'true' &&
      document.querySelector('#lp-new').getAttribute('aria-invalid') === 'true' &&
      document.querySelector('#lp-copy').disabled && document.querySelector('#lp-export').value === '';
  }), 'line-patch-oversize-mixed-invalid-both');
  await setField(page, '#lp-old', 'a'.repeat(200001));
  await page.click('#lp-compare');
  await statusIs('Not compared. Old text is too long: 200,001 characters (limit 200,000). New text is too long: 200,001 characters (limit 200,000).', 'line-patch-oversize-both-sides');

  await replaceField(page, '#lp-old', 'one\ntwo\n');
  await replaceField(page, '#lp-new', 'one\nthree\n');
  await page.click('#lp-compare');
  await statusIs('Compared: 1 added, 1 removed, 1 unchanged.', 'line-patch-recovers-after-oversize');
  check(await page.evaluate(() => {
    const oldField = document.querySelector('#lp-old');
    const newField = document.querySelector('#lp-new');
    return oldField.value === 'one\ntwo\n' && newField.value === 'one\nthree\n' &&
      oldField.getAttribute('aria-invalid') === null && newField.getAttribute('aria-invalid') === null &&
      !document.querySelector('#lp-old-count').classList.contains('is-over') &&
      document.querySelector('#lp-old-count').textContent === '2 lines · 8 characters' &&
      document.querySelector('#lp-status').dataset.state === undefined &&
      document.querySelector('#lp-copy').disabled === false && document.querySelector('#lp-download').disabled === false &&
      document.querySelector('#lp-export').value === '--- old\n+++ new\n@@ -1,2 +1,2 @@\n one\n-two\n+three\n';
  }), 'line-patch-recovers-after-oversize');

  const diffText = '--- old\n+++ new\n@@ -1,2 +1,2 @@\n one\n-two\n+three\n';
  await page.evaluate(() => {
    window.__linePatchCopied = null;
    window.__linePatchDownloads = [];
    window.__linePatchDownloadNames = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value) => { window.__linePatchCopied = value; } },
    });
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      window.__linePatchDownloads.push(blob);
      return create(blob);
    };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function captureDownload() {
      if (this.download) {
        window.__linePatchDownloadNames.push(this.download);
        return;
      }
      return click.call(this);
    };
  });
  await page.click('#lp-copy');
  await statusIs('Unified diff copied to the clipboard.', 'line-patch-copy-status');
  check(await page.evaluate((expected) => window.__linePatchCopied === expected, diffText), 'line-patch-copy-exact-diff');
  await page.click('#lp-download');
  await statusIs('Download started: line-patch.diff.', 'line-patch-download-status');
  check(await page.evaluate(async (expected) => {
    const blob = window.__linePatchDownloads[0];
    return window.__linePatchDownloads.length === 1 &&
      window.__linePatchDownloadNames[0] === 'line-patch.diff' &&
      blob.type.startsWith('text/plain') &&
      await blob.text() === expected;
  }, diffText), 'line-patch-download-exact-diff');
}
