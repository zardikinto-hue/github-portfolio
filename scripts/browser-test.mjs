#!/usr/bin/env node
// Optional browser verification; never builds, installs or downloads a browser.
// BROWSER_EXECUTABLE_PATH overrides channel chrome. PUPPETEER_MODULE_PATH
// optionally resolves an existing installation. Captures require an explicit
// PORTFOLIO_CAPTURE_DIR outside this project, inside the system temporary tree.
import { constants } from "node:fs";
import { lstat, mkdir, open, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { GENERATED_MARKER, PUBLIC_FILES } from "./build-public.mjs";
import tools from "./tools.browser.mjs";
import tablecraft from "./tablecraft.browser.mjs";
import diffdesk from "./diffdesk.browser.mjs";
import epochDesk from "./epoch-desk.browser.mjs";
import contrastBench from "./contrast-bench.browser.mjs";
import scopepad from "./scopepad.browser.mjs";
import textLoom from "./text-loom.browser.mjs";
import urlWorks from "./url-works.browser.mjs";
import bytewise from "./bytewise.browser.mjs";
import regexLens from "./regex-lens.browser.mjs";
import linePatch from "./line-patch.browser.mjs";
import outline from "./outline.browser.mjs";
import amortize from "./amortize.browser.mjs";
import splitLedger from "./split-ledger.browser.mjs";
import daymark from "./daymark.browser.mjs";
import codepoint from "./codepoint.browser.mjs";
import netmask from "./netmask.browser.mjs";
import radix from "./radix.browser.mjs";
import unitwise from "./unitwise.browser.mjs";
import clampcraft from "./clampcraft.browser.mjs";
import cronwell from "./cronwell.browser.mjs";
import hueboard from "./hueboard.browser.mjs";
import framefit from "./framefit.browser.mjs";
import statwell from "./statwell.browser.mjs";
import paperdesk from "./paperdesk.browser.mjs";
import jsondesk from "./jsondesk.browser.mjs";
import pixelpress from "./pixelpress.browser.mjs";
import setwise from "./setwise.browser.mjs";
import subshift from "./subshift.browser.mjs";
import calforge from "./calforge.browser.mjs";
import specwise from "./specwise.browser.mjs";
import semview from "./semview.browser.mjs";
import hashmark from "./hashmark.browser.mjs";
import headerwise from "./headerwise.browser.mjs";
import claimview from "./claimview.browser.mjs";
import policylens from "./policylens.browser.mjs";
import linkLedger from "./link-ledger.browser.mjs";
import columnAtlas from "./column-atlas.browser.mjs";
import pointerStudio from "./pointer-studio.browser.mjs";
import cookieLens from "./cookie-lens.browser.mjs";
import headerDiff from "./header-diff.browser.mjs";
import cacheMap from "./cache-map.browser.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const site = join(root, "_site");
const markerText = "github-portfolio/scripts/build-public.mjs generated directory v1\n";
const allWidths = [360, 768, 1440];
let widths = allWidths;
const applications = new Map([
  ["tools.html", tools], ["tools-ru.html", tools], ["tablecraft.html", tablecraft],
  ["diffdesk.html", diffdesk], ["epoch-desk.html", epochDesk],
  ["contrast-bench.html", contrastBench], ["scopepad.html", scopepad],
  ["text-loom.html", textLoom], ["url-works.html", urlWorks],
  ["bytewise.html", bytewise], ["regex-lens.html", regexLens],
  ["line-patch.html", linePatch], ["outline.html", outline], ["amortize.html", amortize],
  ["split-ledger.html", splitLedger], ["daymark.html", daymark], ["codepoint.html", codepoint],
  ["netmask.html", netmask], ["radix.html", radix], ["unitwise.html", unitwise],
  ["clampcraft.html", clampcraft], ["cronwell.html", cronwell],
  ["hueboard.html", hueboard], ["framefit.html", framefit],
  ["statwell.html", statwell], ["paperdesk.html", paperdesk],
  ["jsondesk.html", jsondesk], ["pixelpress.html", pixelpress], ["setwise.html", setwise],
  ["subshift.html", subshift], ["calforge.html", calforge],
  ["specwise.html", specwise], ["semview.html", semview], ["hashmark.html", hashmark], ["headerwise.html", headerwise], ["cookie-lens.html", cookieLens], ["header-diff.html", headerDiff], ["cache-map.html", cacheMap], ["claimview.html", claimview], ["policylens.html", policylens], ["link-ledger.html", linkLedger], ["column-atlas.html", columnAtlas], ["pointer-studio.html", pointerStudio],
]);
const pages = ["index.html", "ru.html", "brief-builder.html", "pulse-queue-lab.html", "statefold.html", "watch-policy-lab.html", "lab.html", "tidepool.html", "tone-lab.html", ...applications.keys()];
const mime = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json; charset=utf-8"
};
class Failure extends Error {}
function check(ok, label) { if (!ok) throw new Failure(label); }
const inside = (parent, child) => {
  const rel = relative(parent, child);
  return rel === "" || rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
};
const delay = (ms) => new Promise((done) => setTimeout(done, ms));
async function bounded(promise, ms, label = "operation-deadline") {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Failure(label)), ms);
    })]);
  } finally { clearTimeout(timer); }
}
function safeReason(error) {
  if (error instanceof Failure) return error.message;
  const method = /Protocol error \(([A-Za-z.]+)\)/.exec(error?.message || '')?.[1];
  return error?.name === "TimeoutError" ? "browser-timeout" : `browser-operation-failed-${/^[A-Za-z]+Error$/.test(error?.name) ? error.name : 'unknown'}${method ? `-${method}` : ''}`;
}

