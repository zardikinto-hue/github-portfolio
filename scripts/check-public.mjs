#!/usr/bin/env node
// Usage: node scripts/check-public.mjs
// Scans this portfolio only; reports relative file, line, and finding type, never matched values.

import { constants } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { TextDecoder } from "node:util";

const scriptPath = await realpath(fileURLToPath(import.meta.url));
const rootPath = resolve(dirname(scriptPath), "..");
const decoder = new TextDecoder("utf-8", { fatal: true });

const emailPattern = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const ssnPattern = /\b\d{3}-\d{2}-\d{4}\b/;
const cardPattern = /\b(?:\d[ -]?){12,18}\d\b/g;
const phonePattern = /\+?\d[\d().\s-]{6,}\d/g;
const windowsPathPattern = /\b[A-Z]:[\\/]{1,2}(?:[^\s"'<>|:*?]+[\\/]{1,2})*[^\s"'<>|:*?]+/i;
const posixHomePattern = /(?:^|[\s"'`=([{:,>])(?:file:\/\/)?(?:\/(?:home|Users|(?:usr|var)\/home)\/[^\s"'`<>|/\\]+|\/(?:var\/)?root(?=$|[\s"'`<>|/\\])|~(?:[A-Za-z_][\w.-]*)?\/)/;
const privateKeyPattern = /-----BEGIN[ \t]+(?:[A-Z0-9]+[ \t]+)*PRIVATE[ \t]+KEY(?:[ \t]+BLOCK)?-----|\bPuTTY-User-Key-File-[23]:/i;
const knownSecretPatterns = [
  /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/,
  /\bsk-(?:(?:proj|svcacct)-)?[A-Za-z0-9_-]{20,}\b/,
  /\b(?:glpat-|npm_|hf_|pypi-|dckr_pat_)[A-Za-z0-9_-]{20,}\b/,
  /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
];
const bearerPattern = /\bBearer[ \t]+([A-Za-z0-9._~+/-]{12,}={0,2})/gi;
const secretAssignmentPattern = /(?:^|[^\w-])["'`]?([\w-]*(?:api[_-]?key|access[_-]?(?:key|token)|auth[_-]?token|client[_-]?secret|secret(?:[_-]?(?:key|token))?|password|passwd|credential|token|private[_-]?key|authorization)[\w-]*)["'`]?\s*[:=]\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|[^\s,;#}\]]+)/gi;
const placeholderPattern = /^(?:your(?:[-_ ].*)?|replace[-_ ]?me|change[-_ ]?me|insert[-_ ].*|example|sample|dummy|placeholder|redacted|changeme|undefined|null|none|false|true|xxx+)$/i;
const environmentPattern = /^(?:(?:process\.env|import\.meta\.env)\.[A-Za-z_]\w*|\$[A-Za-z_]\w*|\$\{[A-Za-z_]\w*\}|\$\{\{\s*(?:secrets|vars|env)\.[\w.]+\s*\}\})$/;
const publicSvgNamespacePattern = /\bxmlns(?::[\w.-]+)?\s*=\s*(["'])http:\/\/www\.w3\.org\/(?:2000\/svg|1999\/xlink|XML\/1998\/namespace)\1/g;

function hasLuhnChecksum(value) {
  const digits = value.replace(/\D/g, "");
  let sum = 0;
  let doubleDigit = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (doubleDigit) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleDigit = !doubleDigit;
  }
  return digits.length >= 13 && digits.length <= 19 && !/^(\d)\1+$/.test(digits) && sum % 10 === 0;
}

function hasPhoneNumber(line) {
  const labeled = /\b(?:phone|telephone|mobile|tel)\b/i.test(line);
  for (const match of line.matchAll(phonePattern)) {
    const digits = match[0].replace(/\D/g, "").length;
    if (digits >= (labeled ? 7 : 10) && digits <= 15 && (labeled || /[+().\s-]/.test(match[0]))) {
      return true;
    }
  }
  return false;
}

function hasSecretAssignment(line, permissionAllowed) {
  for (const match of line.matchAll(secretAssignmentPattern)) {
    const rawValue = match[2];
    const value = /^["'`]/.test(rawValue) ? rawValue.slice(1, -1).trim() : rawValue.trim();
    // Only this literal permission value is exempt, never the rest of its line.
    if (permissionAllowed && match[1] === "id-token" && /^(?:write|read|none)$/.test(value)) continue;
    if (value.length < 4 || placeholderPattern.test(value)) continue;
    if (environmentPattern.test(value)) continue;
    if (!/^["'`]/.test(rawValue) && (/^\//.test(value) || /^[A-Za-z_$][\w$]*(?:\.|\[|\()/.test(value))) continue;
    return true;
  }
  return false;
}

function findingTypes(line, permissionAllowed) {
  const types = new Set();
  if (emailPattern.test(line)) types.add("email");
  if (ssnPattern.test(line)) types.add("SSN");
  if (hasPhoneNumber(line)) types.add("phone number");
  if ([...line.matchAll(cardPattern)].some(([match]) => hasLuhnChecksum(match))) types.add("payment card number");
  if (windowsPathPattern.test(line)) types.add("Windows local path");
  if (posixHomePattern.test(line)) types.add("POSIX home path");
  if (privateKeyPattern.test(line)) types.add("private key");
  if (knownSecretPatterns.some((pattern) => pattern.test(line)) ||
      [...line.matchAll(bearerPattern)].some((match) => !placeholderPattern.test(match[1])) ||
      hasSecretAssignment(line, permissionAllowed)) {
    types.add("token/secret");
  }
  return types;
}

function workflowPermissionLines(lines, file) {
  const allowed = new Set();
  if (!/^\.github\/workflows\/[^/]+\.ya?ml$/.test(file)) return allowed;
  const parents = [];
  let scalarIndent = null;
  for (const [index, line] of lines.entries()) {
    if (/^\s*(?:#.*)?$/.test(line)) continue;
    const indent = /^ */.exec(line)[0].length;
    if (scalarIndent !== null && indent > scalarIndent) continue;
    scalarIndent = null;
    while (parents.length && parents.at(-1).indent >= indent) parents.pop();
    const mapping = /^ *(["']?)([\w-]+)\1[ \t]*:[ \t]*(.*)$/.exec(line);
    if (!mapping) continue;
    const [, , key, value] = mapping;
    const path = parents.map((parent) => parent.key);
    const permissionParent = path.length === 1 && path[0] === "permissions" ||
      path.length === 3 && path[0] === "jobs" && path[2] === "permissions";
    const permissionMapping = key === "permissions" &&
      (path.length === 0 || path.length === 2 && path[0] === "jobs");
    if (key === "id-token" && permissionParent || permissionMapping && value.startsWith("{")) {
      allowed.add(index);
    }
    if (/^[|>](?:[+-]?[1-9]?|[1-9][+-]?)(?:\s+#.*)?$/.test(value)) scalarIndent = indent;
    if (/^(?:#.*)?$/.test(value)) parents.push({ key, indent });
  }
  return allowed;
}

export function scanText(text, file) {
  const lines = text.split(/\r\n|[\n\r]/);
  const permissions = workflowPermissionLines(lines, file);
  const findings = [];
  for (const [index, source] of lines.entries()) {
    // Exact public XML namespace declarations in SVGs are harmless. Do not skip the line.
    const line = /\.svg$/i.test(file) ? source.replace(publicSvgNamespacePattern, "") : source;
    for (const type of findingTypes(line, permissions.has(index))) {
      findings.push({ file, line: index + 1, type });
    }
  }
  return findings;
}

const samePath = (a, b) => relative(a, b) === "";
const sameFile = (a, b) => a.dev === b.dev && a.ino === b.ino;

async function checkedPath(root, filePath) {
  let current = root;
  let info = await lstat(current);
  for (const part of ["", ...relative(root, filePath).split(sep).filter(Boolean)]) {
    if (part) current = join(current, part);
    info = await lstat(current);
    if (info.isSymbolicLink() || !samePath(current, await realpath(current))) {
      throw new Error("Unsafe filesystem entry.");
    }
  }
  return info;
}

async function readText(root, filePath) {
  const before = await checkedPath(root, filePath);
  if (!before.isFile()) throw new Error("Expected a regular file.");
  const handle = await open(filePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const opened = await handle.stat();
    const after = await checkedPath(root, filePath);
    if (!opened.isFile() || !sameFile(before, opened) || !sameFile(after, opened)) {
      throw new Error("Filesystem entry changed.");
    }
    const content = await handle.readFile();
    if (content.includes(0)) return null;
    try {
      return decoder.decode(content);
    } catch {
      return null;
    }
  } finally {
    await handle.close();
  }
}

export async function scanPortfolio(directory = rootPath) {
  const initial = await lstat(directory);
  if (initial.isSymbolicLink() || !initial.isDirectory()) throw new Error("Expected a regular directory.");
  const root = await realpath(directory);
  const findings = [];
  async function visit(folder) {
    if (!(await checkedPath(root, folder)).isDirectory()) throw new Error("Expected a regular directory.");
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if ([".git", "node_modules", "target", "_site"].includes(entry.name)) continue;
      const filePath = join(folder, entry.name);
      const file = relative(root, filePath).split(sep).join("/");
      const info = await lstat(filePath);
      // Fail closed on links (including internal and dangling links); never follow them.
      if (info.isSymbolicLink()) {
        findings.push({ file, line: 1, type: "symbolic link" });
      } else if (info.isDirectory()) {
        await visit(filePath);
      } else if (!info.isFile()) {
        findings.push({ file, line: 1, type: "unsupported file type" });
      } else if (!samePath(filePath, scriptPath)) {
        const text = await readText(root, filePath);
        if (text !== null) findings.push(...scanText(text, file));
      }
    }
  }
  await visit(root);
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.type.localeCompare(b.type));
  return findings;
}

export function formatFinding(finding) {
  const file = finding.file.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return `${file}:${finding.line}: ${finding.type}`;
}

async function main() {
  if (process.argv.length > 2) {
    console.error("Usage: node scripts/check-public.mjs");
    process.exitCode = 2;
    return;
  }
  const findings = await scanPortfolio();
  if (findings.length === 0) {
    console.log("No findings.");
    return;
  }
  for (const finding of findings) {
    console.log(formatFinding(finding));
  }
  process.exitCode = 1;
}

const entryPath = process.argv[1] ? await realpath(resolve(process.argv[1])).catch(() => null) : null;
if (entryPath && samePath(entryPath, scriptPath)) {
  main().catch(() => {
    console.error("Scan failed while reading portfolio files.");
    process.exitCode = 2;
  });
}
