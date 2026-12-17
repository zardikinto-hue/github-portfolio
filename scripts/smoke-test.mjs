#!/usr/bin/env node
// node scripts/smoke-test.mjs [--site]
// Lexical smoke checks, not a complete HTML/CSS parser or accessibility audit.
import { lstat, readdir, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(import.meta.url);
const sourceRoot = resolve(dirname(entry), "..");
const excluded = new Set([".git", "node_modules", "target", "_site"]);
const markup = new Set([".html", ".htm", ".svg"]);
const javascript = new Set([".js", ".mjs", ".cjs"]);
const rawTags = new Set(["script", "style", "title", "textarea", "xmp", "iframe", "noembed", "noframes"]);
const urlAttrs = new Set(["href", "src", "xlink:href", "poster", "action", "formaction"]);
const paintAttrs = new Set(["fill", "stroke", "filter", "clip-path", "mask", "marker", "marker-start", "marker-mid", "marker-end", "cursor"]);
const visibleMedia = new Set(["img", "svg", "video", "audio", "iframe", "canvas", "object", "embed", "input"]);
const jsTypes = new Set(["text/javascript", "application/javascript", "text/ecmascript", "application/ecmascript", "application/x-javascript", "application/x-ecmascript", "text/x-javascript", "text/x-ecmascript", "text/jscript", "text/livescript", ...Array.from({ length: 6 }, (_, n) => `text/javascript1.${n}`)]);
const extension = (file) => extname(file).toLowerCase();
const inside = (root, file) => {
  const rel = relative(root, file);
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
};
const codePoint = (n) => n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "\ufffd";
const entities = (text) => text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_, value) => {
  if (value[0] === "#") return codePoint(parseInt(value.slice(value[1].toLowerCase() === "x" ? 2 : 1), value[1].toLowerCase() === "x" ? 16 : 10));
  return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" }[value.toLowerCase()];
});

