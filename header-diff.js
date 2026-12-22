(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module && module.exports) {
    module.exports = api;
  } else if (root) {
    root.HeaderDiff = api;
  }
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const LIMITS = Object.freeze({ inputUnits: 100000, fields: 200, fieldUnits: 8192 });
  const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
  const REQUEST_LINE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+ [^ \t]+ HTTP\/[0-9]+(?:\.[0-9]+)?$/;
  const STATUS_LINE = /^HTTP\/[0-9]+(?:\.[0-9]+)? [0-9]{3}(?: .*)?$/;
  const ERRORS = Object.freeze({
    invalidInput: Object.freeze({ code: "invalid-input", message: "Both inputs must be strings." }),
    emptyInput: Object.freeze({ code: "empty-input", message: "At least one header field is required." }),
    invalidLineEnding: Object.freeze({ code: "invalid-line-ending", message: "Input contains an invalid line ending." }),
    inputTooLarge: Object.freeze({ code: "input-too-large", message: "Input exceeds the configured size limit." }),
    tooManyFields: Object.freeze({ code: "too-many-fields", message: "Input exceeds the configured field limit." }),
    fieldTooLarge: Object.freeze({ code: "field-too-large", message: "A header field exceeds the configured size limit." }),
    malformedField: Object.freeze({ code: "malformed-field", message: "Input contains a malformed header field." }),
  });

  function failure(error) {
    return { ok: false, error: { code: error.code, message: error.message } };
  }

  function validValue(value) {
    for (let i = 0; i < value.length; i += 1) {
      const code = value.charCodeAt(i);
      if ((code < 0x20 && code !== 0x09) || code === 0x7f) return false;
    }
    return true;
  }

  function parseHeaders(text) {
    if (text.length > LIMITS.inputUnits) return failure(ERRORS.inputTooLarge);
    for (let i = 0; i < text.length; i += 1) {
      if (text.charCodeAt(i) === 0x0d && text.charCodeAt(i + 1) !== 0x0a) {
        return failure(ERRORS.invalidLineEnding);
      }
    }

    const lines = text.split("\n");
    const counts = new Map();
    let fieldCount = 0;
    let requestLine = false;
    let firstNonblankSeen = false;

    for (let i = 0; i < lines.length; i += 1) {
      let line = lines[i];
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (/^[ \t]*$/.test(line)) continue;

      if (!firstNonblankSeen) {
        firstNonblankSeen = true;
        if (REQUEST_LINE.test(line) || STATUS_LINE.test(line)) {
          requestLine = true;
          continue;
        }
      }

      if (line.length > LIMITS.fieldUnits) return failure(ERRORS.fieldTooLarge);
      const colon = line.indexOf(":");
      if (colon < 1) return failure(ERRORS.malformedField);
      const name = line.slice(0, colon);
      if (!TOKEN.test(name)) return failure(ERRORS.malformedField);
      const value = line.slice(colon + 1).replace(/^[ \t]+|[ \t]+$/g, "");
      if (!validValue(value)) return failure(ERRORS.malformedField);

      fieldCount += 1;
      if (fieldCount > LIMITS.fields) return failure(ERRORS.tooManyFields);
      const normalizedName = name.toLowerCase();
      counts.set(normalizedName, (counts.get(normalizedName) || 0) + 1);
    }

    return { ok: true, counts, fieldCount, requestLine };
  }

  function sortedNames(names) {
    return names.sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  }

  function compareHeaders(leftText, rightText) {
    if (typeof leftText !== "string" || typeof rightText !== "string") return failure(ERRORS.invalidInput);

    const left = parseHeaders(leftText);
    if (!left.ok) return left;
    const right = parseHeaders(rightText);
    if (!right.ok) return right;
    if (left.fieldCount === 0 && right.fieldCount === 0) return failure(ERRORS.emptyInput);

    const leftNames = Array.from(left.counts.keys());
    const rightNames = Array.from(right.counts.keys());
    const allNames = new Set(leftNames);
    for (const name of rightNames) allNames.add(name);

    const added = [];
    const removed = [];
    const changed = [];
    const unchanged = [];
    for (const name of allNames) {
      const leftOccurrences = left.counts.get(name);
      const rightOccurrences = right.counts.get(name);
      if (leftOccurrences === undefined) {
        added.push({ name, occurrences: rightOccurrences });
      } else if (rightOccurrences === undefined) {
        removed.push({ name, occurrences: leftOccurrences });
      } else if (leftOccurrences === rightOccurrences) {
        unchanged.push({ name, occurrences: leftOccurrences });
      } else {
        changed.push({ name, leftOccurrences, rightOccurrences });
      }
    }

    added.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    removed.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    changed.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    unchanged.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const leftDuplicates = sortedNames(leftNames.filter((name) => left.counts.get(name) > 1))
      .map((name) => ({ name, occurrences: left.counts.get(name) }));
    const rightDuplicates = sortedNames(rightNames.filter((name) => right.counts.get(name) > 1))
      .map((name) => ({ name, occurrences: right.counts.get(name) }));

    return {
      ok: true,
      left: {
        fieldCount: left.fieldCount,
        duplicateCount: leftDuplicates.length,
        uniqueNames: left.counts.size,
      },
      right: {
        fieldCount: right.fieldCount,
        duplicateCount: rightDuplicates.length,
        uniqueNames: right.counts.size,
      },
      added,
      removed,
      changed,
      unchanged,
      duplicates: { left: leftDuplicates, right: rightDuplicates },
      requestLine: { left: left.requestLine, right: right.requestLine },
    };
  }

  return Object.freeze({ compareHeaders, LIMITS });
});