async function snapshot(name) {
  const path = join(site, name);
  const before = await lstat(path);
  check(!before.isSymbolicLink() && before.isFile(), "generated-file-not-regular");
  check(before.size <= 2 * 1024 * 1024, "generated-file-too-large");
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = await handle.stat();
    const after = await lstat(path);
    check(opened.isFile() && !after.isSymbolicLink() &&
      before.dev === opened.dev && before.ino === opened.ino &&
      after.dev === opened.dev && after.ino === opened.ino, "generated-file-changed");
    return await handle.readFile();
  } finally { await handle.close(); }
}

async function generatedFiles() {
  let info;
  try { info = await lstat(site); } catch { throw new Failure("generated-site-missing; run build separately when ready"); }
  check(info.isDirectory() && !info.isSymbolicLink(), "generated-site-not-regular");
  check(relative(site, await realpath(site)) === "", "generated-site-path-is-linked");
  let marker;
  try { marker = await snapshot(GENERATED_MARKER); } catch { throw new Failure("generated-ownership-marker-unreadable"); }
  check(marker.equals(Buffer.from(markerText)), "generated-ownership-marker-invalid");
  const files = new Map();
  for (const name of PUBLIC_FILES) {
    check(/^(?:[a-z0-9.-]+\/)*[a-z0-9.-]+$/.test(name) && !name.startsWith("."), "unexpected-public-allowlist-path");
    try { files.set(`/${name}`, await snapshot(name)); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  check((await snapshot(GENERATED_MARKER)).equals(marker), "generated-ownership-marker-changed");
  check(pages.every((name) => files.has(`/${name}`)), "generated-test-page-missing");
  return files;
}

function staticServer(files) {
  const server = createServer((request, response) => {
    const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
    const host = `127.0.0.1:${server.address().port}`;
    if (request.headers.host !== host) { response.writeHead(403, headers); response.end(); return; }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { ...headers, Allow: "GET, HEAD" }); response.end(); return;
    }
    // Exact origin-form keys only: no decoding, filesystem joins or fallback.
    const raw = (request.url ?? "").split("?", 1)[0];
    const path = raw === "/" ? "/index.html" : raw;
    const content = files.get(path);
    if (!content) { response.writeHead(404, headers); response.end(); return; }
    response.writeHead(200, { ...headers, "Content-Type": mime[extname(path)] ?? "application/octet-stream", "Content-Length": content.length });
    response.end(request.method === "HEAD" ? undefined : content);
  });
  server.requestTimeout = 3000;
  server.headersTimeout = 3000;
  server.keepAliveTimeout = 500;
  return server;
}

async function verifyServer(origin) {
  for (const path of ["/package.json", "/scripts/browser-test.mjs", "/.git/config", "/.env", `/${GENERATED_MARKER}`, "/projects/pulse-core/src/lib.rs", "/%2e%2e/package.json", "/%69ndex.html"]) {
    const response = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(2000), redirect: "error" });
    check(response.status === 404, "server-served-nonpublic-path");
    await response.arrayBuffer();
  }
  const head = await fetch(`${origin}/`, { method: "HEAD", signal: AbortSignal.timeout(2000) });
  check(head.status === 200 && head.headers.get("content-type")?.startsWith("text/html"), "server-head-failed");
  const post = await fetch(`${origin}/`, { method: "POST", signal: AbortSignal.timeout(2000) });
  check(post.status === 405, "server-accepted-write-method");
  await post.arrayBuffer();
}

async function captureDirectory() {
  const value = process.env.PORTFOLIO_CAPTURE_DIR;
  if (!value) return null;
  check(isAbsolute(value), "capture-directory-must-be-absolute");
  const path = resolve(value);
  const temporary = await realpath(tmpdir());
  check(inside(temporary, path) && !inside(root, path), "capture-directory-must-be-external-temporary");
  await mkdir(path, { recursive: true });
  const actual = await realpath(path);
  check(inside(temporary, actual) && !inside(root, actual), "capture-directory-must-be-external-temporary");
  return actual;
}

