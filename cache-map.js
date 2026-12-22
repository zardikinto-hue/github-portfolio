(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module && module.exports) module.exports = api;
  else if (root) root.CacheMap = api;
})(typeof window === "object" && window ? window : typeof globalThis === "object" ? globalThis : this, function () {
  "use strict";

  const LIMITS = Object.freeze({ inputUnits: 100000, lines: 100, lineUnits: 8192, directives: 256 });
  const known = new Set([
    "no-cache", "no-store", "private", "public", "must-revalidate", "proxy-revalidate",
    "immutable", "no-transform", "only-if-cached", "must-understand", "max-age", "s-maxage",
    "stale-while-revalidate", "stale-if-error",
  ]);
  const duration = new Set(["max-age", "s-maxage", "stale-while-revalidate", "stale-if-error"]);
  const optionalList = new Set(["no-cache", "private"]);
  const noArgument = new Set([
    "no-store", "public", "must-revalidate", "proxy-revalidate", "immutable", "no-transform",
    "only-if-cached", "must-understand",
  ]);
  const advisoryOrder = [
    "conflicting-cache-visibility", "no-store-with-freshness", "shared-freshness-with-private",
    "duplicate-directive", "unknown-directive", "malformed-argument",
  ];
  const controlPattern = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/;

  function failure(code, message) {
    return { ok: false, error: { code, message } };
  }

  function trimOWS(value) {
    return value.replace(/^[ \t]+|[ \t]+$/g, "");
  }

  function isTokenChar(char) {
    return /^[!#$%&'*+\-.^_`|~0-9A-Za-z]$/.test(char);
  }

  function isToken(value) {
    if (!value) return false;
    for (let index = 0; index < value.length; index += 1) {
      if (!isTokenChar(value[index])) return false;
    }
    return true;
  }

  function readQuoted(line, start) {
    let value = "";
    let index = start + 1;
    while (index < line.length) {
      const char = line[index];
      if (char === '"') return { value, end: index + 1 };
      if (char === "\\") {
        index += 1;
        if (index >= line.length) return null;
        value += line[index];
      } else {
        value += char;
      }
      index += 1;
    }
    return null;
  }

  function parseFieldNames(value) {
    const fields = value.split(",");
    if (!fields.length) return false;
    return fields.every((field) => isToken(trimOWS(field)));
  }

  function parseLine(value) {
    let line = trimOWS(value);
    if (/^cache-control:/i.test(line)) line = trimOWS(line.slice(line.indexOf(":") + 1));
    if (!line) return null;

    const records = [];
    let index = 0;
    while (index < line.length) {
      while (line[index] === " " || line[index] === "\t") index += 1;
      const nameStart = index;
      while (index < line.length && isTokenChar(line[index])) index += 1;
      if (index === nameStart) return null;
      const name = line.slice(nameStart, index).toLowerCase();
      while (line[index] === " " || line[index] === "\t") index += 1;

      let kind = "absent";
      let argument;
      let hasArgument = false;
      if (line[index] === "=") {
        hasArgument = true;
        index += 1;
        while (line[index] === " " || line[index] === "\t") index += 1;
        if (line[index] === '"') {
          const quoted = readQuoted(line, index);
          if (!quoted) return null;
          kind = "quoted";
          argument = quoted.value;
          index = quoted.end;
        } else {
          const argumentStart = index;
          while (index < line.length && isTokenChar(line[index])) index += 1;
          if (index === argumentStart) return null;
          kind = "token";
          argument = line.slice(argumentStart, index);
        }
        while (line[index] === " " || line[index] === "\t") index += 1;
      }

      if (index < line.length && line[index] !== ",") return null;
      records.push({ name, kind, argument, hasArgument, valid: true, lineIndex: -1 });
      if (index === line.length) break;
      index += 1;
      if (index === line.length) return null;
      let next = index;
      while (line[next] === " " || line[next] === "\t") next += 1;
      if (next === line.length || line[next] === ",") return null;
      index = next;
    }
    return records.length ? records : null;
  }

  function inspectCacheControl(input) {
    if (typeof input !== "string") return failure("invalid-input", "Input must be text.");
    if (input.length > LIMITS.inputUnits) return failure("input-too-large", "Input exceeds the size limit.");
    for (let index = 0; index < input.length; index += 1) {
      if (input[index] === "\r" && input[index + 1] !== "\n") {
        return failure("lone-cr", "Input contains an invalid line break.");
      }
    }
    if (!input.length || !trimOWS(input.replace(/[\r\n]/g, "")).length) {
      return failure("empty-input", "Enter at least one Cache-Control field value.");
    }
    const normalized = input.replace(/\r\n/g, "\n");
    if (controlPattern.test(normalized.replace(/\n/g, ""))) {
      return failure("malformed-syntax", "Input contains invalid syntax.");
    }

    const sourceLines = normalized.split("\n");
    const lines = [];
    const records = [];
    let directiveCount = 0;
    for (let sourceIndex = 0; sourceIndex < sourceLines.length; sourceIndex += 1) {
      const source = sourceLines[sourceIndex];
      if (!trimOWS(source)) continue;
      if (source.length > LIMITS.lineUnits) return failure("line-too-long", "A field line exceeds the size limit.");
      const parsed = parseLine(source);
      if (!parsed) return failure("malformed-syntax", "Input contains invalid syntax.");
      directiveCount += parsed.length;
      if (directiveCount > LIMITS.directives) return failure("too-many-directives", "Input exceeds the directive limit.");
      const lineIndex = lines.length;
      for (const record of parsed) {
        record.lineIndex = lineIndex;
        if (known.has(record.name)) {
          if (duration.has(record.name)) {
            record.valid = record.kind === "token" && /^[0-9]+$/.test(record.argument);
          } else if (optionalList.has(record.name)) {
            record.valid = !record.hasArgument || record.kind === "quoted" && parseFieldNames(record.argument);
          } else if (noArgument.has(record.name)) {
            record.valid = !record.hasArgument;
          }
        }
        if (!record.valid) record.kind = "invalid";
        records.push(record);
      }
      lines.push({
        lineNumber: sourceIndex + 1,
        lineRecords: parsed,
        advisoryCodes: new Set(),
      });
    }
    if (!lines.length) return failure("empty-input", "Enter at least one Cache-Control field value.");
    if (lines.length > LIMITS.lines) return failure("too-many-lines", "Input exceeds the field line limit.");

    const byName = new Map();
    for (const record of records) {
      if (!byName.has(record.name)) byName.set(record.name, []);
      byName.get(record.name).push(record);
    }

    let duplicateDirectiveCount = 0;
    for (const [name, occurrences] of byName) {
      if (occurrences.length > 1) {
        duplicateDirectiveCount += 1;
        for (const record of occurrences) record.valid = false;
      }
    }

    const addCode = (lineIndex, code) => lines[lineIndex].advisoryCodes.add(code);
    for (const line of lines) {
      const local = new Map();
      for (const record of line.lineRecords) local.set(record.name, (local.get(record.name) || 0) + 1);
      for (const [name, count] of local) {
        if (count > 1) addCode(line.lineRecords[0].lineIndex, "duplicate-directive");
      }
      for (const record of line.lineRecords) {
        if (!known.has(record.name)) addCode(record.lineIndex, "unknown-directive");
        else if (!record.valid && record.kind === "invalid") addCode(record.lineIndex, "malformed-argument");
      }
    }
    for (const occurrences of byName.values()) {
      if (occurrences.length > 1) {
        for (const record of occurrences) addCode(record.lineIndex, "duplicate-directive");
      }
    }

    const allNames = new Set(byName.keys());
    const hasNoStore = allNames.has("no-store");
    const hasNoCache = allNames.has("no-cache");
    const hasPrivate = allNames.has("private");
    const hasPublic = allNames.has("public");
    const hasMaxAge = allNames.has("max-age");
    const hasSMaxage = allNames.has("s-maxage");
    const hasStale = allNames.has("stale-while-revalidate") || allNames.has("stale-if-error");
    const addGlobal = (code, names) => {
      for (const name of names) {
        for (const record of byName.get(name) || []) addCode(record.lineIndex, code);
      }
    };
    if (hasPrivate && hasPublic) addGlobal("conflicting-cache-visibility", ["private", "public"]);
    if (hasNoStore && (hasMaxAge || hasSMaxage || hasStale)) {
      addGlobal("no-store-with-freshness", ["no-store", "max-age", "s-maxage", "stale-while-revalidate", "stale-if-error"]);
    }
    if (hasPrivate && hasSMaxage) addGlobal("shared-freshness-with-private", ["private", "s-maxage"]);

    const directiveOutput = [...byName.entries()].map(([name, occurrences]) => {
      const kinds = new Set(occurrences.map((record) => record.kind));
      const valueKind = kinds.size === 1 ? occurrences[0].kind : "invalid";
      return { name, occurrences: occurrences.length, valueKind, valid: occurrences.length === 1 && occurrences[0].valid };
    }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

    const lineOutput = lines.map((line) => {
      const localGroups = new Map();
      for (const record of line.lineRecords) {
        if (!localGroups.has(record.name)) localGroups.set(record.name, []);
        localGroups.get(record.name).push(record);
      }
      let invalidDirectiveCount = 0;
      let unknownDirectiveCount = 0;
      for (const [name, group] of localGroups) {
        invalidDirectiveCount += group.filter((record) => !record.valid).length;
        if (!known.has(name)) unknownDirectiveCount += group.length;
      }
      return {
        lineNumber: line.lineNumber,
        directiveCount: line.lineRecords.length,
        invalidDirectiveCount,
        duplicateDirectiveCount: [...localGroups.values()].filter((group) => group.length > 1).length,
        unknownDirectiveCount,
        advisoryCodes: advisoryOrder.filter((code) => line.advisoryCodes.has(code)),
      };
    });
    const invalidDirectiveCount = records.filter((record) => !record.valid).length;
    const unknownDirectiveCount = records.filter((record) => !known.has(record.name)).length;
    const summary = {
      lineCount: lines.length,
      directiveCount,
      invalidDirectiveCount,
      duplicateDirectiveCount,
      unknownDirectiveCount,
      advisoryCount: lineOutput.reduce((count, line) => count + line.advisoryCodes.length, 0),
      hasNoStore,
      hasNoCache,
      hasPrivate,
      hasPublic,
      hasMaxAge,
      hasSMaxage,
    };
    return { ok: true, lines: lineOutput, directives: directiveOutput, summary };
  }

  return Object.freeze({ inspectCacheControl, LIMITS });
});
