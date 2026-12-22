(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else if (typeof window === 'object' && window) window.CookieLens = api;
  else root.CookieLens = api;
}(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const LIMITS = Object.freeze({ inputUnits: 100000, headers: 100, lineUnits: 8192, attributesPerHeader: 64 });
  const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
  const OWS = /^[ \t]+|[ \t]+$/g;
  const ADVISORY_CODES = new Set([
    'samesite-none-without-secure',
    'partitioned-without-secure',
  ]);

  function failure(code, message) {
    return { ok: false, error: { code, message } };
  }

  function trimOWS(value) {
    return value.replace(OWS, '');
  }

  function isCookieOctet(value) {
    for (let index = 0; index < value.length; index += 1) {
      const code = value.charCodeAt(index);
      if (!(code === 0x21 || (code >= 0x23 && code <= 0x2b) ||
          (code >= 0x2d && code <= 0x3a) || (code >= 0x3c && code <= 0x5b) ||
          (code >= 0x5d && code <= 0x7e))) return false;
    }
    return true;
  }

  function validCookieValue(value) {
    if (value === '') return true;
    if (value[0] === '"') {
      return value.length >= 2 && value[value.length - 1] === '"' && isCookieOctet(value.slice(1, -1));
    }
    return isCookieOctet(value);
  }

  function inspectHeaders(input) {
    if (typeof input !== 'string') return failure('input-type', 'Input must be a string.');
    if (input.length > LIMITS.inputUnits) return failure('input-too-large', 'Input exceeds the configured size limit.');
    if (/\r(?!\n)/.test(input)) return failure('lone-cr', 'Input contains a carriage return outside a CRLF line ending.');

    const lines = input.split(/\r\n|\n/);
    if (lines.some((line) => line.length > LIMITS.lineUnits)) {
      return failure('line-too-long', 'A line exceeds the configured length limit.');
    }

    const rows = [];
    for (let index = 0; index < lines.length; index += 1) {
      const line = trimOWS(lines[index]);
      if (!line) continue;
      rows.push({ line, lineNumber: index + 1 });
      if (rows.length > LIMITS.headers) return failure('too-many-headers', 'Input exceeds the configured header count limit.');
    }
    if (rows.length === 0) return failure('empty-input', 'Enter at least one Set-Cookie field value.');

    const headers = [];
    for (const row of rows) {
      const firstSemicolon = row.line.indexOf(';');
      const pair = firstSemicolon < 0 ? row.line : row.line.slice(0, firstSemicolon);
      const equals = pair.indexOf('=');
      if (equals < 1 || !TOKEN.test(pair.slice(0, equals))) {
        return failure('malformed-header', 'A header has malformed cookie-pair structure.');
      }

      const cookieValue = pair.slice(equals + 1);
      const attributes = [];
      if (firstSemicolon >= 0) {
        for (const rawAttribute of row.line.slice(firstSemicolon + 1).split(';')) {
          const text = trimOWS(rawAttribute);
          if (text) attributes.push(text);
        }
      }
      if (attributes.length > LIMITS.attributesPerHeader) {
        return failure('too-many-attributes', 'A header exceeds the configured attribute count limit.');
      }

      const parsedAttributes = [];
      for (const text of attributes) {
        const attributeEquals = text.indexOf('=');
        const name = trimOWS(attributeEquals < 0 ? text : text.slice(0, attributeEquals));
        if (!TOKEN.test(name)) return failure('malformed-header', 'A header has malformed attribute structure.');
        const value = attributeEquals < 0 ? null : trimOWS(text.slice(attributeEquals + 1));
        parsedAttributes.push({ name: name.toLowerCase(), value });
      }

      const counts = new Map();
      const firstValues = new Map();
      let duplicateAttributeCount = 0;
      let unknownAttributeCount = 0;
      const known = new Set(['secure', 'httponly', 'samesite', 'domain', 'path', 'max-age', 'expires', 'partitioned', 'priority']);
      for (const attribute of parsedAttributes) {
        const count = (counts.get(attribute.name) || 0) + 1;
        counts.set(attribute.name, count);
        if (count > 1) duplicateAttributeCount += 1;
        else firstValues.set(attribute.name, attribute.value);
        if (!known.has(attribute.name)) unknownAttributeCount += 1;
      }

      const secure = counts.has('secure');
      const httpOnly = counts.has('httponly');
      const hasDomain = counts.has('domain');
      const hasPath = counts.has('path');
      const domainValue = firstValues.get('domain');
      const pathValue = firstValues.get('path');
      const sameSiteCount = counts.get('samesite') || 0;
      const sameSiteValue = firstValues.get('samesite');
      const maxAgeValue = firstValues.get('max-age');
      const expiresValue = firstValues.get('expires');
      const priorityValue = firstValues.get('priority');
      const sameSite = sameSiteCount > 1 ? 'duplicate' : sameSiteCount === 0 ? 'absent' :
        sameSiteValue === null ? 'invalid' : ['strict', 'lax', 'none'].includes(sameSiteValue.toLowerCase()) ? sameSiteValue.toLowerCase() : 'invalid';
      const maxAge = !counts.has('max-age') ? 'absent' :
        maxAgeValue !== null && /^-?\d+$/.test(maxAgeValue) ? 'valid' : 'invalid';
      const expires = !counts.has('expires') ? 'absent' :
        expiresValue !== null && !Number.isNaN(Date.parse(expiresValue)) ? 'parseable' : 'invalid';
      const priority = !counts.has('priority') ? 'absent' :
        priorityValue !== null && ['low', 'medium', 'high'].includes(priorityValue.toLowerCase()) ? priorityValue.toLowerCase() : 'invalid';

      const issueCodes = [];
      const addIssue = (code) => {
        if (!issueCodes.includes(code)) issueCodes.push(code);
      };
      if (!validCookieValue(cookieValue)) addIssue('cookie-value-invalid');
      if (duplicateAttributeCount > 0) addIssue('duplicate-attribute');
      if (sameSite === 'invalid') addIssue('same-site-invalid');
      if (hasDomain && (domainValue === null || domainValue === '')) addIssue('domain-empty');
      if (hasPath && !(pathValue || '').startsWith('/')) addIssue('path-not-absolute');
      if (maxAge === 'invalid') addIssue('max-age-invalid');
      if (expires === 'invalid') addIssue('expires-invalid');
      if (priority === 'invalid') addIssue('priority-invalid');
      const partitioned = counts.has('partitioned');
      if (sameSite === 'none' && !secure) addIssue('samesite-none-without-secure');
      if (partitioned && !secure) addIssue('partitioned-without-secure');

      const cookieName = pair.slice(0, equals);
      if (cookieName.startsWith('__Secure-') && !secure) addIssue('secure-prefix-requires-secure');
      if (cookieName.startsWith('__Host-')) {
        if (!secure) addIssue('host-prefix-requires-secure');
        if (hasDomain) addIssue('host-prefix-forbids-domain');
        if (pathValue !== '/') addIssue('host-prefix-requires-root-path');
      }

      headers.push({
        lineNumber: row.lineNumber,
        valid: !issueCodes.some((code) => !ADVISORY_CODES.has(code)),
        issueCodes,
        secure,
        httpOnly,
        sameSite,
        hasDomain,
        domainSyntax: !hasDomain ? 'absent' : domainValue === null || domainValue === '' ? 'empty' : 'present',
        hasPath,
        pathAbsolute: !hasPath ? 'absent' : (pathValue || '').startsWith('/') ? 'yes' : 'no',
        maxAge,
        expires,
        partitioned,
        priority,
        unknownAttributeCount,
        duplicateAttributeCount,
      });
    }

    const summary = {
      headerCount: headers.length,
      invalidCount: headers.filter((header) => !header.valid).length,
      secureCount: headers.filter((header) => header.secure).length,
      httpOnlyCount: headers.filter((header) => header.httpOnly).length,
      sameSiteNoneCount: headers.filter((header) => header.sameSite === 'none').length,
      partitionedCount: headers.filter((header) => header.partitioned).length,
      advisoryCount: headers.filter((header) => header.issueCodes.some((code) => ADVISORY_CODES.has(code))).length,
    };
    return { ok: true, headers, summary };
  }

  return Object.freeze({ inspectHeaders, LIMITS });
}));