function attributes(text) {
  const attrs = new Map();
  for (const match of text.matchAll(/([^\s=/'"<>`]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    const key = match[1].toLowerCase();
    if (!attrs.has(key)) attrs.set(key, entities(match[2] ?? match[3] ?? match[4] ?? ""));
  }
  return attrs;
}

function cssUrls(text) {
  const urls = [];
  let importing = false;
  const tokens = /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|url\s*\(\s*(?:"((?:\\[\s\S]|[^"\\])*)"|'((?:\\[\s\S]|[^'\\])*)'|((?:\\[\s\S]|[^)\\])*?))\s*\)|@import\b/gi;
  const unescape = (value) => value.replace(/\\(?:([\da-f]{1,6})(?:\r\n|[ \t\r\n\f])?|(\r\n|[\n\r\f])|([\s\S]))/gi, (_, hex, newline, char) => hex ? codePoint(parseInt(hex, 16)) : newline ? "" : char);
  for (const match of text.matchAll(tokens)) {
    const token = match[0];
    if (token.startsWith("/*")) continue;
    if (/^@import/i.test(token)) { importing = true; continue; }
    if (/^url\s*\(/i.test(token)) urls.push(unescape((match[1] ?? match[2] ?? match[3]).trim()));
    else if (importing) urls.push(unescape(token.slice(1, -1)));
    importing = false;
  }
  return urls;
}

function srcsetUrls(text) {
  const urls = [];
  let rest = text;
  while (rest) {
    rest = rest.replace(/^[\s,]+/, "");
    if (!rest) break;
    const url = rest.match(/^\S+/)[0];
    urls.push(url.replace(/,+$/, ""));
    rest = rest.slice(url.length);
    if (!url.endsWith(",")) rest = rest.replace(/^[^,]*(?:,|$)/, "");
  }
  return urls;
}

function readMarkup(text, file, label, errors, refs, inline) {
  const ids = new Set(), anchors = new Set();
  let doctype = false, lang, title, mainDepth = 0, mains = 0, mainContent = false, cursor = 0, scriptNumber = 0;
  const addText = (value) => { if (mainDepth && entities(value).trim()) mainContent = true; };
  const addRef = (url, mode, navigation = false) => refs.push({ file, url, mode, navigation });
  const addCss = (css) => cssUrls(css).forEach((url) => addRef(url));
  const tags = /<!--[\s\S]*?(?:-->|$)|<!doctype\s+([^>]+)>|<\/?([a-z][\w:-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
  let match;
  while ((match = tags.exec(text))) {
    addText(text.slice(cursor, match.index));
    cursor = tags.lastIndex;
    if (match[1]) { doctype ||= /^html(?:\s|$)/i.test(match[1].trim()); continue; }
    if (!match[2]) continue;
    const tag = match[2].toLowerCase();
    if (match[0].startsWith("</")) { if (tag === "main" && mainDepth) mainDepth--; continue; }
    const attrs = attributes(match[3]);
    if (tag === "html" && lang === undefined) lang = attrs.get("lang") ?? "";
    if (tag === "main") { mains++; mainDepth++; }
    if (mainDepth && visibleMedia.has(tag)) mainContent = true;
    const id = attrs.get("id");
    if (id !== undefined) {
      if (ids.has(id)) errors.push(`${label}: duplicate id ${JSON.stringify(id)}`);
      ids.add(id);
    }
    if (tag === "a" && attrs.get("name")) anchors.add(attrs.get("name"));
    const type = (attrs.get("type") ?? "").trim().toLowerCase();
    const mode = type === "module" ? "module" : "commonjs";
    const executable = tag === "script" && (type === "" || type === "module" || jsTypes.has(type.split(";", 1)[0].trim()));
    for (const [name, value] of attrs) {
      if (urlAttrs.has(name) || (tag === "object" && name === "data")) addRef(value, executable && name === "src" ? mode : undefined, name === "href" && (tag === "a" || tag === "area"));
      if (name === "srcset" || name === "imagesrcset") srcsetUrls(value).forEach((url) => addRef(url));
      if (name === "style" || paintAttrs.has(name)) addCss(value);
    }
    if (!rawTags.has(tag)) continue;
    const end = new RegExp(`</${tag}\\s*>`, "gi");
    end.lastIndex = cursor;
    const closing = end.exec(text);
    const body = text.slice(cursor, closing ? closing.index : text.length);
    cursor = tags.lastIndex = closing ? end.lastIndex : text.length;
    if (tag === "title" && title === undefined) title = entities(body).trim();
    if (tag === "style") addCss(body);
    if (tag === "textarea" || tag === "xmp") addText(body);
    if (tag === "script") {
      scriptNumber++;
      if (executable && !attrs.has("src") && body.trim()) inline.push({ label: `${label}: inline script ${scriptNumber}`, text: body, mode });
    }
  }
  addText(text.slice(cursor));
  if (extension(file) !== ".svg") {
    if (!doctype) errors.push(`${label}: missing HTML doctype`);
    if (!lang?.trim()) errors.push(`${label}: missing or empty document language`);
    if (!title) errors.push(`${label}: missing or empty title`);
    if (!mains) errors.push(`${label}: missing main element`);
    else if (!mainContent) errors.push(`${label}: empty main element`);
    if (mains > 1) errors.push(`${label}: multiple main elements`);
  }
  return new Set([...ids, ...anchors]);
}

function localTarget(root, context, raw, files, directories) {
  const url = raw.trim();
  if (/^[a-z]:[\\/]/i.test(url) || /^file:/i.test(url) || url.startsWith("\\\\")) return { error: "local link escapes the portfolio folder" };
  if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(url)) return null;
  const hash = url.indexOf("#");
  const beforeHash = hash < 0 ? url : url.slice(0, hash);
  let pathname, fragment;
  try {
    pathname = decodeURIComponent(beforeHash.split("?", 1)[0]).replaceAll("\\", "/");
    fragment = hash < 0 ? "" : decodeURIComponent(url.slice(hash + 1));
  } catch { return { error: "invalid URI encoding" }; }
  if (pathname.includes("\0") || /^[a-z]:/i.test(pathname)) return { error: "invalid local URL path" };
  let target = pathname ? resolve(pathname.startsWith("/") ? root : dirname(context), pathname.startsWith("/") ? `.${pathname}` : pathname) : context;
  if (!inside(root, target)) return { error: "local link escapes the portfolio folder" };
  if (directories.has(target)) target = files.has(join(target, "index.html")) ? join(target, "index.html") : join(target, "index.htm");
  if (!files.has(target)) return { error: "target does not exist in checked tree (excluded paths and symlinks are not followed)" };
  return { target, fragment: fragment.split(":~:", 1)[0] };
}

// An explicit root is available for temporary fixtures; the CLI accepts no path.
export async function auditSite(directory) {
  const root = resolve(directory), files = new Set(), directories = new Set(), errors = [];
  const stat = await lstat(root);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("site root must be a directory, not a symlink");
  async function walk(dir) {
    directories.add(dir);
    const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, "en"));
    for (const item of entries) {
      if (item.isSymbolicLink() || excluded.has(item.name.toLowerCase())) continue;
      const full = join(dir, item.name);
      if (item.isDirectory()) await walk(full);
      else if (item.isFile()) files.add(full);
    }
  }
  await walk(root);
  if (!files.has(join(root, "index.html"))) errors.push("index.html: entry page does not exist in checked tree");
  const texts = new Map(await Promise.all([...files].filter((file) => markup.has(extension(file)) || javascript.has(extension(file)) || extension(file) === ".css").map(async (file) => [file, await readFile(file, "utf8")])));
  const docs = new Map(), refs = [], inline = [], scriptModes = new Map();
  const label = (file) => relative(root, file).split(sep).join("/");
  for (const [file, text] of texts) {
    if (markup.has(extension(file))) docs.set(file, readMarkup(text, file, label(file), errors, refs, inline));
    if (extension(file) === ".css") cssUrls(text).forEach((url) => refs.push({ file, url }));
    if (javascript.has(extension(file))) scriptModes.set(file, new Set());
  }
  // All anchor tables exist before any links are checked.
  for (const ref of refs) {
    const result = localTarget(root, ref.file, ref.url, files, directories);
    if (!result) continue;
    const context = `${label(ref.file)} -> ${JSON.stringify(ref.url)}`;
    if (result.error) { errors.push(`${context}: ${result.error}`); continue; }
    const { target, fragment } = result;
    const specialFragment = extension(target) === ".svg" ? /^svgView\(/.test(fragment) : ref.navigation && /^top$/i.test(fragment);
    if (fragment && docs.has(target) && !specialFragment && !docs.get(target).has(fragment)) errors.push(`${context}: fragment does not exist`);
    if (ref.mode) {
      if (!scriptModes.has(target)) scriptModes.set(target, new Set());
      scriptModes.get(target).add(ref.mode);
    }
  }
  let scriptChecks = 0;
  function checkSyntax(text, name, mode) {
    scriptChecks++;
    const result = spawnSync(process.execPath, ["--check", `--input-type=${mode}`], { input: text, encoding: "utf8", maxBuffer: 1024 * 1024 });
    if (result.status !== 0 || result.error) {
      const detail = result.error?.code ?? result.stderr?.match(/SyntaxError:[^\r\n]*/)?.[0] ?? "node --check failed";
      errors.push(`${name}: JavaScript syntax check failed (${mode}): ${detail}`);
    }
  }
  for (const [file, modes] of scriptModes) {
    // Unreferenced .js may be helpers imported by a module entrypoint.
    if (!modes.size) modes.add(extension(file) === ".cjs" ? "commonjs" : "module");
    const text = texts.get(file) ?? await readFile(file, "utf8");
    for (const mode of modes) checkSyntax(text, label(file), mode);
  }
  for (const script of inline) checkSyntax(script.text, script.label, script.mode);
  return { errors, htmlPages: [...docs.keys()].filter((file) => extension(file) !== ".svg").length, scriptChecks, inlineScripts: inline.length };
}

export async function runCli(args = process.argv.slice(2)) {
  if (args.length && !(args.length === 1 && args[0] === "--site")) {
    console.error("Usage: node scripts/smoke-test.mjs [--site]");
    return 2;
  }
  try {
    const result = await auditSite(args.length ? join(sourceRoot, "_site") : sourceRoot);
    if (result.errors.length) { result.errors.forEach((error) => console.error(error)); return 1; }
    console.log(`Smoke test passed: ${result.htmlPages} HTML pages, ${result.scriptChecks} JavaScript syntax checks (${result.inlineScripts} inline).`);
    return 0;
  } catch (error) {
    console.error(`Smoke test could not read the site: ${error.code ?? error.message}`);
    return 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === entry) process.exitCode = await runCli();
