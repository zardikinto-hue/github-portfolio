import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { inspectCacheControl, LIMITS } = require("../cache-map.js");
const source = await readFile(fileURLToPath(new URL("../cache-map.js", import.meta.url)), "utf8");

test("parses quoted commas without exposing the quoted field names", () => {
  const result = inspectCacheControl('no-cache="X-One, X-Two", max-age=0');
  assert.equal(result.ok, true);
  assert.deepEqual(result.directives, [
    { name: "max-age", occurrences: 1, valueKind: "token", valid: true },
    { name: "no-cache", occurrences: 1, valueKind: "quoted", valid: true },
  ]);
  assert.equal(JSON.stringify(result).includes("X-One"), false);
  assert.equal(result.summary.directiveCount, 2);
});

test("supports the optional quoted field-name lists only on no-cache and private", () => {
  const bare = inspectCacheControl("no-cache, private");
  assert.deepEqual(bare.directives.map(({ name, valueKind, valid }) => ({ name, valueKind, valid })), [
    { name: "no-cache", valueKind: "absent", valid: true },
    { name: "private", valueKind: "absent", valid: true },
  ]);
  const quoted = inspectCacheControl('private="Set-Cookie, X-Trace"');
  assert.deepEqual(quoted.directives, [
    { name: "private", occurrences: 1, valueKind: "quoted", valid: true },
  ]);
  assert.equal(JSON.stringify(quoted).includes("Set-Cookie"), false);

  for (const input of ["no-cache=field", 'no-cache=""', "private=field", "public=x", "no-store=x"]) {
    const result = inspectCacheControl(input);
    assert.equal(result.ok, true, input);
    assert.equal(result.summary.invalidDirectiveCount, 1, input);
    assert.ok(result.lines[0].advisoryCodes.includes("malformed-argument"), input);
  }
});

test("accepts optional field-name prefixes with case-insensitive matching and OWS", () => {
  const result = inspectCacheControl("  cAcHe-CoNtRoL:  max-age=60, public  \r\nCACHE-CONTROL: no-store\t");
  assert.equal(result.ok, true);
  assert.deepEqual(result.lines.map((line) => line.lineNumber), [1, 2]);
  assert.equal(result.summary.lineCount, 2);
  assert.equal(result.summary.directiveCount, 3);
  assert.equal(result.summary.hasPublic, true);
  assert.equal(result.summary.hasNoStore, true);
});

test("reports duplicate directives as invalid and unknown directives as valid", () => {
  const duplicate = inspectCacheControl("max-age=60, MAX-AGE=90");
  assert.deepEqual(duplicate.directives, [
    { name: "max-age", occurrences: 2, valueKind: "token", valid: false },
  ]);
  assert.equal(duplicate.summary.duplicateDirectiveCount, 1);
  assert.equal(duplicate.summary.invalidDirectiveCount, 2);
  assert.equal(duplicate.lines[0].invalidDirectiveCount, 2);
  assert.ok(duplicate.lines[0].advisoryCodes.includes("duplicate-directive"));

  const unknown = inspectCacheControl('x-custom="Hidden-Value"');
  assert.deepEqual(unknown.directives, [
    { name: "x-custom", occurrences: 1, valueKind: "quoted", valid: true },
  ]);
  assert.equal(unknown.summary.unknownDirectiveCount, 1);
  assert.ok(unknown.lines[0].advisoryCodes.includes("unknown-directive"));
  assert.equal(JSON.stringify(unknown).includes("Hidden-Value"), false);
});

test("advises on visibility conflicts, no-store freshness, and private shared freshness", () => {
  const result = inspectCacheControl("private, public, no-store, max-age=0, s-maxage=10");
  assert.deepEqual(result.lines[0].advisoryCodes, [
    "conflicting-cache-visibility", "no-store-with-freshness", "shared-freshness-with-private",
  ]);
  assert.equal(result.summary.advisoryCount, 3);
  assert.equal(result.summary.hasPrivate, true);
  assert.equal(result.summary.hasPublic, true);
  assert.equal(result.summary.hasMaxAge, true);
  assert.equal(result.summary.hasSMaxage, true);
});