// Wrap native methods, preserving their receiver, arguments, return values and
// actual audio graph. No fake context, oscillator, clock or ended event.
function instrumentAudio() {
  const probe = { records: [], trustedGestures: 0, spaceRepeats: 0, blurs: 0, hidden: 0, overflow: false };
  Object.defineProperty(window, "__portfolioAudio", { value: probe });
  for (const type of ["pointerdown", "keydown"]) {
    window.addEventListener(type, (event) => {
      if (event.isTrusted) probe.trustedGestures += 1;
      if (event.isTrusted && event.type === "keydown" && event.code === "Space" && event.repeat) probe.spaceRepeats += 1;
    }, true);
  }
  window.addEventListener("blur", () => { probe.blurs += 1; });
  document.addEventListener("visibilitychange", () => { if (document.hidden) probe.hidden += 1; });
  if (!window.OscillatorNode || !window.AudioNode) return;
  const records = new WeakMap();
  const start = OscillatorNode.prototype.start;
  const stop = OscillatorNode.prototype.stop;
  const disconnect = AudioNode.prototype.disconnect;
  OscillatorNode.prototype.start = function (...args) {
    const result = Reflect.apply(start, this, args);
    const record = {
      native: this instanceof OscillatorNode,
      running: this.context.state === "running",
      activated: navigator.userActivation.isActive,
      start: Math.max(this.context.currentTime, Number(args[0]) || 0),
      wallStart: performance.now(), stops: [], ended: null, wallEnd: null, disconnected: false
    };
    if (probe.records.length >= 128) probe.overflow = true;
    else probe.records.push(record);
    records.set(this, record);
    this.addEventListener("ended", () => {
      record.ended = this.context.currentTime;
      record.wallEnd = performance.now();
    }, { once: true });
    return result;
  };
  OscillatorNode.prototype.stop = function (...args) {
    const result = Reflect.apply(stop, this, args);
    const record = records.get(this);
    if (record) record.stops.push(Math.max(this.context.currentTime, Number(args[0]) || 0));
    return result;
  };
  AudioNode.prototype.disconnect = function (...args) {
    const result = Reflect.apply(disconnect, this, args);
    const record = records.get(this);
    if (record) record.disconnected = true;
    return result;
  };
}

const wait = (page, fn, ...args) => page.waitForFunction(fn, { polling: 50, timeout: 3500 }, ...args);
async function rangeKey(page, selector, key, expected, output) {
  await page.focus(selector);
  await page.keyboard.press(key);
  check(await page.$eval(selector, (node, value) => node.value === String(value), expected), "range-keyboard-value");
  if (output) check(await page.$eval(output, (node, value) => node.value.includes(String(value)), expected), "range-output-value");
}

async function menus(page, publicPaths) {
  await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: "instant" }));
  check(await page.evaluate((paths) => {
    const links = [...document.querySelectorAll("header a[href]")];
    return links.length > 0 && links.every((node) => {
      const url = new URL(node.href);
      const rect = node.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return url.origin === location.origin && paths.includes(url.pathname) &&
        (!url.hash || url.pathname !== location.pathname || document.getElementById(decodeURIComponent(url.hash.slice(1)))) &&
        rect.width > 0 && rect.height > 0 && rect.left >= -1 && rect.right <= innerWidth + 1 &&
        !!hit && (hit === node || node.contains(hit));
    }) && [...document.querySelectorAll("header nav")].every((node) => node.getAttribute("aria-label")?.trim());
  }, publicPaths), "menu-links-not-reachable-or-not-local");
  const first = await page.$("header a[href]");
  await first.focus();
  check(await first.evaluate((node) => node === document.activeElement && getComputedStyle(node).outlineStyle !== "none"), "menu-keyboard-focus");
  if (await page.$('header a[href="#work"]')) {
    await page.click('header a[href="#work"]');
    await wait(page, () => location.hash === "#work");
  }
}

async function filters(page) {
  await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: "instant" }));
  for (const [value, count] of [["all", 9], ["rust", 4], ["web", 4], ["worlds", 2]]) {
    await page.click(`.filter[data-filter="${value}"]`);
    await wait(page, (expected) => {
      const selected = [...document.querySelectorAll('.filter[aria-pressed="true"]')];
      const status = document.querySelector("#filter-status").textContent;
      const counts = status.match(/\d+/g) ?? [];
      return selected.length === 1 && selected[0].dataset.filter === expected.value && counts.includes(String(expected.count));
    }, { value, count });
    check(await page.evaluate(({ value, count }) => {
      const visible = [...document.querySelectorAll(".project")].filter((node) => getComputedStyle(node).display !== "none");
      const selected = [...document.querySelectorAll('.filter[aria-pressed="true"]')];
      return visible.length === count && selected.length === 1 && selected[0].dataset.filter === value &&
        visible.every((node) => value === "all" || node.dataset.category.split(" ").includes(value)) &&
        (document.querySelector("#filter-status").textContent.match(/\d+/g) ?? []).includes(String(count));
    }, { value, count }), "filter-result-count-or-announcement");
  }
  await page.click('.filter[data-filter="all"]');
  await page.click("#motion-toggle");
  check(await page.$eval("#motion-toggle", (node) => node.getAttribute("aria-pressed") === "true" && document.body.classList.contains("motion-paused")), "portfolio-pause");
  await page.click("#motion-toggle");
  check(await page.$eval("#motion-toggle", (node) => node.getAttribute("aria-pressed") === "false"), "portfolio-resume");
}

