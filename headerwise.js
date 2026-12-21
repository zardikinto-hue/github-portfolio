(function attachHeaderwise(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Headerwise = api;
})(typeof window === 'object' ? window : null, function createHeaderwise() {
  'use strict';

  const LIMITS = Object.freeze({ inputUnits: 100_000, fields: 200, methodUnits: 32, targetUnits: 2_048, versionUnits: 5, reasonUnits: 256 });
  const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
  const REQUEST_LINE = /^([!#$%&'*+\-.^_`|~0-9A-Za-z]{1,32}) ([^\u0000-\u0020\u007f]{1,2048}) HTTP\/([0-9]{1,2}(?:\.[0-9]{1,2})?)$/;
  const RESPONSE_LINE = /^HTTP\/([0-9]{1,2}(?:\.[0-9]{1,2})?) ([0-9]{3})(?: ([^\u0000-\u0008\u000a-\u001f\u007f]{0,256}))?$/;
  const fail = (code, error, line = null) => ({ ok: false, error, code, line });
  const DISALLOWED_VALUE_CONTROL = /[\u0000-\u0008\u000a-\u001f\u007f]/;
  const SENSITIVE_TOKENS = new Set(['token', 'secret', 'password', 'credential', 'credentials', 'authorization', 'cookie']);

  function trimOws(value) {
    let start = 0, end = value.length;
    while (start < end && (value[start] === ' ' || value[start] === '\t')) start += 1;
    while (end > start && (value[end - 1] === ' ' || value[end - 1] === '\t')) end -= 1;
    return value.slice(start, end);
  }

  function isSensitiveName(name) {
    const normalized = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const parts = normalized.split('-');
    if (parts.some((part) => SENSITIVE_TOKENS.has(part) || ['apikey', 'accesskey', 'authkey'].includes(part))) return true;
    if (/(?:^|-)x?csrf-?token(?:-|$)/.test(normalized) || /(?:^|-)x?xsrf-?token(?:-|$)/.test(normalized)) return true;
    for (let index = 0; index < parts.length - 1; index += 1) {
      const pair = `${parts[index]}-${parts[index + 1]}`;
      if (pair === 'api-key' || pair === 'access-key' || pair === 'auth-key' || pair === 'private-key') return true;
    }
    return false;
  }

  function parseHeaders(source) {
    if (typeof source !== 'string') return fail('type', 'Paste header text as a string.');
    if (source.length > LIMITS.inputUnits) return fail('size', `Input exceeds ${LIMITS.inputUnits.toLocaleString('en-US')} UTF-16 units.`);

    const bareCarriageReturn = /\r(?!\n)/.exec(source);
    if (bareCarriageReturn) return fail('line-ending', 'Use LF or CRLF line endings; bare CR is not supported.', source.slice(0, bareCarriageReturn.index).split('\n').length);

    const normalized = source.replace(/\r\n/g, '\n');
    const lines = normalized.split('\n');
    if (normalized.endsWith('\n')) lines.pop();
    if (lines.length === 1 && lines[0] === '') return fail('empty', 'Paste at least one header field.', 1);

    let firstField = 0;
    if (lines[0].length <= LIMITS.methodUnits + LIMITS.targetUnits + LIMITS.versionUnits + 7 && REQUEST_LINE.test(lines[0])) firstField = 1;
    else if (lines[0].length <= LIMITS.versionUnits + LIMITS.reasonUnits + 16 && RESPONSE_LINE.test(lines[0])) firstField = 1;

    const fields = [];
    const seen = new Map();
    let redactedCount = 0;
    for (let index = firstField; index < lines.length; index += 1) {
      const lineNumber = index + 1;
      const line = lines[index];
      if (line === '') return fail('blank-line', 'Blank lines are not allowed in a header section.', lineNumber);
      if (line[0] === ' ' || line[0] === '\t') return fail('folded', 'Folded header lines are not supported.', lineNumber);

      const colon = line.indexOf(':');
      if (colon <= 0) return fail('header', 'Expected a field name, colon, and field value.', lineNumber);
      const name = line.slice(0, colon);
      if (!TOKEN.test(name)) return fail('name', 'Header field names must use HTTP token characters.', lineNumber);
      const rawValue = line.slice(colon + 1);
      if (DISALLOWED_VALUE_CONTROL.test(rawValue)) return fail('control', 'Header values cannot contain disallowed control characters.', lineNumber);
      if (fields.length >= LIMITS.fields) return fail('fields', `Input exceeds ${LIMITS.fields} header fields.`, lineNumber);

      const redacted = isSensitiveName(name);
      const value = redacted ? '[redacted]' : trimOws(rawValue);
      if (redacted) redactedCount += 1;
      fields.push({ name, value, redacted, line: lineNumber });

      const key = name.toLowerCase();
      if (!seen.has(key)) seen.set(key, { name, lines: [lineNumber] });
      else seen.get(key).lines.push(lineNumber);
    }

    if (!fields.length) return fail('empty', 'Paste at least one header field.', lines.length || 1);
    const duplicateGroups = [...seen.values()]
      .filter((group) => group.lines.length > 1)
      .map((group) => ({ name: group.name, count: group.lines.length, lines: group.lines }));
    return {
      ok: true,
      fields,
      duplicateGroups,
      count: fields.length,
      redactedCount,
      output: fields.map(({ name, value }) => `${name}: ${value}`).join('\n'),
    };
  }

  return Object.freeze({ LIMITS, parseHeaders });
});
