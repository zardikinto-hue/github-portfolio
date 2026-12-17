import test from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { auditSite } from "./smoke-test.mjs";

const page = (body = "Content", head = "") => `<!doctype html><html lang="en"><head><title>Fixture</title>${head}</head><body><main>${body}</main></body></html>`;
async function fixture(t, files) {
  const base = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "Temp", "opencode") : tmpdir();
  await mkdir(base, { recursive: true });
  const root = await mkdtemp(join(base, "portfolio-smoke-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), text);
  }
  return root;
}
const inspect = async (t, files) => auditSite(await fixture(t, files));
const clean = (result) => assert.deepEqual(result.errors, []);

test("cross-page fragments are checked in both file orders", async (t) => {
  for (const [from, to] of [["a.html", "z.html"], ["z.html", "a.html"]]) {
    await t.test(`${from} -> ${to}`, async (t) => {
      const result = await inspect(t, {
        "index.html": page(),
        [from]: page(`<a href="${to}#present">Valid</a><a href="${to}#absent">Invalid</a>`),
        [to]: page('<p id="present">Target</p>'),
      });
      assert.equal(result.errors.length, 1);
      assert.match(result.errors[0], /#absent.*fragment does not exist/);
    });
  }
});

test("URI paths, entities, queries, directories and fragment delimiters", async (t) => {
  clean(await inspect(t, {
    "index.html": page('<p id="a&amp;b">Target</p><a href="#a&amp;b">Entity</a><a href="pages/a%20b.html?query=%XX#part%3F%23">Encoded</a><a href="literal%2520.html#caf%C3%A9">Once</a><a href="/pages/?v=1#nested">Directory</a><a href="?q=%ZZ#">Empty fragment</a><a href="">Same page</a><a href="#a&amp;b:~:text=Target">Text directive</a><a href="https://example.invalid/%ZZ">External</a>'),
    "pages/a b.html": page('<p id="part?#">Target</p>'),
    "pages/index.html": page('<p id="nested">Target</p>'),
    "literal%20.html": page('<p id="café">Target</p>'),
  }));
});

test("malformed local URI encoding reports findings without crashing", async (t) => {
  const result = await inspect(t, { "index.html": page('<a href="bad%XX.html">Path</a><a href="#bad%XX">Fragment</a><a href="?q=%XX">Query</a>') });
  assert.equal(result.errors.length, 2);
  assert.ok(result.errors.every((error) => error.includes("invalid URI encoding")));
});

test("top navigation and SVG view fragments do not hide missing paint or HTML anchors", async (t) => {
  const result = await inspect(t, {
    "index.html": page('<a href="#TOP">Top</a><a href="art.svg#svgView(viewBox(0,0,10,10))">View</a><a href="#svgView(missing)">Missing</a><svg><rect fill="url(#top)"/></svg>'),
    "art.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>',
  });
  assert.equal(result.errors.length, 2);
  assert.ok(result.errors.every((error) => error.includes("fragment does not exist")));
  assert.ok(result.errors.some((error) => error.includes('"#top"')));
});

test("an empty site cannot silently pass", async (t) => {
  const result = await inspect(t, {});
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /index\.html: entry page does not exist/);
});

test("actual duplicate IDs fail; data attributes, comments and raw text are ignored", async (t) => {
  const result = await inspect(t, {
    "index.html": page(`<p id="same">Content</p><span data-id="same" data-href="missing.html" data-src="missing.js" title='href="missing.html"'>Text</span>
      <!-- <i id="same"></i><a href="missing.html"> -->
      <textarea><i id="same"></i><a href="missing.html"></textarea>
      <script>const markup = '<i id="same"></i><a href="missing.html">';</script>
      <style>/* url(missing.png) */ .x::before { content: "url(missing.png)"; }</style>
      <i id="same"></i>`),
  });
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /duplicate id "same"/);
  assert.equal(result.inlineScripts, 1);
});

test("missing and empty document basics are rejected", async (t) => {
  for (const [name, html, message] of [
    ["doctype", page().replace("<!doctype html>", "<!-- <!doctype html> -->"), /missing HTML doctype/],
    ["language", page().replace('lang="en"', 'data-lang="en" lang="  "'), /empty document language/],
    ["title", page().replace("Fixture", " \n&nbsp; "), /empty title/],
    ["main", page().replace(/<main>.*<\/main>/, ""), /missing main element/],
    ["empty main", page('<div><!-- text --><span></span></div><script></script>'), /empty main element/],
  ]) await t.test(name, async (t) => {
    const result = await inspect(t, { "index.html": html });
    assert.equal(result.errors.length, 1);
    assert.match(result.errors[0], message);
  });
});

