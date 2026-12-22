#!/usr/bin/env node
// CLI: node scripts/build-public.mjs [--root <directory>] [--strict]
// API: await buildPublic({ rootDir, strict: false });

import { constants } from "node:fs";
import { lstat, mkdir, open, readdir, rmdir, unlink } from "node:fs/promises";
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const PUBLIC_FILES = Object.freeze([
  "index.html", "404.html", "brief-builder.html", "field-notes.html", "lab.html", "pulse.html", "pulse-queue-lab.html", "statefold.html", "watch-policy-lab.html",
  "shelf-signal.html", "tidepool.html", "tone-lab.html", "rust-demos.html", "ru.html",
  "styles.css", "print.css", "brief-builder.css", "pulse-queue-lab.css", "statefold.css", "watch-policy-lab.css", "script.js", "brief-builder.js", "pulse-queue-lab.js", "statefold.js", "watch-policy-lab.js", "lab.js", "tidepool.js", "tone-lab.js",
  "tools.html", "tools-ru.html", "tools.css", "tools.js",
  "tablecraft.html", "tablecraft.css", "tablecraft.js",
  "diffdesk.html", "diffdesk.css", "diffdesk.js",
  "epoch-desk.html", "epoch-desk.css", "epoch-desk.js",
  "contrast-bench.html", "contrast-bench.css", "contrast-bench.js",
  "scopepad.html", "scopepad.css", "scopepad.js",
  "text-loom.html", "text-loom.css", "text-loom.js",
  "line-patch.html", "line-patch.css", "line-patch.js",
  "outline.html", "outline.css", "outline.js",
  "amortize.html", "amortize.css", "amortize.js",
  "split-ledger.html", "split-ledger.css", "split-ledger.js",
  "daymark.html", "daymark.css", "daymark.js",
  "codepoint.html", "codepoint.css", "codepoint.js",
  "netmask.html", "netmask.css", "netmask.js",
  "radix.html", "radix.css", "radix.js",
  "unitwise.html", "unitwise.css", "unitwise.js",
  "clampcraft.html", "clampcraft.css", "clampcraft.js",
  "cronwell.html", "cronwell.css", "cronwell.js",
  "hueboard.html", "hueboard.css", "hueboard.js",
  "framefit.html", "framefit.css", "framefit.js",
  "statwell.html", "statwell.css", "statwell.js",
  "paperdesk.html", "paperdesk.css", "paperdesk.js",
  "jsondesk.html", "jsondesk.css", "jsondesk.js",
  "pixelpress.html", "pixelpress.css", "pixelpress.js",
  "setwise.html", "setwise.css", "setwise.js",
  "subshift.html", "subshift.css", "subshift.js",
  "calforge.html", "calforge.css", "calforge.js",
  "specwise.html", "specwise.css", "specwise.js", "scripts/specwise.browser.mjs", "scripts/specwise.test.mjs",
  "semview.html", "semview.css", "semview.js", "scripts/semview.browser.mjs", "scripts/semview.test.mjs",
  "hashmark.html", "hashmark.css", "hashmark.js", "scripts/hashmark.browser.mjs", "scripts/hashmark.test.mjs",
  "headerwise.html", "headerwise.css", "headerwise.js", "scripts/headerwise.browser.mjs", "scripts/headerwise.test.mjs",
  "cookie-lens.html", "cookie-lens.css", "cookie-lens.js", "scripts/cookie-lens.browser.mjs", "scripts/cookie-lens.test.mjs",
  "header-diff.html", "header-diff.css", "header-diff.js", "scripts/header-diff.browser.mjs", "scripts/header-diff.test.mjs",
  "cache-map.html", "cache-map.css", "cache-map.js", "scripts/cache-map.browser.mjs", "scripts/cache-map.test.mjs",
  "claimview.html", "claimview.css", "claimview.js", "scripts/claimview.browser.mjs", "scripts/claimview.test.mjs",
  "policylens.html", "policylens.css", "policylens.js", "scripts/policylens.browser.mjs", "scripts/policylens.test.mjs",
  "link-ledger.html", "link-ledger.css", "link-ledger.js", "scripts/link-ledger.browser.mjs", "scripts/link-ledger.test.mjs",
  "column-atlas.html", "column-atlas.css", "column-atlas.js", "scripts/column-atlas.browser.mjs", "scripts/column-atlas.test.mjs",
  "pointer-studio.html", "pointer-studio.css", "pointer-studio.js", "scripts/pointer-studio.browser.mjs", "scripts/pointer-studio.test.mjs",
  "url-works.html", "url-works.css", "url-works.js",
  "bytewise.html", "bytewise.css", "bytewise.js",
  "regex-lens.html", "regex-lens.css", "regex-lens.js", "regex-lens-worker.js",
  "favicon.svg", "site.webmanifest",
]);
export const REQUIRED_FILES = Object.freeze(["index.html", "styles.css", "script.js"]);
export const GENERATED_MARKER = ".build-public-generated";

