(function attachColumnAtlas(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ColumnAtlas = api;
})(typeof window === 'object' ? window : (typeof globalThis === 'object' ? globalThis : null), function createColumnAtlas() {
  'use strict';

  const LIMITS = Object.freeze({ inputUnits: 250000, records: 5000, columns: 100, cells: 100000 });
  const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  const fail = (code, message) => ({ ok: false, error: { code, message } });

  function classify(raw) {
    const value = raw.trim();
    if (!value) return { type: 'empty', number: null };
    if (NUMBER.test(value)) {
      const number = Number(value);
      if (Number.isFinite(number)) return { type: 'number', number };
    }
    if (/^(?:true|false)$/i.test(value)) return { type: 'boolean', number: null };
    const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (date) {
      const year = Number(date[1]);
      const month = Number(date[2]);
      const day = Number(date[3]);
      const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
      const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      if (year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]) return { type: 'date', number: null };
    }
    return { type: 'text', number: null };
  }

  function profileTable(source, delimiter, hasHeader) {
    if (typeof source !== 'string') return fail('type', 'Source must be a string.');
    if (delimiter !== ',' && delimiter !== '\t') return fail('delimiter', 'Delimiter must be comma or tab.');
    if (typeof hasHeader !== 'boolean') return fail('header', 'hasHeader must be a boolean.');
    if (source.length > LIMITS.inputUnits) return fail('size', 'Input exceeds the maximum size.');

    let input = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
    input = input.replace(/\r\n/g, '\n');
    if (input.includes('\r')) return fail('line-ending', 'Input contains a lone carriage return.');
    if (!input.length) return fail('empty', 'Input contains no records.');

    const records = [];
    let blankRecords = 0;
    let row = [];
    let field = [];
    let fieldStarted = false;
    let inQuotes = false;
    let afterQuote = false;
    let recordTouched = false;
    const recordAllowance = LIMITS.records + (hasHeader ? 1 : 0);

    function pushField() {
      row.push(field.join(''));
      field = [];
      fieldStarted = false;
      afterQuote = false;
      if (row.length > LIMITS.columns) return false;
      return true;
    }

    function finishRecord() {
      if (!recordTouched) {
        blankRecords += 1;
      } else {
        if (!pushField()) return false;
        records.push(row);
        if (records.length > recordAllowance) return false;
      }
      row = [];
      field = [];
      fieldStarted = false;
      afterQuote = false;
      recordTouched = false;
      return true;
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
        } else {
          field.push(character);
        }
        continue;
      }

      if (afterQuote) {
        if (character === delimiter) {
          if (!pushField()) return fail('columns', 'Input exceeds the maximum column count.');
          recordTouched = true;
        } else if (character === '\n') {
          if (!finishRecord()) return records.length >= recordAllowance ? fail('records', 'Input exceeds the maximum record count.') : fail('columns', 'Input exceeds the maximum column count.');
        } else {
          return fail('quote', 'CSV contains characters after a closing quote.');
        }
        continue;
      }

      if (character === '"') {
        if (fieldStarted) return fail('quote', 'CSV contains a quote inside an unquoted field.');
        inQuotes = true;
        fieldStarted = true;
        recordTouched = true;
      } else if (character === delimiter) {
        if (!pushField()) return fail('columns', 'Input exceeds the maximum column count.');
        recordTouched = true;
      } else if (character === '\n') {
        if (!finishRecord()) return records.length >= recordAllowance ? fail('records', 'Input exceeds the maximum record count.') : fail('columns', 'Input exceeds the maximum column count.');
      } else {
        field.push(character);
        fieldStarted = true;
        recordTouched = true;
      }
    }

    if (inQuotes) return fail('quote', 'CSV contains an unclosed quoted field.');
    if (recordTouched && !finishRecord()) return records.length >= recordAllowance ? fail('records', 'Input exceeds the maximum record count.') : fail('columns', 'Input exceeds the maximum column count.');
    if (!records.length) return fail('empty', 'Input contains no records.');

    const header = hasHeader ? records[0] : null;
    const data = hasHeader ? records.slice(1) : records;
    let columnCount = header ? header.length : 0;
    for (const dataRow of data) columnCount = Math.max(columnCount, dataRow.length);
    if (columnCount > LIMITS.columns) return fail('columns', 'Input exceeds the maximum column count.');
    if (data.length > LIMITS.records) return fail('records', 'Input exceeds the maximum record count.');
    if (data.length * columnCount > LIMITS.cells) return fail('cells', 'Table exceeds the maximum expanded cell count.');

    const labels = [];
    const headerSeen = new Map();
    const duplicateHeaders = [];
    for (let index = 0; index < columnCount; index += 1) {
      const label = header && index < header.length ? header[index].trim() : '';
      labels.push(label || `Column ${index + 1}`);
      if (!label) continue;
      const key = label.toLowerCase();
      const seen = headerSeen.get(key);
      if (seen) seen.indices.push(index);
      else headerSeen.set(key, { label, indices: [] });
    }
    for (const group of headerSeen.values()) {
      if (group.indices.length) duplicateHeaders.push({ label: group.label, indices: group.indices });
    }

    const raggedRecords = data.reduce((count, dataRow) => count + (dataRow.length !== columnCount ? 1 : 0), 0);
    const columns = Array.from({ length: columnCount }, (_, index) => {
      const typeCounts = { number: 0, boolean: 0, date: 0, text: 0 };
      const distinct = new Set();
      let nonEmpty = 0;
      let longestLength = 0;
      let numericMin = null;
      let numericMax = null;
      let allNumeric = true;

      for (const dataRow of data) {
        const raw = index < dataRow.length ? dataRow[index] : '';
        const classification = classify(raw);
        if (classification.type === 'empty') continue;
        nonEmpty += 1;
        distinct.add(raw);
        longestLength = Math.max(longestLength, raw.length);
        typeCounts[classification.type] += 1;
        if (classification.type === 'number') {
          numericMin = numericMin === null ? classification.number : Math.min(numericMin, classification.number);
          numericMax = numericMax === null ? classification.number : Math.max(numericMax, classification.number);
        } else {
          allNumeric = false;
        }
      }

      const observedTypes = Object.keys(typeCounts).filter((type) => typeCounts[type] > 0);
      const inferredType = nonEmpty === 0 ? 'empty' : observedTypes.length === 1 ? observedTypes[0] : 'mixed';
      return {
        index,
        label: labels[index],
        nonEmpty,
        empty: data.length - nonEmpty,
        unique: distinct.size,
        duplicates: nonEmpty - distinct.size,
        longestLength,
        typeCounts,
        inferredType,
        numericMin: nonEmpty > 0 && allNumeric ? numericMin : null,
        numericMax: nonEmpty > 0 && allNumeric ? numericMax : null,
      };
    });

    let duplicateRowCount = 0;
    const rowSeen = new Set();
    for (const dataRow of data) {
      const key = JSON.stringify(Array.from({ length: columnCount }, (_, index) => index < dataRow.length ? dataRow[index] : ''));
      if (rowSeen.has(key)) duplicateRowCount += 1;
      else rowSeen.add(key);
    }

    return {
      ok: true,
      delimiter,
      hasHeader,
      recordCount: data.length,
      columnCount,
      blankRecords,
      raggedRecords,
      duplicateRows: duplicateRowCount,
      duplicateHeaders,
      columns,
    };
  }

  return Object.freeze({ profileTable, LIMITS });
});
