(function () {
  'use strict';
  const LIMIT = 200000;
  function compareCodePoints(left, right) {
    const a = Array.from(left, (letter) => letter.codePointAt(0));
    const b = Array.from(right, (letter) => letter.codePointAt(0));
    for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
      if (a[index] !== b[index]) return a[index] - b[index];
    }
    return a.length - b.length;
  }
  function transform(text, options = {}) {
    if (typeof text !== 'string' || text.length > LIMIT) throw new Error('Use at most 200,000 UTF-16 code units.');
    let lines = text === '' ? [] : text.replace(/\r\n?/g, '\n').split('\n');
    if (lines.length > 20000) throw new Error('Use at most 20,000 lines.');
    if (options.trim) lines = lines.map((line) => line.trim());
    if (options.case === 'lower') lines = lines.map((line) => line.toLowerCase());
    else if (options.case === 'upper') lines = lines.map((line) => line.toUpperCase());
    if (options.blank) lines = lines.filter((line) => line.trim() !== '');
    const before = lines.length;
    if (options.unique) lines = [...new Set(lines)];
    const removed = before - lines.length;
    if (options.sort) lines.sort(compareCodePoints);
    let result = lines;
    if (options.format === 'bullet') result = lines.map((line) => `- ${line}`);
    else if (options.format === 'numbered') result = lines.map((line, index) => `${index + 1}. ${line}`);
    return { text: result.join('\n'), lines: lines.length, removed };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { transform, LIMIT };
  if (typeof document === 'undefined') return;
  const get = (id) => document.getElementById(id);
  let result = null;
  let revision = 0;
  function update() {
    revision += 1;
    try {
      result = transform(get('text-source').value, { trim: get('trim-lines').checked, blank: get('drop-blank').checked, unique: get('unique-lines').checked, sort: get('sort-lines').checked, case: get('letter-case').value, format: get('output-format').value });
      get('text-result').value = result.text;
      get('text-status').textContent = `${result.lines} output lines. ${result.removed} duplicate lines removed. ${[...result.text].length} Unicode code points.`;
      get('download-text').disabled = !result.text;
      get('copy-text').disabled = !result.text;
    } catch (error) {
      result = null;
      get('text-result').value = '';
      get('text-status').textContent = error.message;
      get('download-text').disabled = true;
      get('copy-text').disabled = true;
    }
  }
  get('text-controls').addEventListener('input', update);
  get('text-source').addEventListener('input', update);
  get('load-text-example').addEventListener('click', () => { get('text-source').value = '  Harbor\nField notes\n\nHarbor\nSmall signals  \nField notes'; update(); });
  get('clear-text').addEventListener('click', () => { get('text-source').value = ''; update(); get('text-source').focus(); });
  get('copy-text').addEventListener('click', async () => {
    if (!result?.text) return;
    const before = revision;
    try { await navigator.clipboard.writeText(result.text); if (revision === before) get('text-status').textContent = 'Copied output.'; }
    catch { if (revision === before) get('text-status').textContent = 'Copy is unavailable here. Select the output or download it.'; }
  });
  get('download-text').addEventListener('click', () => {
    if (!result?.text) return;
    const url = URL.createObjectURL(new Blob([result.text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = get('output-format').value === 'plain' ? 'clean-lines.txt' : 'clean-lines.md';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    get('text-status').textContent = 'Output download started.';
  });
  update();
})();