const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const markerText = "github-portfolio/scripts/build-public.mjs generated directory v1\n";
const required = new Set(REQUIRED_FILES);

function inside(root, name) {
  const target = resolve(root, name);
  const rel = relative(root, target);
  if (!rel || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error("Path escapes the generated directory.");
  }
  return target;
}

async function statIfPresent(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function realDirectory(path) {
  let current = parse(path).root;
  const parts = relative(current, path).split(sep).filter(Boolean);
  for (const part of ["", ...parts]) {
    current = join(current, part);
    const info = await lstat(current);
    if (info.isSymbolicLink()) throw new Error("Symlinks are not allowed in directory paths.");
    if (!info.isDirectory()) throw new Error("Expected a real directory.");
  }
}

function sameEntry(left, right) {
  return left.dev === right.dev && left.ino === right.ino && left.mode === right.mode;
}

async function snapshot(path, info, label) {
  if (info.isSymbolicLink()) throw new Error(`Symlinks are not allowed: ${label}`);
  if (!info.isFile()) throw new Error(`Expected a regular file: ${label}`);
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || !sameEntry(info, opened)) {
      throw new Error(`File changed while reading: ${label}`);
    }
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}

async function verifyMarker(outputDir) {
  await realDirectory(outputDir);
  const marker = inside(outputDir, GENERATED_MARKER);
  const info = await statIfPresent(marker);
  if (!info) throw new Error(`Refusing to clean _site without ${GENERATED_MARKER}.`);
  if (info.size !== Buffer.byteLength(markerText) && !info.isSymbolicLink()) {
    throw new Error("Refusing to clean _site: invalid generated marker.");
  }
  const content = await snapshot(marker, info, GENERATED_MARKER);
  if (!content.equals(Buffer.from(markerText))) {
    throw new Error("Refusing to clean _site: invalid generated marker.");
  }
}

async function cleanupPlan(outputDir, directory = outputDir, entries = []) {
  for (const name of (await readdir(directory)).sort()) {
    if (directory === outputDir && name === GENERATED_MARKER) continue;
    const path = inside(outputDir, relative(outputDir, join(directory, name)));
    const info = await lstat(path);
    if (info.isSymbolicLink()) throw new Error("Symlinks are not allowed in _site.");
    if (info.isDirectory()) await cleanupPlan(outputDir, path, entries);
    else if (!info.isFile()) throw new Error("Non-regular entries are not allowed in _site.");
    entries.push({ path, info });
  }
  return entries;
}

async function writeNew(path, content) {
  await mkdir(dirname(path), { recursive: true });
  await realDirectory(dirname(path));
  const handle = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL
    | (constants.O_NOFOLLOW ?? 0), 0o644);
  try {
    await handle.writeFile(content);
  } finally {
    await handle.close();
  }
}

