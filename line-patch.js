/* Line Patch — local unified line diff. Classic script: no dependencies, no network, no storage. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') api.initializeLinePatch(document, typeof window !== 'undefined' ? window : root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_CHARS = 200000;
  const MAX_LINES = 5000;
  const CONTEXT_LINES = 3;
  const NO_NEWLINE_MARKER = '\\ No newline at end of file';
  const OLD_HEADER = '--- old';
  const NEW_HEADER = '+++ new';
  const INITIAL_STATUS = 'Paste an old and a new version, then choose Compare. Everything stays in this browser tab.';
  const EMPTY_INITIAL = 'Nothing compared yet. Paste two versions and choose Compare.';
  const EMPTY_STALE = 'Results cleared because the inputs changed. Choose Compare to refresh.';
  const EMPTY_INVALID = 'Nothing compared. Check the limits and choose Compare again.';
  const EMPTY_IDENTICAL = 'No differences between the two versions. There is nothing to export.';
  const EXAMPLE_OLD = [
    'Harbor Lights Festival — volunteer notes',
    'Version 1 · Saturday crew',
    '',
    '08:00  Open the east gate',
    '08:30  Test the string lights',
    '09:00  Brief volunteers at the kiosk',
    '09:30  Brief volunteers at the kiosk',
    '12:00  Soup and bread in the boathouse',
    '17:45  Lock the ticket tin',
    '18:00  Close the east gate',
    '',
  ].join('\n');
  const EXAMPLE_NEW = [
    'Harbor Lights Festival — volunteer notes',
    'Version 2 · Saturday crew',
    '',
    '08:00  Open the east gate',
    '08:30  Test the string lights',
    '08:45  Test the back-up generator',
    '09:30  Brief volunteers at the kiosk',
    '12:00  Soup and bread in the boathouse',
    '17:55  Lock the ticket tin and key cabinet',
    '18:00  Close the east gate',
    '18:15  Walk the lantern path one last time',
    '',
  ].join('\n');
  const DIFF_NAME = 'line-patch.diff';

  function fmt(value) {
    return Number(value).toLocaleString('en-US');
  }

  // CRLF and lone CR become LF. U+2028, U+2029 and a leading BOM stay ordinary text.
  function normalizeNewlines(text) {
    return String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  }

  // POSIX-style lines: a final break ends the last line instead of adding an empty one.
  // "" is 0 lines, "\n" is one empty line, "a\nb" and "a\nb\n" are both 2 lines.
  function splitLines(text) {
    const normalized = normalizeNewlines(text);
    if (normalized === '') return { lines: [], trailingNewline: false };
    const trailingNewline = normalized.endsWith('\n');
    const body = trailingNewline ? normalized.slice(0, -1) : normalized;
    return { lines: body.split('\n'), trailingNewline };
  }

  function countCharacters(text) {
    let count = 0;
    for (const character of String(text == null ? '' : text)) count += 1;
    return count;
  }

  // Limits apply to normalized text per side: characters count Unicode code points,
  // lines follow splitLines. Both the 200,000-character and 5,000-line caps must hold.
  function validateInputs(oldText, newText) {
    const errors = [];
    for (const [label, text] of [['Old', oldText], ['New', newText]]) {
      if (typeof text !== 'string') {
        errors.push(`${label} text must be a string.`);
        continue;
      }
      const normalized = normalizeNewlines(text);
      const characters = countCharacters(normalized);
      if (characters > MAX_CHARS) errors.push(`${label} text is too long: ${fmt(characters)} characters (limit ${fmt(MAX_CHARS)}).`);
      const lineCount = splitLines(normalized).lines.length;
      if (lineCount > MAX_LINES) errors.push(`${label} text has too many lines: ${fmt(lineCount)} (limit ${fmt(MAX_LINES)}).`);
    }
    return errors;
  }

  function comparisonKey(line, missingFinalNewline, ignoreTrailingWhitespace) {
    const text = ignoreTrailingWhitespace ? line.replace(/[ \t]+$/, '') : line;
    // A terminated line keeps a closing LF in its key; an unterminated final line does not.
    // Line text never contains LF, so these keys cannot collide and a missing final newline
    // is reported as a change of that last line.
    return missingFinalNewline ? text : `${text}\n`;
  }

  // Hirschberg's linear-space LCS: forward row for a[0..middle), backward row for a[middle..n).
  function lcsForwardRow(a, b) {
    const width = b.length;
    let previous = new Uint16Array(width + 1);
    let current = new Uint16Array(width + 1);
    for (let i = 0; i < a.length; i += 1) {
      const item = a[i];
      for (let j = 1; j <= width; j += 1) {
        if (item === b[j - 1]) current[j] = previous[j - 1] + 1;
        else current[j] = previous[j] >= current[j - 1] ? previous[j] : current[j - 1];
      }
      const swap = previous;
      previous = current;
      current = swap;
    }
    return previous;
  }

  function lcsBackwardRow(a, b) {
    const width = b.length;
    let previous = new Uint16Array(width + 1);
    let current = new Uint16Array(width + 1);
    for (let i = a.length - 1; i >= 0; i -= 1) {
      const item = a[i];
      for (let j = width - 1; j >= 0; j -= 1) {
        if (item === b[j]) current[j] = previous[j + 1] + 1;
        else current[j] = previous[j] >= current[j + 1] ? previous[j] : current[j + 1];
      }
      const swap = previous;
      previous = current;
      current = swap;
    }
    return previous;
  }

  // Appends [oldIndex, newIndex] pairs relative to the supplied offsets, in ascending order.
  // A common prefix and suffix are matched first (always safe for an LCS), then the
  // remaining middle is split by Hirschberg's method. The first maximizing split is
  // chosen, so repeated lines give a deterministic match.
  function lcsMatches(a, b, aOffset, bOffset, output) {
    let startA = 0;
    let startB = 0;
    let endA = a.length;
    let endB = b.length;
    while (startA < endA && startB < endB && a[startA] === b[startB]) {
      output.push([aOffset + startA, bOffset + startB]);
      startA += 1;
      startB += 1;
    }
    const trailing = [];
    while (endA > startA && endB > startB && a[endA - 1] === b[endB - 1]) {
      endA -= 1;
      endB -= 1;
      trailing.push([aOffset + endA, bOffset + endB]);
    }
    const n = endA - startA;
    const m = endB - startB;
    if (n > 0 && m > 0) {
      const leftA = a.slice(startA, endA);
      const leftB = b.slice(startB, endB);
      if (n === 1) {
        for (let j = 0; j < m; j += 1) {
          if (leftA[0] === leftB[j]) {
            output.push([aOffset + startA, bOffset + startB + j]);
            break;
          }
        }
      } else {
        const middle = n >> 1;
        const left = lcsForwardRow(leftA.slice(0, middle), leftB);
        const right = lcsBackwardRow(leftA.slice(middle), leftB);
        let bestScore = -1;
        let bestSplit = 0;
        for (let j = 0; j <= m; j += 1) {
          const score = left[j] + right[j];
          if (score > bestScore) {
            bestScore = score;
            bestSplit = j;
          }
        }
        lcsMatches(leftA.slice(0, middle), leftB.slice(0, bestSplit), aOffset + startA, bOffset + startB, output);
        lcsMatches(leftA.slice(middle), leftB.slice(bestSplit), aOffset + startA + middle, bOffset + startB + bestSplit, output);
      }
    }
    for (let i = trailing.length - 1; i >= 0; i -= 1) output.push(trailing[i]);
  }

  // Deterministic minimal line diff. Change blocks list deletions before insertions.
  // Equal lines use the new side's text, which is what ignore-trailing-whitespace context shows.
  // options: { ignoreTrailingWhitespace = false, oldTrailingNewline = true, newTrailingNewline = true }.
  // A missing final newline is significant; it prevents the last line from matching a terminated one.
  function diffLines(oldLines, newLines, options) {
    const ignoreTrailingWhitespace = Boolean(options && options.ignoreTrailingWhitespace);
    const oldTrailingNewline = !options || options.oldTrailingNewline !== false;
    const newTrailingNewline = !options || options.newTrailingNewline !== false;
    const oldKeys = oldLines.map((line, index) => comparisonKey(line, index === oldLines.length - 1 && !oldTrailingNewline, ignoreTrailingWhitespace));
    const newKeys = newLines.map((line, index) => comparisonKey(line, index === newLines.length - 1 && !newTrailingNewline, ignoreTrailingWhitespace));
    let prefix = 0;
    while (prefix < oldKeys.length && prefix < newKeys.length && oldKeys[prefix] === newKeys[prefix]) prefix += 1;
    let suffix = 0;
    while (
      suffix < oldKeys.length - prefix &&
      suffix < newKeys.length - prefix &&
      oldKeys[oldKeys.length - 1 - suffix] === newKeys[newKeys.length - 1 - suffix]
    ) suffix += 1;
    const oldMiddle = oldKeys.slice(prefix, oldKeys.length - suffix);
    const newMiddle = newKeys.slice(prefix, newKeys.length - suffix);
    const matches = [];
    if (oldMiddle.length && newMiddle.length) {
      // No shared key means no common line: the minimal diff is every old line removed,
      // then every new line added. Skipping the DP keeps fully rewritten files fast.
      const oldKeysSet = new Set(oldMiddle);
      if (newMiddle.some((key) => oldKeysSet.has(key))) lcsMatches(oldMiddle, newMiddle, 0, 0, matches);
    }
    const ops = [];
    const equalAt = (oldIndex, newIndex) => ops.push({ type: 'equal', text: newLines[newIndex], oldNo: oldIndex + 1, newNo: newIndex + 1 });
    const removedAt = (oldIndex) => ops.push({ type: 'del', text: oldLines[oldIndex], oldNo: oldIndex + 1, newNo: null });
    const addedAt = (newIndex) => ops.push({ type: 'ins', text: newLines[newIndex], oldNo: null, newNo: newIndex + 1 });
    for (let i = 0; i < prefix; i += 1) equalAt(i, i);
    let oldCursor = 0;
    let newCursor = 0;
    for (const [matchOld, matchNew] of matches) {
      while (oldCursor < matchOld) {
        removedAt(prefix + oldCursor);
        oldCursor += 1;
      }
      while (newCursor < matchNew) {
        addedAt(prefix + newCursor);
        newCursor += 1;
      }
      equalAt(prefix + oldCursor, prefix + newCursor);
      oldCursor += 1;
      newCursor += 1;
    }
    while (oldCursor < oldMiddle.length) {
      removedAt(prefix + oldCursor);
      oldCursor += 1;
    }
    while (newCursor < newMiddle.length) {
      addedAt(prefix + newCursor);
      newCursor += 1;
    }
    for (let s = 0; s < suffix; s += 1) equalAt(oldLines.length - suffix + s, newLines.length - suffix + s);
    return ops;
  }

  function rangeText(start, count) {
    return count === 1 ? String(start) : `${start},${count}`;
  }

  function numberBefore(ops, index, property) {
    for (let i = index - 1; i >= 0; i -= 1) {
      if (ops[i][property] !== null) return ops[i][property];
    }
    return 0;
  }

  // Unified-diff hunks with the given context (3 by default). Neighbouring hunks merge
  // when the unchanged gap is at most twice the context (6 lines by default).
  function buildHunks(ops, context = CONTEXT_LINES) {
    if (!Array.isArray(ops) || ops.length === 0) return [];
    const step = Number.isInteger(context) && context >= 0 ? context : CONTEXT_LINES;
    const ranges = [];
    for (let index = 0; index < ops.length; index += 1) {
      if (ops[index].type === 'equal') continue;
      const start = Math.max(0, index - step);
      const end = Math.min(ops.length - 1, index + step);
      const last = ranges[ranges.length - 1];
      if (last && start <= last.end + 1) {
        if (end > last.end) last.end = end;
      } else {
        ranges.push({ start, end });
      }
    }
    return ranges.map(({ start, end }) => {
      const rows = ops.slice(start, end + 1);
      let oldStart = null;
      let newStart = null;
      let oldCount = 0;
      let newCount = 0;
      for (const op of rows) {
        if (op.type !== 'ins') {
          oldCount += 1;
          if (oldStart === null) oldStart = op.oldNo;
        }
        if (op.type !== 'del') {
          newCount += 1;
          if (newStart === null) newStart = op.newNo;
        }
      }
      if (oldStart === null) oldStart = numberBefore(ops, start, 'oldNo');
      if (newStart === null) newStart = numberBefore(ops, start, 'newNo');
      return {
        oldStart,
        oldCount,
        newStart,
        newCount,
        header: `@@ -${rangeText(oldStart, oldCount)} +${rangeText(newStart, newCount)} @@`,
        rows,
      };
    });
  }

  // File headers are "--- old" / "+++ new". Count 1 omits ",1"; count 0 keeps ",0" with the
  // preceding line number (or 0 for an empty or start-of-file side), as patch(1) expects.
  function renderUnifiedDiff(hunks, oldLineCount, newLineCount, oldTrailingNewline, newTrailingNewline) {
    if (!hunks.length) return '';
    const output = [OLD_HEADER, NEW_HEADER];
    for (const hunk of hunks) {
      output.push(hunk.header);
      for (const op of hunk.rows) {
        const marker = op.type === 'ins' ? '+' : op.type === 'del' ? '-' : ' ';
        output.push(marker + op.text);
        const missingOld = op.oldNo !== null && op.oldNo === oldLineCount && !oldTrailingNewline;
        const missingNew = op.newNo !== null && op.newNo === newLineCount && !newTrailingNewline;
        if (missingOld || missingNew) output.push(NO_NEWLINE_MARKER);
      }
    }
    return output.join('\n') + '\n';
  }

  function formatUnifiedDiff(ops, oldLineCount, newLineCount, oldTrailingNewline, newTrailingNewline, context = CONTEXT_LINES) {
    return renderUnifiedDiff(buildHunks(ops, context), oldLineCount, newLineCount, oldTrailingNewline, newTrailingNewline);
  }

  // Bounded entry point used by the page and tests. Identical texts are valid with changed: false.
  function compareTexts(oldText, newText, options) {
    const ignoreTrailingWhitespace = Boolean(options && options.ignoreTrailingWhitespace);
    const errors = validateInputs(oldText, newText);
    if (errors.length) return { ok: false, errors };
    const oldSplit = splitLines(oldText);
    const newSplit = splitLines(newText);
    const oldLineCount = oldSplit.lines.length;
    const newLineCount = newSplit.lines.length;
    const ops = diffLines(oldSplit.lines, newSplit.lines, {
      ignoreTrailingWhitespace,
      oldTrailingNewline: oldSplit.trailingNewline,
      newTrailingNewline: newSplit.trailingNewline,
    });
    const summary = { added: 0, removed: 0, unchanged: 0 };
    for (const op of ops) {
      if (op.type === 'ins') summary.added += 1;
      else if (op.type === 'del') summary.removed += 1;
      else summary.unchanged += 1;
    }
    const changed = summary.added > 0 || summary.removed > 0;
    const hunks = buildHunks(ops);
    const unified = changed ? renderUnifiedDiff(hunks, oldLineCount, newLineCount, oldSplit.trailingNewline, newSplit.trailingNewline) : '';
    return {
      ok: true,
      errors: [],
      ignoreTrailingWhitespace,
      summary,
      changed,
      hunks,
      ops,
      unified,
      oldLineCount,
      newLineCount,
      oldTrailingNewline: oldSplit.trailingNewline,
      newTrailingNewline: newSplit.trailingNewline,
    };
  }

  function initializeLinePatch(doc, win) {
    const byId = (id) => doc.getElementById(id);
    const form = byId('lp-form');
    if (!form) return;
    const oldInput = byId('lp-old');
    const newInput = byId('lp-new');
    const oldCount = byId('lp-old-count');
    const newCount = byId('lp-new-count');
    const ignoreInput = byId('lp-ignore-ws');
    const exampleButton = byId('lp-example');
    const clearButton = byId('lp-clear');
    const status = byId('lp-status');
    const addedStat = byId('lp-added');
    const removedStat = byId('lp-removed');
    const unchangedStat = byId('lp-unchanged');
    const emptyNote = byId('lp-empty');
    const table = byId('lp-table');
    const diffBody = byId('lp-diff-body');
    const exportBox = byId('lp-export');
    const copyButton = byId('lp-copy');
    const downloadButton = byId('lp-download');
    let current = null;
    let hasRun = false;

    function measure(input) {
      const normalized = normalizeNewlines(input.value);
      return { characters: countCharacters(normalized), lines: splitLines(normalized).lines.length };
    }

    function refreshBounds(input, counter) {
      const info = measure(input);
      const over = info.characters > MAX_CHARS || info.lines > MAX_LINES;
      const lineWord = info.lines === 1 ? 'line' : 'lines';
      const characterWord = info.characters === 1 ? 'character' : 'characters';
      counter.textContent = `${fmt(info.lines)} ${lineWord} · ${fmt(info.characters)} ${characterWord}${over ? ' · over limit' : ''}`;
      counter.classList.toggle('is-over', over);
      if (over) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
      return over;
    }

    function setStatus(message, state) {
      status.textContent = message;
      if (state) status.dataset.state = state;
      else status.removeAttribute('data-state');
    }

    function setExportsEnabled(enabled) {
      copyButton.disabled = !enabled;
      downloadButton.disabled = !enabled;
    }

    function clearView(message, emptyText, state) {
      current = null;
      setExportsEnabled(false);
      exportBox.value = '';
      diffBody.replaceChildren();
      table.hidden = true;
      emptyNote.textContent = emptyText;
      emptyNote.hidden = false;
      addedStat.textContent = '—';
      removedStat.textContent = '—';
      unchangedStat.textContent = '—';
      setStatus(message, state);
    }

    function renderRow(op) {
      const kind = op.type === 'ins' ? 'add' : op.type === 'del' ? 'del' : 'ctx';
      const row = doc.createElement('tr');
      row.className = `lp-row lp-row-${kind}`;
      const mark = doc.createElement('th');
      mark.className = 'lp-mark';
      mark.setAttribute('scope', 'row');
      if (kind !== 'ctx') {
        const symbol = doc.createElement('span');
        symbol.setAttribute('aria-hidden', 'true');
        symbol.textContent = kind === 'add' ? '+' : '-';
        mark.append(symbol);
      }
      const spoken = doc.createElement('span');
      spoken.className = 'sr-only';
      spoken.textContent = kind === 'add' ? 'Added' : kind === 'del' ? 'Removed' : 'Unchanged';
      mark.append(spoken);
      const oldCell = doc.createElement('td');
      oldCell.className = 'lp-num';
      oldCell.textContent = op.oldNo === null ? '' : String(op.oldNo);
      const newCell = doc.createElement('td');
      newCell.className = 'lp-num';
      newCell.textContent = op.newNo === null ? '' : String(op.newNo);
      const textCell = doc.createElement('td');
      textCell.className = 'lp-text';
      textCell.textContent = op.text;
      row.append(mark, oldCell, newCell, textCell);
      return row;
    }

    function renderResult(result) {
      addedStat.textContent = fmt(result.summary.added);
      removedStat.textContent = fmt(result.summary.removed);
      unchangedStat.textContent = fmt(result.summary.unchanged);
      current = result;
      if (!result.changed) {
        diffBody.replaceChildren();
        table.hidden = true;
        emptyNote.textContent = EMPTY_IDENTICAL;
        emptyNote.hidden = false;
        exportBox.value = '';
        setExportsEnabled(false);
        return;
      }
      const fragment = doc.createDocumentFragment();
      for (const hunk of result.hunks) {
        const hunkRow = doc.createElement('tr');
        hunkRow.className = 'lp-hunk-row';
        const heading = doc.createElement('th');
        heading.colSpan = 4;
        heading.setAttribute('scope', 'colgroup');
        heading.textContent = hunk.header;
        hunkRow.append(heading);
        fragment.append(hunkRow);
        for (const op of hunk.rows) fragment.append(renderRow(op));
      }
      diffBody.replaceChildren(fragment);
      table.hidden = false;
      emptyNote.textContent = '';
      emptyNote.hidden = true;
      exportBox.value = result.unified;
      setExportsEnabled(true);
    }

    function summarySentence(result) {
      if (!result.changed) return `No differences; ${fmt(result.summary.unchanged)} unchanged.`;
      return `${fmt(result.summary.added)} added, ${fmt(result.summary.removed)} removed, ${fmt(result.summary.unchanged)} unchanged.`;
    }

    function runCompare(source) {
      hasRun = true;
      refreshBounds(oldInput, oldCount);
      refreshBounds(newInput, newCount);
      const result = compareTexts(oldInput.value, newInput.value, { ignoreTrailingWhitespace: ignoreInput.checked });
      if (!result.ok) {
        if (result.errors.some((message) => message.startsWith('Old'))) oldInput.setAttribute('aria-invalid', 'true');
        if (result.errors.some((message) => message.startsWith('New'))) newInput.setAttribute('aria-invalid', 'true');
        clearView(`Not compared. ${result.errors.join(' ')}`, EMPTY_INVALID, 'error');
        return;
      }
      renderResult(result);
      setStatus(`${source === 'example' ? 'Example loaded: ' : 'Compared: '}${summarySentence(result)}`);
    }

    function handleEdit() {
      refreshBounds(oldInput, oldCount);
      refreshBounds(newInput, newCount);
      if (hasRun) clearView('Inputs changed. Compare to refresh.', EMPTY_STALE);
      else if (status.textContent !== INITIAL_STATUS) setStatus(INITIAL_STATUS);
    }

    function loadExample() {
      oldInput.value = EXAMPLE_OLD;
      newInput.value = EXAMPLE_NEW;
      runCompare('example');
    }

    function clearAll() {
      oldInput.value = '';
      newInput.value = '';
      hasRun = false;
      refreshBounds(oldInput, oldCount);
      refreshBounds(newInput, newCount);
      clearView('Cleared. Both sides are empty.', EMPTY_INITIAL);
    }

    async function copyUnified() {
      if (!current || !current.changed || !current.unified) return;
      const text = current.unified;
      try {
        if (!win.navigator || !win.navigator.clipboard || typeof win.navigator.clipboard.writeText !== 'function') throw new Error('Clipboard unavailable');
        await win.navigator.clipboard.writeText(text);
        if (current && current.unified === text) setStatus('Unified diff copied to the clipboard.');
      } catch (error) {
        if (!current || current.unified !== text) return;
        exportBox.focus();
        if (typeof exportBox.select === 'function') exportBox.select();
        setStatus('Copy is unavailable in this browser. The diff is selected for manual copying.');
      }
    }

    function downloadUnified() {
      if (!current || !current.changed || !current.unified) return;
      const blob = new Blob([current.unified], { type: 'text/plain;charset=utf-8' });
      const url = win.URL.createObjectURL(blob);
      const link = doc.createElement('a');
      link.href = url;
      link.download = DIFF_NAME;
      link.rel = 'noopener';
      doc.body.append(link);
      link.click();
      link.remove();
      win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
      setStatus(`Download started: ${DIFF_NAME}.`);
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      runCompare('compare');
    });
    oldInput.addEventListener('input', handleEdit);
    newInput.addEventListener('input', handleEdit);
    ignoreInput.addEventListener('change', () => {
      if (hasRun) clearView('Trailing whitespace setting changed. Compare to refresh.', EMPTY_STALE);
    });
    const shortcut = (event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        runCompare('compare');
      }
    };
    oldInput.addEventListener('keydown', shortcut);
    newInput.addEventListener('keydown', shortcut);
    exampleButton.addEventListener('click', loadExample);
    clearButton.addEventListener('click', clearAll);
    copyButton.addEventListener('click', () => { copyUnified(); });
    downloadButton.addEventListener('click', downloadUnified);

    refreshBounds(oldInput, oldCount);
    refreshBounds(newInput, newCount);
    clearView(INITIAL_STATUS, EMPTY_INITIAL);
  }

  return {
    MAX_CHARS,
    MAX_LINES,
    CONTEXT_LINES,
    OLD_HEADER,
    NEW_HEADER,
    NO_NEWLINE_MARKER,
    EXAMPLE_OLD,
    EXAMPLE_NEW,
    INITIAL_STATUS,
    normalizeNewlines,
    splitLines,
    countCharacters,
    validateInputs,
    diffLines,
    buildHunks,
    renderUnifiedDiff,
    formatUnifiedDiff,
    compareTexts,
    initializeLinePatch,
  };
});