test("traversal and local file URLs cannot escape the root", async (t) => {
  const result = await inspect(t, {
    "index.html": page('<a href="../outside.html">Relative</a><a href="/%2e%2e/outside.html">Root</a><a href="%2e%2e%5coutside.html">Backslash</a><a href="file:///outside.html">File</a><a href="' + ["C", ":", "\\outside.html"].join("") + '">Drive</a>'),
  });
  assert.equal(result.errors.length, 5);
  assert.ok(result.errors.every((error) => error.includes("escapes the portfolio folder")));
});

test("CSS imports and URLs, srcset, SVG href and inline paint references", async (t) => {
  clean(await inspect(t, {
    "index.html": page('<link href="css/main.css" rel="stylesheet"><img alt="Tile" srcset="assets/tile%20one.svg 1x, assets/tile%20one.svg 2x"><svg><rect fill="url(#paint)" style="clip-path:url(\'#clip\')"/><use href="#shape"/><defs><linearGradient id="paint"></linearGradient><clipPath id="clip"></clipPath><path id="shape"/></defs></svg>'),
    "css/main.css": '@import/* comment */"theme.css" layer(base); @import url("print.css") screen; .x { background:url(../assets/tile%20one.svg?v=1#shape); mask:url("/assets/tile%20one.svg#shape"); } .x::before { content:"url(missing.svg)"; } /* @import "missing.css"; */',
    "css/theme.css": '.x { background: url("data:image/svg+xml,%3Csvg%3E%3C/svg%3E"); }',
    "css/print.css": '.x { background:url("../assets/tile\\20 one.svg#shape"); }',
    "assets/tile one.svg": '<svg xmlns="http://www.w3.org/2000/svg"><path id="shape"/></svg>',
  }));
});

test("missing CSS files, CSS assets and inline SVG fragments stay visible", async (t) => {
  const result = await inspect(t, {
    "index.html": page('<svg><rect fill="url(#missing-paint)"/></svg><p style="background:url(absent.png)">Text</p><link rel="stylesheet" href="main.css">'),
    "main.css": '@import "missing.css"; .x { background:url(missing.svg); }',
  });
  assert.equal(result.errors.length, 4);
  assert.ok(result.errors.some((error) => /missing-paint.*fragment does not exist/.test(error)));
  for (const name of ["absent.png", "missing.css", "missing.svg"]) assert.ok(result.errors.some((error) => error.includes(name) && error.includes("target does not exist")));
});

test("module scripts parse in module mode, src scripts are checked once, data scripts are inert", async (t) => {
  const result = await inspect(t, {
    "index.html": page('<p>Module fixture.</p><script type="module" src="shared.js">not valid JavaScript</script><script type="module" src="shared.js"></script><script type="module">export const inlineValue = await Promise.resolve(1);</script><script type="application/ld+json">{"text": "<a href=missing.html>"}</script><script type="text/plain">this is not JS {</script>'),
    "shared.js": "export const value = 1;",
    "free.mjs": "export const value = await Promise.resolve(1);",
    "module-helper.js": "export const helper = 1;",
    "helper.cjs": "module.exports = 1;",
  });
  clean(result);
  assert.equal(result.scriptChecks, 5);
  assert.equal(result.inlineScripts, 1);
});

test("legacy JS MIME types and MIME parameters still receive syntax checks", async (t) => {
  const result = await inspect(t, {
    "index.html": page('Text<script type="text/javascript ; charset=UTF-8">const broken = ;</script><script type="text/javascript1.5">const broken = ;</script><script type="module;invalid">const broken = ;</script>'),
  });
  assert.equal(result.scriptChecks, 2);
  assert.equal(result.errors.length, 2);
  assert.ok(result.errors.every((error) => error.includes("JavaScript syntax check failed")));
});