/** Copy the fixed allowlist to rootDir/_site. No other scripts are executed.
 * Existing output must have an intact ownership marker. All source files and
 * output entries are checked before cleanup; optional files may be absent.
 * The hidden marker is build metadata; Pages artifact uploads omit hidden files.
 */
export async function buildPublic({ rootDir = defaultRoot, strict = false } = {}) {
  if (typeof rootDir !== "string" || !rootDir.trim()) throw new TypeError("rootDir must be a nonempty path.");
  if (typeof strict !== "boolean") throw new TypeError("strict must be a boolean.");
  const root = resolve(rootDir);
  await realDirectory(root);
  const outputDir = inside(root, "_site");
  const sources = [];
  const missingOptional = [];
  for (const name of PUBLIC_FILES) {
    const path = inside(root, name);
    const info = await statIfPresent(path);
    if (!info) {
      if (required.has(name) || strict) throw new Error(`Missing required public file: ${name}`);
      missingOptional.push(name);
      continue;
    }
    sources.push({ name, content: await snapshot(path, info, name) });
  }

  const existing = await statIfPresent(outputDir);
  if (existing) {
    if (existing.isSymbolicLink()) throw new Error("Symlinks are not allowed: _site");
    if (!existing.isDirectory()) throw new Error("_site must be a generated directory.");
    await verifyMarker(outputDir);
    const entries = await cleanupPlan(outputDir);
    await verifyMarker(outputDir);
    for (const entry of entries) {
      const path = inside(outputDir, relative(outputDir, entry.path));
      await realDirectory(dirname(path));
      const current = await lstat(path);
      if (current.isSymbolicLink() || !sameEntry(entry.info, current)) {
        throw new Error("An entry in _site changed before cleanup.");
      }
      if (current.isDirectory()) await rmdir(path);
      else await unlink(path);
    }
  } else {
    await realDirectory(root);
    await mkdir(outputDir);
    await writeNew(inside(outputDir, GENERATED_MARKER), markerText);
  }

  for (const { name, content } of sources) {
    await writeNew(inside(outputDir, name), content);
  }
  return { outputDir, files: sources.map(({ name }) => name), missingOptional };
}

const usage = `Usage: node scripts/build-public.mjs [--root <directory>] [--strict]
       node scripts/build-public.mjs --help

Default root: the directory containing this script's scripts/ folder.
Output: <root>/_site/; only the fixed allowlist plus a hidden ownership marker.
Required: ${REQUIRED_FILES.join(", ")}
Optional: ${PUBLIC_FILES.filter((name) => !required.has(name)).join(", ")}
--strict  Require every allowlisted file instead of skipping missing optional files.
An existing _site is cleaned only with its intact ${GENERATED_MARKER} marker.
Symlinks are rejected. Privacy scanning and smoke tests are separate CI steps.
Upload _site/ with hidden files excluded (the Pages upload default).
API: import { buildPublic } from "./scripts/build-public.mjs";
     await buildPublic({ rootDir: ".", strict: false });`;

async function main(args) {
  let rootDir = defaultRoot;
  let strict = false;
  let help = false;
  let hasRoot = false;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--help" || arg === "-h") help = true;
    else if (arg === "--strict") strict = true;
    else if (arg === "--root" && !hasRoot && args[index + 1] && !args[index + 1].startsWith("-")) {
      rootDir = args[++index];
      hasRoot = true;
    } else throw new Error("Invalid arguments. Use --help for usage.");
  }
  if (help) {
    console.log(usage);
    return;
  }
  const result = await buildPublic({ rootDir, strict });
  console.log(`Built ${result.files.length} public files in _site/.`);
  if (result.missingOptional.length) console.log(`Skipped optional: ${result.missingOptional.join(", ")}`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`Public build failed: ${error.code ? `filesystem error ${error.code}` : error.message}`);
    process.exitCode = 1;
  });
}