async function signal(page) {
  await wait(page, () => !document.querySelector("#signal-controls").disabled);
  await page.click("#pause");
  check(await page.$eval("#pause", (node) => node.getAttribute("aria-pressed") === "true"), "signal-pause");
  const still = await page.$eval("#signal-trace", (node) => node.getAttribute("d"));
  await delay(180);
  check(await page.$eval("#signal-trace", (node, value) => node.getAttribute("d") === value, still), "signal-pause-did-not-hold");
  await rangeKey(page, "#intensity", "Home", 0, "#intensity-value");
  check(await page.$eval("#signal-trace", (node) => [...node.getAttribute("d").matchAll(/[ML][\d.]+,([\d.]+)/g)].every((match) => Number(match[1]) === 180)), "signal-zero-not-flat");
  await rangeKey(page, "#intensity", "End", 100, "#intensity-value");
  const shapes = [];
  for (const mode of ["steady", "pulse", "drift"]) {
    await page.select("#mode", mode);
    shapes.push(await page.$eval("#signal-trace", (node) => node.getAttribute("d")));
    check(await page.$eval("#signal-status", (node, value) => node.textContent.toLowerCase().includes(value) && node.textContent.includes("100%"), mode), "signal-live-status");
  }
  check(new Set(shapes).size === 3, "signal-modes-not-distinct");
  await page.click("#pause");
  await wait(page, (old) => document.querySelector("#signal-trace").getAttribute("d") !== old, shapes.at(-1));
  await page.click("#reset");
  check(await page.evaluate(() => document.querySelector("#intensity").value === "60" && document.querySelector("#mode").value === "steady" && document.querySelector("#pause").getAttribute("aria-pressed") === "false" && document.querySelector("#signal-status").textContent.includes("Reset")), "signal-reset");
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await wait(page, () => document.querySelector("#pause").getAttribute("aria-pressed") === "true");
  await page.click("#reset");
  check(await page.$eval("#pause", (node) => node.getAttribute("aria-pressed") === "true"), "signal-reduced-motion-reset");
}

async function tidepool(page) {
  await page.click("#pause");
  check(await page.$eval("#pause", (node) => node.getAttribute("aria-pressed") === "true"), "tidepool-pause");
  await page.click("#reset");
  for (let index = 0; index < 8; index += 1) {
    await page.click("#feed");
    const count = await page.$eval("#particle-count", (node) => Number(node.textContent));
    check(count === Math.min((index + 1) * 6, 30), "tidepool-particle-cap");
  }
  await page.click("#reset");
  check(await page.$eval("#particle-count", (node) => Number(node.textContent) === 0), "tidepool-reset");
  await page.focus("#tidepool-canvas");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  check(await page.$eval("#particle-count", (node) => Number(node.textContent) === 12), "tidepool-keyboard-feed");
  await page.click("#pause");
  check(await page.$eval("#pause", (node) => node.getAttribute("aria-pressed") === "false"), "tidepool-resume");
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await page.reload({ waitUntil: "networkidle0" });
  check(await page.$eval("#pause", (node) => node.getAttribute("aria-pressed") === "true"), "tidepool-reduced-motion");
}

async function briefBuilder(page) {
  await page.focus("#project-title");
  await page.keyboard.type("Signal Cart");
  await page.focus("#audience");
  await page.keyboard.type("Small teams");
  await page.focus("#problem");
  await page.keyboard.type("Important notes get lost.");
  check(await page.$eval("#preview-title-text", (node) => node.textContent === "Signal Cart"), "brief-live-title");
  check(await page.$eval("#preview-problem", (node) => node.textContent.includes("Important notes get lost.")), "brief-live-problem");
  await page.click("#load-example");
  check(await page.$eval("#preview-title-text", (node) => node.textContent === "Harbor Notes"), "brief-example");
  await page.click("#clear-form");
  check(await page.$eval("#preview-title-text", (node) => node.textContent === "Untitled project"), "brief-clear");
  check(await page.$eval("#form-status", (node) => node.textContent.includes("Start with one sentence")), "brief-clear-status");
}