test("invalid inline and standalone scripts fail without executing them", async (t) => {
  const result = await inspect(t, {
    "index.html": page('Text<script>const broken = ;</script><script type="module">export const broken = ;</script>'),
    "broken.js": "const broken = ;",
    "broken.mjs": "export const broken = ;",
    "broken.cjs": "const broken = ;",
    "safe.js": 'throw new Error("must never execute");',
  });
  assert.equal(result.errors.length, 5);
  assert.equal(result.scriptChecks, 6);
  assert.ok(result.errors.every((error) => error.includes("JavaScript syntax check failed")));
  assert.ok(result.errors.some((error) => error.includes("inline script 2") && error.includes("module")));
});

test("one source used as classic and module is checked once per mode", async (t) => {
  const result = await inspect(t, {
    "index.html": page('Text<script src="shared.js"></script><script src="shared.js"></script><script type="module" src="shared.js"></script>'),
    "shared.js": "export const value = 1;",
  });
  assert.equal(result.scriptChecks, 2);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /commonjs/);
});

test("local script src with a non-JS extension is still syntax checked once", async (t) => {
  const result = await inspect(t, {
    "index.html": page('Text<script src="script.txt"></script><script src="script.txt"></script>'),
    "script.txt": "const broken = ;",
  });
  assert.equal(result.scriptChecks, 1);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /script\.txt: JavaScript syntax check failed/);
});

test("excluded trees are not scanned; links into them still fail", async (t) => {
  const files = { "index.html": page() };
  for (const dir of [".git", "node_modules", "target", "_site", "nested/target", "nested/TARGET"]) {
    files[`${dir}/bad.html`] = "not HTML";
    files[`${dir}/bad.js`] = "const broken = ;";
  }
  const root = await fixture(t, files);
  clean(await auditSite(root));
  await writeFile(join(root, "index.html"), page('<a href="_site/bad.html">Excluded</a><a href="not-created.html">Missing</a>'));
  const result = await auditSite(root);
  assert.equal(result.errors.length, 2);
  assert.ok(result.errors.every((error) => error.includes("target does not exist")));
});

test("symlink directories are not followed or accepted as a root", async (t) => {
  const root = await fixture(t, { "index.html": page('<a href="linked/outside.html">Link</a>') });
  const outside = await fixture(t, { "outside.html": "invalid HTML", "outside.js": "const broken = ;" });
  try { await symlink(outside, join(root, "linked"), process.platform === "win32" ? "junction" : "dir"); }
  catch (error) { if (["EPERM", "EACCES", "ENOSYS"].includes(error.code)) return t.skip(`symlinks unavailable: ${error.code}`); throw error; }
  const result = await auditSite(root);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /linked\/outside\.html.*target does not exist/);
  await assert.rejects(auditSite(join(root, "linked")), /not a symlink/);
});

test("symlink files are not read or accepted as link targets", async (t) => {
  const root = await fixture(t, { "index.html": page('Text<script src="linked.js"></script>') });
  const outside = await fixture(t, { "outside.js": "const broken = ;" });
  try { await symlink(join(outside, "outside.js"), join(root, "linked.js"), "file"); }
  catch (error) { if (["EPERM", "EACCES", "ENOSYS"].includes(error.code)) return t.skip(`symlinks unavailable: ${error.code}`); throw error; }
  const result = await auditSite(root);
  assert.equal(result.scriptChecks, 0);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /linked\.js.*target does not exist/);
});

test("CLI defaults to its source tree; --site selects only its own _site", async (t) => {
  const root = await fixture(t, { "index.html": page(), "_site/index.html": "invalid HTML" });
  await mkdir(join(root, "scripts"));
  const script = join(root, "scripts", "smoke-test.mjs");
  await copyFile(new URL("./smoke-test.mjs", import.meta.url), script);
  const cli = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: dirname(root), encoding: "utf8" });
  let result = cli();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /1 HTML pages/);
  result = cli("--site");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing main element/);
  await writeFile(join(root, "_site", "index.html"), page());
  assert.equal(cli("--site").status, 0);
  for (const args of [[root], ["--site", root], [`--site=${root}`], ["--unknown"]]) {
    result = cli(...args);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /^Usage:/);
  }
});

test("importing the API has no CLI output or scan side effects", async (t) => {
  const root = await fixture(t, { "index.html": "invalid HTML" });
  await mkdir(join(root, "scripts"));
  const script = join(root, "scripts", "smoke-test.mjs");
  await copyFile(new URL("./smoke-test.mjs", import.meta.url), script);
  const result = spawnSync(process.execPath, ["--input-type=module", "--eval", `await import(${JSON.stringify(pathToFileURL(script).href)});`], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "");
});