test("rejects malformed comma, quote, and directive-name syntax without echoing input", () => {
  for (const input of [
    ",max-age=1", "max-age=1,", "max-age=1,,public", "=1", "bad name", "@bad", "max-age=",
    'max-age="unterminated', 'max-age="1"suffix', "max-age==1",
  ]) {
    const result = inspectCacheControl(input);
    assert.equal(result.ok, false, input);
    assert.equal(typeof result.error.code, "string");
    assert.equal(typeof result.error.message, "string");
    assert.equal(JSON.stringify(result).includes(input), false);
  }
});

test("assigns advisories to parsed lines while preserving original line numbers", () => {
  const result = inspectCacheControl('\n\t\npublic\n\nx-demo, max-age=bad, no-store, no-store');
  assert.equal(result.ok, true);
  assert.deepEqual(result.lines.map((line) => line.lineNumber), [3, 5]);
  assert.deepEqual(result.lines[0].advisoryCodes, []);
  assert.deepEqual(result.lines[1].advisoryCodes, [
    "no-store-with-freshness", "duplicate-directive", "unknown-directive", "malformed-argument",
  ]);
  assert.equal(result.summary.advisoryCount, 4);
});

test("accepts CRLF and rejects lone CR and controls", () => {
  const crlf = inspectCacheControl("public\r\nmax-age=0");
  assert.equal(crlf.ok, true);
  assert.deepEqual(crlf.lines.map((line) => line.lineNumber), [1, 2]);
  assert.equal(inspectCacheControl("public\rmax-age=0").error.code, "lone-cr");
  assert.equal(inspectCacheControl("public\u0001").error.code, "malformed-syntax");
});

test("enforces exact input, line, and directive limits", () => {
  assert.equal(LIMITS.inputUnits, 100000);
  assert.equal(LIMITS.lines, 100);
  assert.equal(LIMITS.lineUnits, 8192);
  assert.equal(LIMITS.directives, 256);
  assert.equal(Object.isFrozen(LIMITS), true);

  const exactInput = ["x".repeat(1000), ...Array(99).fill("x".repeat(999))].join("\n");
  assert.equal(exactInput.length, LIMITS.inputUnits);
  assert.equal(inspectCacheControl(exactInput).ok, true);
  assert.equal(inspectCacheControl(`${exactInput} `).error.code, "input-too-large");

  assert.equal(inspectCacheControl(`x${" ".repeat(8191)}`).ok, true);
  assert.equal(inspectCacheControl(`x${" ".repeat(8192)}`).error.code, "line-too-long");
  assert.equal(inspectCacheControl(Array(100).fill("x").join("\n")).ok, true);
  assert.equal(inspectCacheControl(Array(101).fill("x").join("\n")).error.code, "too-many-lines");
  assert.equal(inspectCacheControl(Array.from({ length: 256 }, (_, index) => `x${index}`).join(",")).ok, true);
  assert.equal(inspectCacheControl(Array.from({ length: 257 }, (_, index) => `x${index}`).join(",")).error.code, "too-many-directives");
});

test("returns fixed no-echo failures for wrong types and empty input", () => {
  assert.deepEqual(inspectCacheControl({ sensitive: "not echoed" }), {
    ok: false, error: { code: "invalid-input", message: "Input must be text." },
  });
  for (const input of ["", " \t\r\n "]) {
    const result = inspectCacheControl(input);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, "empty-input");
    assert.deepEqual(result.error, { code: "empty-input", message: "Enter at least one Cache-Control field value." });
  }
  assert.equal(inspectCacheControl("\r").error.code, "lone-cr");
});

test("exports a frozen CommonJS and browser UMD API without network or storage access", () => {
  const commonJS = require("../cache-map.js");
  assert.equal(commonJS.inspectCacheControl, inspectCacheControl);
  assert.equal(Object.isFrozen(commonJS), true);
  assert.equal(Object.isFrozen(commonJS.LIMITS), true);

  const window = {};
  for (const key of ["fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(window, key, { get() { throw new Error(`Unexpected ${key} access`); } });
  }
  vm.runInNewContext(source, { window });
  assert.equal(typeof window.CacheMap.inspectCacheControl, "function");
  assert.equal(Object.isFrozen(window.CacheMap), true);
  assert.equal(window.CacheMap.inspectCacheControl("public").summary.hasPublic, true);
});