async function statefold(page) {
  await page.evaluate(() => {
    const file = new File(['# Harbor Notes\n\n> For: Field teams\n\n## Problem\nNotes disappear.\n\n## Approach\nCapture one useful change.\n\n## Outcome\nThe next person can act.\n\n## Constraints\nKeep it local.\n'], 'harbor-notes.md', { type: 'text/markdown' });
    const input = document.querySelector('#brief-file');
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await wait(page, () => document.querySelector('#preview-title').textContent.includes('Harbor Notes'));
  check(await page.$eval('#preview-actor', (node) => node.textContent === 'Field teams'), 'statefold-import');
  check(await page.$eval('#preview-before', (node) => node.textContent === 'Notes disappear.'), 'statefold-import-problem');
  await page.click('#load-example');
  check(await page.$eval('#preview-title', (node) => node.textContent === 'Capture one observation'), 'statefold-example');
  await page.click('#clear-form');
  check(await page.$eval('#preview-title', (node) => node.textContent === 'Capture one observation'), 'statefold-clear-placeholder');
  check(await page.$eval('#form-status', (node) => node.textContent.includes('Start with one moment')), 'statefold-clear-status');
}

async function policyLab(page) {
  await page.click('#failure');
  check(await page.$eval('#next-due', (node) => node.textContent === '3'), 'policy-failure-backoff');
  check(await page.$eval('#health', (node) => node.textContent === 'unhealthy'), 'policy-failure-health');
  await page.click('#failure');
  check(await page.$eval('#next-due', (node) => node.textContent === '3'), 'policy-not-due-state');
  await page.click('#advance-due');
  await page.click('#success-ready');
  check(await page.$eval('#health', (node) => node.textContent === 'healthy'), 'policy-success-health');
  await page.click('#pause');
  check(await page.$eval('#schedule', (node) => node.textContent === 'paused'), 'policy-paused');
  await page.click('#advance');
  await page.click('#resume');
  check(await page.$eval('#schedule', (node) => node.textContent !== 'paused'), 'policy-resumed');
  await page.click('#reset');
  check(await page.$eval('#tick', (node) => node.textContent === '0' && document.querySelector('#event-list').textContent.includes('No transitions')), 'policy-reset');
}

async function queueLab(page) {
  const current = async (title, label) => check(await page.$eval('#current-label', (node, expected) => node.textContent === expected, title), label);
  const order = () => page.$$eval('#track-list strong', (nodes) => nodes.map((node) => node.textContent));
  const select = (title) => page.click(`#track-list button[aria-label="Select ${title}"]`);
  const original = await order();
  check(await page.$eval('#toggle-favorite', (node) => node.disabled), 'queue-empty-selection-favorite-disabled');
  await page.click('#previous');
  await current('Nothing selected', 'queue-previous-before-selection');
  await page.click('#next');
  await current('Soft Signal', 'queue-first-track');
  await page.click('#next');
  await current('Blue Hour', 'queue-next-track');
  await page.select('#repeat-mode', 'one');
  await page.click('#next');
  await current('Blue Hour', 'queue-repeat-one-next');
  await page.click('#previous');
  await current('Blue Hour', 'queue-repeat-one-previous');
  await page.select('#repeat-mode', 'all');
  await select('Soft Signal');
  await page.click('#previous');
  await current('Quiet Rooms', 'queue-repeat-all-previous-wrap');
  await page.click('#next');
  await current('Soft Signal', 'queue-repeat-all-next-wrap');
  await select('Blue Hour');
  await page.click('#shuffle');
  const shuffled = await order();
  check(JSON.stringify(shuffled) === JSON.stringify(['Soft Signal', 'Blue Hour', 'Open Road', 'Quiet Rooms', 'Small Satellites']), 'queue-shuffle-matches-rust-seed-42');
  check(shuffled.length === 5 && new Set(shuffled).size === 5 && shuffled[0] === 'Soft Signal' && shuffled[1] === 'Blue Hour', 'queue-shuffle-preserves-history-and-tracks');
  await current('Blue Hour', 'queue-shuffle-preserves-current');
  await page.click('#shuffle');
  check(JSON.stringify(await order()) === JSON.stringify(shuffled), 'queue-shuffle-same-seed');
  await page.$eval('#shuffle-seed', (node) => { node.value = '-1'; });
  await page.click('#shuffle');
  check(JSON.stringify(await order()) === JSON.stringify(shuffled) && await page.$eval('#queue-message', (node) => node.textContent.includes('seed')), 'queue-invalid-seed-preserves-state');
  await page.$eval('#shuffle-seed', (node) => { node.value = '42'; });
  await page.click('#clear-shuffle');
  check(JSON.stringify(await order()) === JSON.stringify(original), 'queue-clear-shuffle');
  await current('Blue Hour', 'queue-clear-shuffle-preserves-current');
  await page.click('#toggle-favorite');
  check(await page.$eval('#favorite-list', (node) => node.textContent.includes('Blue Hour')), 'queue-local-favorite');
  check(await page.$eval('#toggle-favorite', (node) => node.getAttribute('aria-pressed') === 'true'), 'queue-favorite-accessible-state');
  await select('Quiet Rooms');
  await page.click('#toggle-favorite');
  await page.click('#toggle-favorite');
  await select('Soft Signal');
  await page.click('#toggle-favorite');
  await page.click('#import-favorites');
  check(await page.$eval('#favorite-list', (node) => node.textContent.includes('Blue Hour') && !node.textContent.includes('Quiet Rooms') && !node.textContent.includes('Soft Signal')), 'queue-import-preserves-local-additions-and-exclusions');
  check(await page.$eval('#toggle-favorite', (node) => node.getAttribute('aria-pressed') === 'false'), 'queue-favorite-exclusion-accessible-state');
  await page.click('#toggle-favorite');
  check(await page.$eval('#favorite-list', (node) => node.textContent.includes('Soft Signal')), 'queue-favorite-again-clears-exclusion');
  await page.select('#repeat-mode', 'off');
  await page.click('#previous');
  await current('Soft Signal', 'queue-repeat-off-start');
  await select('Quiet Rooms');
  await page.click('#next');
  await current('Quiet Rooms', 'queue-repeat-off-end');
  await page.focus('#track-list button[aria-label="Select Blue Hour"]');
  await page.keyboard.press('Enter');
  await current('Blue Hour', 'queue-keyboard-selection');
  check(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Select Blue Hour' && document.activeElement?.getAttribute('aria-current') === 'true'), 'queue-selection-keeps-focus');
}

async function audio(page, context) {
  check(await page.evaluate(() => !!window.OscillatorNode && !!window.__portfolioAudio), "native-audio-unavailable");
  check(await page.evaluate(() => window.__portfolioAudio.records.length === 0), "audio-started-without-gesture");
  await rangeKey(page, "#frequency", "Home", 110, "#frequency-value");
  await rangeKey(page, "#frequency", "End", 880, "#frequency-value");
  await rangeKey(page, "#volume", "Home", 0, "#volume-value");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");

  async function begin(kind, tone, expected) {
    await page.select("#tone", tone);
    const first = await page.evaluate(() => window.__portfolioAudio.records.length);
    await page.focus("#play");
    if (kind === "pointer") {
      const button = await page.$("#play");
      await button.scrollIntoView();
      const rect = await button.boundingBox();
      await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
      await page.mouse.down();
    } else await page.keyboard.down(kind);
    await wait(page, (offset) => window.__portfolioAudio.records.length > offset && document.querySelector("#stage").dataset.playing === "true", first);
    const started = await page.evaluate((offset) => window.__portfolioAudio.records.slice(offset), first);
    check(started.length === expected && started.every((record) => record.native && record.running && record.activated && record.stops.length === 1 && record.stops[0] - record.start <= 2.001), "audio-native-start-or-safety-deadline");
    return first;
  }
  async function ended(first, maximum = false) {
    await wait(page, (offset) => {
      const records = window.__portfolioAudio.records.slice(offset);
      return records.length > 0 && records.every((record) => record.ended !== null && record.disconnected) && document.querySelector("#stage").dataset.playing === "false";
    }, first);
    const records = await page.evaluate((offset) => window.__portfolioAudio.records.slice(offset), first);
    check(records.every((record) => record.ended - record.start <= 2.25 && record.stops.every((at) => at - record.start <= 2.001)), "audio-exceeded-two-second-deadline");
    if (maximum) check(records.every((record) => record.stops.length === 1 && record.ended - record.start >= 1.8), "audio-max-duration-not-exercised");
    else check(records.every((record) => record.stops.length >= 2 && record.wallEnd - record.wallStart < 1500), "audio-release-not-effective");
  }

  let first = await begin("pointer", "sine", 2);
  await page.mouse.move(2, 2);
  await page.mouse.up();
  await ended(first);

  first = await begin("Space", "rounded", 1);
  await page.click("#stop");
  await page.keyboard.up("Space");
  await ended(first);

  first = await begin("pointer", "airy", 3);
  const beforeFocus = await page.evaluate(() => window.__portfolioAudio.blurs + window.__portfolioAudio.hidden);
  const other = await context.newPage();
  try {
    await other.bringToFront();
    await wait(page, (before) => window.__portfolioAudio.blurs + window.__portfolioAudio.hidden > before, beforeFocus);
    await ended(first);
  } finally {
    await other.close();
    await page.bringToFront();
    await page.mouse.up();
  }

  first = await begin("Space", "rounded", 1);
  await page.focus("#frequency");
  await page.keyboard.up("Space");
  await ended(first);

  first = await begin("Enter", "rounded", 1);
  await page.keyboard.up("Enter");
  await ended(first);

  first = await begin("Space", "sine", 2);
  try {
    await ended(first, true);
    // Keep Space held beyond the natural deadline, then send real repeat
    // keydowns. Its final keyup must not synthesize a second native click.
    await delay(220);
    for (let index = 0; index < 4; index += 1) {
      await page.keyboard.down("Space");
      await delay(35);
    }
    check(await page.evaluate((offset) => window.__portfolioAudio.records.length === offset + 2 && window.__portfolioAudio.spaceRepeats >= 4, first), "audio-space-repeat-restarted-sources");
    const beforeRelease = await page.evaluate(() => window.__portfolioAudio.records.length);
    await page.keyboard.up("Space");
    await delay(450);
    check(await page.evaluate((count) => window.__portfolioAudio.records.length === count && window.__portfolioAudio.records.every((record) => record.ended !== null) && document.querySelector("#stage").dataset.playing === "false", beforeRelease), "audio-space-keyup-restarted-sources");
  } finally { await page.keyboard.up("Space"); }
  check(await page.evaluate(() => !window.__portfolioAudio.overflow && window.__portfolioAudio.trustedGestures >= 5 && window.__portfolioAudio.records.every((record) => record.ended !== null && record.disconnected)), "audio-gesture-or-cleanup");
}

async function layout(page) {
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1), "horizontal-overflow");
  check(await page.evaluate(() => [...document.querySelectorAll('[aria-labelledby], [aria-describedby]')].every((node) => ['aria-labelledby', 'aria-describedby'].every((attribute) => (node.getAttribute(attribute) || '').trim().split(/\s+/).filter(Boolean).every((id) => document.getElementById(id))))), 'aria-reference-missing');
}

async function main() {
  check(process.argv.length === 2, "browser-test-takes-no-arguments");
  const widthSelection = process.env.PORTFOLIO_BROWSER_WIDTHS;
  if (widthSelection) {
    const selected = widthSelection.split(",").map((value) => Number(value.trim()));
    check(selected.length > 0 && selected.every((width) => allWidths.includes(width)) && new Set(selected).size === selected.length,
      "invalid-browser-width-selection");
    widths = selected;
  }
  const files = await generatedFiles();
  const captures = await captureDirectory();
  let puppeteer;
  try { puppeteer = createRequire(import.meta.url)(process.env.PUPPETEER_MODULE_PATH || "puppeteer-core"); }
  catch { throw new Failure("optional puppeteer-core unavailable; install devDependencies or set PUPPETEER_MODULE_PATH"); }
  let browser;
  let server;
  let aborted = false;
  let expectedClose = false;
  let currentCase = 'startup';
  const startedAt = Date.now();
  const failures = [];
  let completed = 0;
  try {
    server = staticServer(files);
    await bounded(new Promise((done, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", done);
    }), 4000, "server-listen-timeout");
    const origin = `http://127.0.0.1:${server.address().port}`;
    await verifyServer(origin);
    async function startBrowser() {
      try {
        const instance = await puppeteer.launch({
        headless: true, timeout: 15000, protocolTimeout: 6000, dumpio: false,
        ...(process.env.BROWSER_EXECUTABLE_PATH ? { executablePath: process.env.BROWSER_EXECUTABLE_PATH } : { channel: "chrome" }),
        args: ["--disable-background-networking", "--disable-component-update", "--disable-domain-reliability", "--disable-sync", "--no-first-run", "--no-default-browser-check", "--metrics-recording-only", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]
        });
        instance.on('disconnected', () => {
          if (browser === instance && !expectedClose && !aborted) console.log(`Browser disconnected during ${currentCase} after ${Math.round((Date.now() - startedAt) / 1000)} seconds.`);
        });
        instance.process()?.once('exit', (code, signal) => {
          if (browser === instance && !expectedClose && !aborted) console.log(`Browser exited: code ${code}, signal ${signal || 'none'}.`);
        });
        return instance;
      } catch { throw new Failure("browser-launch-failed; install Chrome or set BROWSER_EXECUTABLE_PATH"); }
    }
    await bounded((async () => {
      const casesPerBrowser = 6;
      let casesInBrowser = 0;
      browser = await startBrowser();
      for (const width of widths) {
        for (const name of pages) {
          if (aborted) return;
          if (casesInBrowser >= casesPerBrowser || !browser || browser.connected === false) {
            if (browser) {
              expectedClose = true;
              try { await bounded(browser.close(), 5000, "browser-recycle-deadline"); }
              catch { browser.process()?.kill("SIGKILL"); }
              finally { browser = null; expectedClose = false; }
            }
            browser = await startBrowser();
            casesInBrowser = 0;
          }
          casesInBrowser += 1;
          const label = `${width}/${name.replace(/\.html$/, "")}`;
          currentCase = label;
          const localFailures = [];
          let context;
          try {
            context = await browser.createBrowserContext();
            await bounded((async () => {
              const page = await context.newPage();
              let consoleErrors = 0, consoleWarnings = 0, pageErrors = 0, blocked = 0, failedRequests = 0, badResponses = 0, defaultFaviconErrors = 0;
              let blockedFavicon = 0, blockedLocal = 0, blockedExternal = 0;
              page.on("console", (message) => {
                if (message.type() === "error") {
                  consoleErrors += 1;
                  try {
                    if (new URL(message.location().url).pathname === "/favicon.ico" && /404/.test(message.text())) defaultFaviconErrors += 1;
                  } catch { /* Classify known failures without exposing messages. */ }
                }
                if (message.type() === "warn") consoleWarnings += 1;
              });
              page.on("pageerror", () => { pageErrors += 1; });
              page.on("requestfailed", () => { failedRequests += 1; });
              page.on("response", (response) => { if (response.status() >= 400) badResponses += 1; });
              await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
              page.setDefaultTimeout(4000);
              page.setDefaultNavigationTimeout(8000);
              await page.setBypassServiceWorker(true);
              await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "no-preference" }]);
              await page.setRequestInterception(true);
              page.on("request", (request) => {
                let allowed = false;
                try {
                  const url = new URL(request.url());
                  allowed = url.origin === origin && (url.pathname === "/" || files.has(url.pathname));
                  if (!allowed) {
                    if (url.origin !== origin) blockedExternal += 1;
                    else if (url.pathname === "/favicon.ico") blockedFavicon += 1;
                    else blockedLocal += 1;
                  }
                } catch { /* Invalid URLs are blocked without logging their data. */ }
                if (!allowed) blocked += 1;
                (allowed ? request.continue() : request.abort("blockedbyclient")).catch(() => { failedRequests += 1; });
              });
              if (name === "tone-lab.html") await page.evaluateOnNewDocument(instrumentAudio);
              const response = await page.goto(`${origin}/${name}`, { waitUntil: "networkidle0" });
              check(response?.status() === 200 && await page.$("main"), "page-load-failed");
              async function group(label, fn) {
                if (aborted) return;
                try { await fn(); } catch (error) { localFailures.push(`${label}:${safeReason(error)}`); }
              }
              await group("menu", () => menus(page, [...files.keys()]));
              await group("interactions", () => applications.has(name) ? applications.get(name)(page, { check, wait }) : name === "index.html" || name === "ru.html" ? filters(page) : name === "brief-builder.html" ? briefBuilder(page) : name === "pulse-queue-lab.html" ? queueLab(page) : name === "statefold.html" ? statefold(page) : name === "watch-policy-lab.html" ? policyLab(page) : name === "lab.html" ? signal(page) : name === "tidepool.html" ? tidepool(page) : audio(page, context));
              await group("layout", () => layout(page));
              await group("diagnostics", async () => {
                const issues = [];
                if (consoleErrors || consoleWarnings || pageErrors) issues.push(`console-errors-${consoleErrors}-warnings-${consoleWarnings}-pageerrors-${pageErrors}-default-favicon-404-${defaultFaviconErrors}`);
                if (blocked || failedRequests || badResponses) issues.push(`network-blocked-${blocked}-failed-${failedRequests}-http-${badResponses}-implicit-favicon-${blockedFavicon}-other-local-${blockedLocal}-external-${blockedExternal}`);
                check(issues.length === 0, issues.join("+"));
              });
              if (captures) await group("capture", () => page.screenshot({ path: join(captures, `${width}-${name.replace(/\.html$/, "")}.png`), fullPage: true }));
            })(), 25000, "case-deadline");
          } catch (error) { localFailures.push(safeReason(error)); }
          finally {
            if (context) try { await bounded(context.close(), 4000, "context-cleanup-deadline"); }
            catch { localFailures.push("context-cleanup-failed"); }
          }
          completed += 1;
          if (localFailures.length) {
            failures.push(label);
            console.log(`FAIL ${label}: ${localFailures.join(", ")}`);
          } else console.log(`PASS ${label}`);
        }
      }
    })(), 300000, "suite-deadline");
  } finally {
    aborted = true;
    try {
      if (browser) {
        try { await bounded(browser.close(), 5000, "browser-cleanup-deadline"); }
        catch {
          browser.process()?.kill("SIGKILL");
          failures.push("browser-cleanup");
        }
      }
    } finally {
      if (server) {
        server.closeAllConnections();
        await bounded(new Promise((done) => server.close(done)), 3000, "server-cleanup-deadline");
      }
    }
  }
  console.log(`Browser verification: ${completed}/${widths.length * pages.length} cases completed; ${failures.length} failed. Server allowlist checks passed. Captures ${captures ? "enabled" : "disabled"}.`);
  process.exitCode = failures.length ? 1 : 0;
}

main().catch((error) => {
  // Do not expose browser console contents, page data, stacks or local paths.
  console.error(`Browser verification failed: ${safeReason(error)}`);
  process.exitCode = 1;
});
