(function (root) {
  'use strict';

  const LIMITS = Object.freeze({ maxInputBytes: 512000, maxRows: 2000, maxColumns: 100, maxCells: 10000, maxPreviewRows: 100 });

  class TablecraftError extends Error {
    constructor(message, code, details = {}) {
      super(message);
      this.name = 'TablecraftError';
      this.code = code;
      Object.assign(this, details);
    }
  }

  function byteLength(value) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value).length;
    return unescape(encodeURIComponent(value)).length;
  }

  function delimiterValue(value) {
    const delimiter = value === 'tab' ? '\t' : value;
    if (typeof delimiter !== 'string' || delimiter.length !== 1 || delimiter === '"' || delimiter === '\r' || delimiter === '\n') {
      throw new TablecraftError('Choose one valid delimiter character.', 'INVALID_DELIMITER');
    }
    return delimiter;
  }

  function parseDelimited(source, options = {}) {
    const text = String(source ?? '');
    const maxInputBytes = options.maxInputBytes ?? LIMITS.maxInputBytes;
    const maxRows = options.maxRows ?? LIMITS.maxRows;
    const maxColumns = options.maxColumns ?? LIMITS.maxColumns;
    const maxCells = options.maxCells ?? LIMITS.maxCells;
    if (byteLength(text) > maxInputBytes) throw new TablecraftError('Input is too large. Keep it under 500 KB.', 'INPUT_TOO_LARGE');
    const delimiter = delimiterValue(options.delimiter ?? ',');
    const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    if (!input.length) throw new TablecraftError('Add at least one row of table data.', 'EMPTY_INPUT');

    const rows = [];
    let row = [];
    let field = [];
    let inQuotes = false;
    let afterQuote = false;
    let fieldStarted = false;
    let rowHasContent = false;
    let rowNumber = 1;
    let columnNumber = 1;
    let quoteRow = 1;
    let quoteColumn = 1;
    let expectedWidth = null;
    let totalCells = 0;

    const location = () => `row ${rowNumber}, column ${columnNumber}`;
    const fail = (message, code, details = {}) => { throw new TablecraftError(message, code, { row: rowNumber, column: columnNumber, ...details }); };

    function pushField() {
      row.push(field.join(''));
      field = [];
      fieldStarted = false;
      afterQuote = false;
      columnNumber += 1;
    }

    function finishRow() {
      if (fieldStarted || afterQuote || row.length > 0 || rowHasContent) pushField();
      if (!row.length) {
        rowHasContent = false;
        return;
      }
      if (row.length > maxColumns) fail(`Row ${rowNumber} has more than ${maxColumns} columns.`, 'TOO_MANY_COLUMNS', { width: row.length });
      if (expectedWidth === null) expectedWidth = row.length;
      if (row.length !== expectedWidth) {
        fail(`Row ${rowNumber} has ${row.length} cells; expected ${expectedWidth}.`, 'INCONSISTENT_WIDTH', { width: row.length, expectedWidth });
      }
      if (rows.length >= maxRows) fail(`The table has more than ${maxRows.toLocaleString()} rows.`, 'TOO_MANY_ROWS');
      totalCells += row.length;
      if (totalCells > maxCells) fail(`The table has more than ${maxCells.toLocaleString()} cells.`, 'TOO_MANY_CELLS');
      rows.push(row);
      row = [];
      rowHasContent = false;
      rowNumber += 1;
      columnNumber = 1;
    }

    for (let index = 0; index < input.length; index += 1) {
      const character = input[index];
      if (inQuotes) {
        if (character === '"') {
          if (input[index + 1] === '"') {
            field.push('"');
            index += 1;
          } else {
            inQuotes = false;
            afterQuote = true;
          }
        } else if (character === '\r' || character === '\n') {
          field.push('\n');
          if (character === '\r' && input[index + 1] === '\n') index += 1;
        } else field.push(character);
        continue;
      }

      if (afterQuote) {
        if (character === delimiter) pushField();
        else if (character === '\r' || character === '\n') {
          finishRow();
          if (character === '\r' && input[index + 1] === '\n') index += 1;
        } else if (character === ' ' || character === '\t') field.push(character);
        else fail(`Unexpected characters after a closing quote at ${location()}.`, 'MALFORMED_QUOTE');
        continue;
      }

      if (character === '"') {
        if (fieldStarted) fail(`Unexpected quote at ${location()}.`, 'MALFORMED_QUOTE');
        inQuotes = true;
        fieldStarted = true;
        rowHasContent = true;
        quoteRow = rowNumber;
        quoteColumn = columnNumber;
      } else if (character === delimiter) {
        pushField();
        rowHasContent = true;
      } else if (character === '\r' || character === '\n') {
        finishRow();
        if (character === '\r' && input[index + 1] === '\n') index += 1;
      } else {
        field.push(character);
        fieldStarted = true;
        rowHasContent = true;
      }
    }

    if (inQuotes) throw new TablecraftError(`Unclosed quote at row ${quoteRow}, column ${quoteColumn}.`, 'UNCLOSED_QUOTE', { row: quoteRow, column: quoteColumn });
    finishRow();
    if (!rows.length) throw new TablecraftError('Add at least one row of table data.', 'EMPTY_INPUT');
    return rows;
  }

  function transformRows(rows, options = {}) {
    if (!Array.isArray(rows)) throw new TablecraftError('Rows must be an array.', 'INVALID_ROWS');
    const trimCells = options.trimCells !== false;
    const dedupeRows = options.dedupeRows === true;
    const prepared = rows.map((row) => {
      if (!Array.isArray(row)) throw new TablecraftError('Each row must be an array.', 'INVALID_ROWS');
      return row.map((cell) => {
        const value = String(cell ?? '');
        return trimCells ? value.trim() : value;
      });
    });
    if (!dedupeRows) return { rows: prepared, duplicateCount: 0 };
    const seen = new Set();
    const unique = [];
    let duplicateCount = 0;
    prepared.forEach((row) => {
      const key = JSON.stringify(row);
      if (seen.has(key)) duplicateCount += 1;
      else { seen.add(key); unique.push(row); }
    });
    return { rows: unique, duplicateCount };
  }

  function trimRows(rows) { return transformRows(rows, { trimCells: true }).rows; }
  function deduplicateRows(rows) { return transformRows(rows, { trimCells: false, dedupeRows: true }).rows; }

  function assertRectangular(rows) {
    if (!Array.isArray(rows)) throw new TablecraftError('Rows must be an array.', 'INVALID_ROWS');
    if (!rows.length) return 0;
    const width = Array.isArray(rows[0]) ? rows[0].length : -1;
    if (width < 0) throw new TablecraftError('Each row must be an array.', 'INVALID_ROWS');
    rows.forEach((row, index) => {
      if (!Array.isArray(row)) throw new TablecraftError('Each row must be an array.', 'INVALID_ROWS');
      if (row.length !== width) throw new TablecraftError(`Row ${index + 1} has ${row.length} cells; expected ${width}.`, 'INCONSISTENT_WIDTH');
    });
    return width;
  }

  function isFormulaCell(value) { return /^\s*[=+\-@]/.test(String(value ?? '')); }
  function protectFormulaCell(value) { const text = String(value ?? ''); return isFormulaCell(text) ? `'${text}` : text; }

  function toCsv(rows, options = {}) {
    const delimiter = delimiterValue(options.delimiter ?? ',');
    assertRectangular(rows);
    const protectFormulas = options.protectFormulas !== false;
    const encode = (value) => {
      let text = protectFormulas ? protectFormulaCell(value) : String(value ?? '');
      if (text.includes('"')) text = text.replaceAll('"', '""');
      if (text.includes(delimiter) || /[\r\n"]/.test(text) || /^\s|\s$/.test(text)) text = `"${text}"`;
      return text;
    };
    return rows.map((row) => row.map(encode).join(delimiter)).join('\r\n') + (rows.length ? '\r\n' : '');
  }

  function toJson(rows) { assertRectangular(rows); return JSON.stringify(rows, null, 2); }

  const api = Object.freeze({
    LIMITS,
    TablecraftError,
    byteLength,
    parseDelimited,
    parseTable: parseDelimited,
    transformRows,
    prepareRows: transformRows,
    trimRows,
    deduplicateRows,
    isFormulaCell,
    protectFormulaCell,
    toCsv,
    formatCsv: toCsv,
    toJson,
    formatJson: toJson
  });

  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Tablecraft = api;

  function boot() {
    if (typeof document === 'undefined' || !document.querySelector('#input-data')) return;
    const input = document.querySelector('#input-data');
    const delimiterSelect = document.querySelector('#delimiter');
    const customDelimiter = document.querySelector('#custom-delimiter');
    const customWrap = document.querySelector('#custom-delimiter-wrap');
    const trimCheckbox = document.querySelector('#trim-cells');
    const dedupeCheckbox = document.querySelector('#dedupe-rows');
    const protectCheckbox = document.querySelector('#protect-formulas');
    const fileInput = document.querySelector('#file-input');
    const status = document.querySelector('#table-status');
    const table = document.querySelector('#preview-table');
    const csvOutput = document.querySelector('#csv-output');
    const jsonOutput = document.querySelector('#json-output');
    const downloadCsv = document.querySelector('#download-csv');
    const downloadJson = document.querySelector('#download-json');
    const rowCount = document.querySelector('#row-count');
    const columnCount = document.querySelector('#column-count');
    const cellCount = document.querySelector('#cell-count');
    const previewNote = document.querySelector('#preview-note');
    const duplicateNote = document.querySelector('#duplicate-note');
    let lastValid = null;

    const setStatus = (message, kind = '') => {
      status.textContent = message;
      status.dataset.state = kind;
      input.setAttribute('aria-invalid', kind === 'error' ? 'true' : 'false');
    };
    const chosenDelimiter = () => delimiterSelect.value === 'custom' ? customDelimiter.value : delimiterSelect.value;
    const setExportsEnabled = (enabled) => { downloadCsv.disabled = !enabled; downloadJson.disabled = !enabled; };

    function clearTable() {
      const head = table.querySelector('thead tr');
      const body = table.querySelector('tbody');
      head.textContent = '';
      const heading = document.createElement('th');
      heading.scope = 'col';
      heading.textContent = 'Row';
      head.append(heading);
      body.textContent = '';
      const empty = document.createElement('tr');
      const cell = document.createElement('td');
      cell.className = 'empty-cell';
      cell.colSpan = 2;
      cell.textContent = 'Paste data to see the table.';
      empty.append(cell);
      body.append(empty);
    }

    function renderTable(rows) {
      const head = table.querySelector('thead tr');
      const body = table.querySelector('tbody');
      head.textContent = '';
      const rowHead = document.createElement('th');
      rowHead.scope = 'col';
      rowHead.textContent = 'Row';
      head.append(rowHead);
      rows[0].forEach((_, index) => {
        const heading = document.createElement('th');
        heading.scope = 'col';
        heading.textContent = `Column ${index + 1}`;
        head.append(heading);
      });
      body.textContent = '';
      rows.slice(0, LIMITS.maxPreviewRows).forEach((row, rowIndex) => {
        const line = document.createElement('tr');
        const number = document.createElement('th');
        number.scope = 'row';
        number.textContent = String(rowIndex + 1);
        line.append(number);
        row.forEach((value) => {
          const cell = document.createElement('td');
          cell.textContent = value;
          line.append(cell);
        });
        body.append(line);
      });
    }

    function renderValid(result, delimiter) {
      const rows = result.rows;
      const width = rows[0]?.length ?? 0;
      const csv = toCsv(rows, { delimiter, protectFormulas: protectCheckbox.checked });
      const json = toJson(rows);
      lastValid = { rows, csv, json };
      renderTable(rows);
      rowCount.textContent = String(rows.length);
      columnCount.textContent = String(width);
      cellCount.textContent = String(rows.length * width);
      csvOutput.value = csv;
      jsonOutput.value = json;
      duplicateNote.textContent = result.duplicateCount ? `${result.duplicateCount} duplicate row${result.duplicateCount === 1 ? '' : 's'} removed` : 'No rows removed';
      previewNote.textContent = rows.length > LIMITS.maxPreviewRows ? `Showing the first ${LIMITS.maxPreviewRows} of ${rows.length} rows.` : `Showing all ${rows.length} rows.`;
      setExportsEnabled(true);
    }

    let importRevision = 0;
    function process() {
      importRevision += 1;
      const raw = input.value;
      if (!raw) {
        lastValid = null;
        csvOutput.value = '';
        jsonOutput.value = '';
        rowCount.textContent = '0';
        columnCount.textContent = '0';
        cellCount.textContent = '0';
        duplicateNote.textContent = 'No rows removed';
        previewNote.textContent = 'No valid table yet.';
        clearTable();
        setExportsEnabled(false);
        setStatus('Paste a table to begin.');
        return;
      }
      try {
        const rows = parseDelimited(raw, { delimiter: chosenDelimiter() });
        const result = transformRows(rows, { trimCells: trimCheckbox.checked, dedupeRows: dedupeCheckbox.checked });
        renderValid(result, chosenDelimiter());
        const suffix = result.duplicateCount ? ` Removed ${result.duplicateCount} duplicate row${result.duplicateCount === 1 ? '' : 's'}.` : '';
        setStatus(`Ready: ${result.rows.length} rows × ${result.rows[0].length} columns.${suffix}`, 'ready');
      } catch (error) {
        setExportsEnabled(false);
        const message = error instanceof TablecraftError ? error.message : 'This table could not be read.';
        setStatus(lastValid ? `${message} Previous valid output remains visible; exports are disabled.` : message, 'error');
      }
    }

    function download(content, filename, type) {
      const link = document.createElement('a');
      const url = URL.createObjectURL(new Blob([content], { type }));
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    delimiterSelect.addEventListener('change', () => {
      customWrap.hidden = delimiterSelect.value !== 'custom';
      if (delimiterSelect.value === 'custom') customDelimiter.focus();
      process();
    });
    [input, customDelimiter, trimCheckbox, dedupeCheckbox, protectCheckbox].forEach((element) => element.addEventListener('input', process));
    [trimCheckbox, dedupeCheckbox, protectCheckbox].forEach((element) => element.addEventListener('change', process));
    document.querySelector('#load-example').addEventListener('click', () => {
      delimiterSelect.value = ',';
      customWrap.hidden = true;
      input.value = 'name,notes,score\r\n"Rhea, East","Line one\nLine two",8\r\nBram,"He said ""keep it""",9\r\nBram,"He said ""keep it""",9';
      process();
      input.focus();
    });
    document.querySelector('#clear-input').addEventListener('click', () => {
      input.value = '';
      fileInput.value = '';
      process();
      input.focus();
    });
    fileInput.addEventListener('change', async () => {
      const ticket = ++importRevision;
      const file = fileInput.files?.[0];
      if (!file) return;
      if (file.size > LIMITS.maxInputBytes) {
        setExportsEnabled(false);
        setStatus('That file is larger than 500 KB. Choose a smaller local file.', 'error');
        return;
      }
      setExportsEnabled(false);
      setStatus('Reading the local file…');
      try {
        const text = await file.text();
        if (ticket !== importRevision) return;
        input.value = text;
        process();
      } catch {
        if (ticket !== importRevision) return;
        setExportsEnabled(false);
        setStatus('The local file could not be read.', 'error');
      }
    });
    downloadCsv.addEventListener('click', () => { if (lastValid) download(lastValid.csv, 'tablecraft.csv', 'text/csv;charset=utf-8'); });
    downloadJson.addEventListener('click', () => { if (lastValid) download(lastValid.json, 'tablecraft.json', 'application/json;charset=utf-8'); });
    customWrap.hidden = true;
    setExportsEnabled(false);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
    else boot();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
