import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import api from "../header-diff.js";

const { compareHeaders, LIMITS } = api;

test("exports a frozen dependency-free API and frozen limits", () => {
  assert.equal(Object.isFrozen(api), true);
  assert.equal(Object.isFrozen(LIMITS), true);
  assert.deepEqual(LIMITS, { inputUnits: 100000, fields: 200, fieldUnits: 8192 });
});

test("normalizes names and ignores header ordering and values", () => {
  const result = compareHeaders(
    "Content-Type: text/plain\nX-Trace: alpha\n",
    "x-trace: beta\ncontent-type: application/json\n",
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.unchanged, [
    { name: "content-type", occurrences: 1 },
    { name: "x-trace", occurrences: 1 },
  ]);
  assert.deepEqual(result.added, []);
  assert.deepEqual(result.removed, []);
});

test("omits an initial HTTP request or status line", () => {
  const result = compareHeaders(
    "\r\nGET /items HTTP/1.1\r\nHost: left.example\r\n",
    "HTTP/1.1 200 OK\nHost: right.example\n",
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.requestLine, { left: true, right: true });
  assert.deepEqual(result.left, { fieldCount: 1, duplicateCount: 0, uniqueNames: 1 });
  assert.deepEqual(result.right, { fieldCount: 1, duplicateCount: 0, uniqueNames: 1 });
  assert.deepEqual(result.unchanged, [{ name: "host", occurrences: 1 }]);
  assert.equal(JSON.stringify(result).includes("GET /items"), false);
  assert.equal(JSON.stringify(result).includes("HTTP/1.1"), false);

  const absoluteTarget = compareHeaders("GET https://example.invalid/resource HTTP/1.1\nX-Mode: old", "GET /resource HTTP/1.1\nX-Mode: new");
  assert.equal(absoluteTarget.ok, true);
  assert.deepEqual(absoluteTarget.requestLine, { left: true, right: true });
  assert.deepEqual(absoluteTarget.unchanged, [{ name: "x-mode", occurrences: 1 }]);
  assert.equal(JSON.stringify(absoluteTarget).includes("example.invalid"), false);
});

test("reports set differences, repeated-name count changes, and duplicates", () => {
  const result = compareHeaders(
    "Set-Cookie: one\nSet-Cookie: two\nX-Change: one\nX-Change: two\nStable: old\nRemoved: gone\n",
    "set-cookie: three\nset-cookie: four\nx-change: one\nstable: new\nAdded: here\n",
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.left, { fieldCount: 6, duplicateCount: 2, uniqueNames: 4 });
  assert.deepEqual(result.right, { fieldCount: 5, duplicateCount: 1, uniqueNames: 4 });
  assert.deepEqual(result.added, [{ name: "added", occurrences: 1 }]);
  assert.deepEqual(result.removed, [{ name: "removed", occurrences: 1 }]);
  assert.deepEqual(result.changed, [{ name: "x-change", leftOccurrences: 2, rightOccurrences: 1 }]);
  assert.deepEqual(result.unchanged, [
    { name: "set-cookie", occurrences: 2 },
    { name: "stable", occurrences: 1 },
  ]);
  assert.deepEqual(result.duplicates, {
    left: [
      { name: "set-cookie", occurrences: 2 },
      { name: "x-change", occurrences: 2 },
    ],
    right: [{ name: "set-cookie", occurrences: 2 }],
  });
});

test("accepts token names including prototype-sensitive names using own data", () => {
  const result = compareHeaders("__proto__: first\nconstructor: left\n", "constructor: right\n__proto__: second\n");
  assert.equal(result.ok, true);
  assert.deepEqual(result.unchanged, [
    { name: "__proto__", occurrences: 1 },
    { name: "constructor", occurrences: 1 },
  ]);
});

test("rejects malformed names and lines without a colon without echoing input", () => {
  for (const malformed of ["Bad Name: value", "Bad@: value", "Missing colon", ": value", "X\u0001Name: value"]) {
    const result = compareHeaders(malformed, "X-Ok: safe");
    assert.equal(result.ok, false);
    assert.equal(result.error.code, "malformed-field");
    assert.equal(JSON.stringify(result).includes(malformed), false);
    assert.equal(JSON.stringify(result).includes("value"), false);
  }
});

test("never returns field values", () => {
  const result = compareHeaders("X-Opaque: opaque-left\n", "x-opaque: opaque-right\n");
  assert.equal(result.ok, true);
  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes("opaque-left"), false);
  assert.equal(serialized.includes("opaque-right"), false);
  assert.equal(serialized.includes("X-Opaque"), false);
});

test("rejects wrong types and empty inputs with generic, non-echoing failures", () => {
  for (const [left, right] of [[null, "X: one"], ["X: one", {}], [7, "opaque-value"]]) {
    const result = compareHeaders(left, right);
    assert.deepEqual(result, {
      ok: false,
      error: { code: "invalid-input", message: "Both inputs must be strings." },
    });
    assert.equal(JSON.stringify(result).includes("opaque-value"), false);
  }
  for (const [left, right] of [["", ""], [" \t\n", "\r\n"]]) {
    const result = compareHeaders(left, right);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, "empty-input");
  }
});

test("accepts CRLF and LF but rejects lone CR", () => {
  assert.equal(compareHeaders("A: one\r\nB: two\r\n", "a: three\nB: four").ok, true);
  for (const malformed of ["A: one\rB: two", "A: one\r", "A\r: one"]) {
    const result = compareHeaders(malformed, "B: safe");
    assert.equal(result.ok, false);
    assert.equal(result.error.code, "invalid-line-ending");
  }
});

test("enforces exact input, field-size, and field-count limits", () => {
  assert.equal(compareHeaders(" ".repeat(LIMITS.inputUnits), "X: value").ok, true);
  assert.equal(compareHeaders(" ".repeat(LIMITS.inputUnits + 1), "X: value").error.code, "input-too-large");

  assert.equal(compareHeaders(`X:${"v".repeat(LIMITS.fieldUnits - 2)}`, "X: other").ok, true);
  assert.equal(compareHeaders(`X:${"v".repeat(LIMITS.fieldUnits - 1)}`, "X: other").error.code, "field-too-large");

  const atFieldLimit = Array(LIMITS.fields).fill("X: value").join("\n");
  const overFieldLimit = `${atFieldLimit}\nX: value`;
  assert.equal(compareHeaders(atFieldLimit, "X: value").ok, true);
  assert.equal(compareHeaders(overFieldLimit, "X: value").error.code, "too-many-fields");
});

test("browser UMD attaches to window without network or storage access", () => {
  const source = readFileSync(new URL("../header-diff.js", import.meta.url), "utf8");
  const forbidden = new Set(["fetch", "XMLHttpRequest", "WebSocket", "localStorage", "sessionStorage", "indexedDB", "caches"]);
  const accesses = [];
  const window = new Proxy({}, {
    get(_target, key) {
      if (forbidden.has(key)) accesses.push(String(key));
      return _target[key];
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  });
  runInNewContext(source, { window });

  assert.ok(window.HeaderDiff);
  assert.equal(Object.isFrozen(window.HeaderDiff), true);
  assert.equal(window.HeaderDiff.compareHeaders("A: one", "A: two").ok, true);
  assert.deepEqual(accesses, []);
});
