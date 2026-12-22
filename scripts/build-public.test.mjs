import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { link, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { buildPublic, GENERATED_MARKER, PUBLIC_FILES, REQUIRED_FILES } from "./build-public.mjs";

const exec = promisify(execFile);
const builder = fileURLToPath(new URL("./build-public.mjs", import.meta.url));
const allowlist = [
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
];

function content(name) {
  if (name.endsWith(".html")) return `<!doctype html><html lang="en"><title>Fixture ${name}</title></html>\n`;
  if (name.endsWith(".js")) return 'document.documentElement.dataset.fixture = "ready";\n';
  if (name.endsWith(".css")) return ":root { color-scheme: light; }\n";
  if (name.endsWith(".svg")) return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="4"/></svg>\n';
  return '{"name":"Fixture","start_url":"./"}\n';
}

async function put(root, name, value = "synthetic fixture\n") {
  const path = join(root, name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, value);
}

async function filesUnder(directory, prefix = "") {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await filesUnder(join(directory, entry.name), name));
    else files.push(name);
  }
  return files;
}

async function fixture(t, files = REQUIRED_FILES) {
  const base = await mkdtemp(join(await realpath(tmpdir()), "build-public-test-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, "site");
  await mkdir(root);
  for (const name of files) await put(root, name, content(name));
  return { base, root, output: join(root, "_site"), outside: join(base, "outside") };
}

async function absent(path) {
  await assert.rejects(lstat(path), { code: "ENOENT" });
}

async function makeSymlink(t, target, path, directory = false) {
  try {
    await symlink(target, path, directory ? (process.platform === "win32" ? "junction" : "dir") : "file");
    return true;
  } catch (error) {
    if (["EPERM", "EACCES", "ENOSYS", "ENOTSUP"].includes(error.code)) {
      t.skip("This host does not permit creating this symlink type.");
      return false;
    }
    throw error;
  }
}

test("copies exactly the public allowlist and ownership marker, preserving bytes", async (t) => {
  const { root, output } = await fixture(t, allowlist);
  const privateFiles = [
    ".git/config", ".github/workflows/private.yml", "scripts/check-public.mjs", "scripts/smoke-test.mjs",
    "scripts/build-public.mjs", "scripts/build-public.test.mjs", "project/source/private.js",
    "project/target/private.bin", "target/private.bin", "QA_NOTES.md", "PUBLIC_RELEASE.md",
    "README.md", "README.ru.md", "build.log", ".env", "private.html", "notes/draft.html", "styles.css.map",
  ];
  for (const name of privateFiles) await put(root, name);
  const result = await buildPublic({ rootDir: root });
  assert.deepEqual(PUBLIC_FILES, allowlist);
  assert.deepEqual(REQUIRED_FILES, ["index.html", "styles.css", "script.js"]);
  assert.equal(result.outputDir, output);
  assert.deepEqual(result.files, allowlist);
  assert.deepEqual(result.missingOptional, []);
  assert.deepEqual((await filesUnder(output)).sort(), [...allowlist, GENERATED_MARKER].sort());
  for (const name of allowlist) assert.deepEqual(await readFile(join(output, name)), await readFile(join(root, name)));
  for (const name of privateFiles) assert.equal(await readFile(join(root, name), "utf8"), "synthetic fixture\n");
});

test("missing optional pages and assets are skipped by default", async (t) => {
  const { root, output } = await fixture(t);
  const result = await buildPublic({ rootDir: root });
  assert.deepEqual(result.files, REQUIRED_FILES);
  assert.deepEqual(result.missingOptional, allowlist.filter((name) => !REQUIRED_FILES.includes(name)));
  assert.deepEqual((await filesUnder(output)).sort(), [...REQUIRED_FILES, GENERATED_MARKER].sort());
});

for (const name of ["index.html", "styles.css", "script.js"]) {
  test(`missing ${name} fails before creating output`, async (t) => {
    const { root, output } = await fixture(t);
    await unlink(join(root, name));
    await assert.rejects(buildPublic({ rootDir: root }), (error) => error.message === `Missing required public file: ${name}`);
    await absent(output);
  });
}

test("strict mode requires optional files and never creates output on failure", async (t) => {
  const { root, output } = await fixture(t);
  await assert.rejects(buildPublic({ rootDir: root, strict: true }), /Missing required public file: 404\.html/);
  await absent(output);
});

test("strict mode accepts the complete allowlist", async (t) => {
  const { root } = await fixture(t, allowlist);
  assert.equal((await buildPublic({ rootDir: root, strict: true })).files.length, allowlist.length);
});

for (const withContents of [false, true]) {
  test(`refuses an unmarked ${withContents ? "nonempty" : "empty"} output directory`, async (t) => {
    const { root, output } = await fixture(t);
    await mkdir(output);
    if (withContents) await put(output, "keep.txt");
    await assert.rejects(buildPublic({ rootDir: root }), /without .*marker|without \.build-public-generated/);
    assert.deepEqual(await readdir(output), withContents ? ["keep.txt"] : []);
  });
}

test("an invalid marker does not authorize cleanup", async (t) => {
  const { root, output } = await fixture(t);
  await put(output, GENERATED_MARKER, "not an ownership marker\n");
  await put(output, "keep.txt");
  await assert.rejects(buildPublic({ rootDir: root }), /invalid generated marker/);
  assert.equal(await readFile(join(output, "keep.txt"), "utf8"), "synthetic fixture\n");
  assert.equal(await readFile(join(output, GENERATED_MARKER), "utf8"), "not an ownership marker\n");
});

test("rebuild removes stale generated files only inside the marked directory", async (t) => {
  const { root, output, outside } = await fixture(t, allowlist);
  await buildPublic({ rootDir: root });
  const marker = await readFile(join(output, GENERATED_MARKER));
  await put(output, "nested/stale/file.txt");
  await put(output, "stale.html");
  await put(outside, "keep.txt");
  await put(root, "project/source/keep.txt");
  await put(root, "_site-neighbor/keep.txt");
  await unlink(join(root, "lab.html"));
  await put(root, "styles.css", "body { color: teal; }\n");
  const result = await buildPublic({ rootDir: root });
  assert.deepEqual(result.missingOptional, ["lab.html"]);
  assert.deepEqual((await filesUnder(output)).sort(), [...allowlist.filter((name) => name !== "lab.html"), GENERATED_MARKER].sort());
  assert.equal(await readFile(join(output, "styles.css"), "utf8"), "body { color: teal; }\n");
  assert.deepEqual(await readFile(join(output, GENERATED_MARKER)), marker);
  for (const path of [join(outside, "keep.txt"), join(root, "project/source/keep.txt"), join(root, "_site-neighbor/keep.txt")]) {
    assert.equal(await readFile(path, "utf8"), "synthetic fixture\n");
  }
});

test("missing required input preserves an existing generated build", async (t) => {
  const { root, output } = await fixture(t);
  await buildPublic({ rootDir: root });
  await put(output, "keep.txt");
  await unlink(join(root, "script.js"));
  await assert.rejects(buildPublic({ rootDir: root }), /Missing required public file: script\.js/);
  assert.equal(await readFile(join(output, "keep.txt"), "utf8"), "synthetic fixture\n");
  assert.equal(await readFile(join(output, "index.html"), "utf8"), content("index.html"));
});

test("an optional directory is rejected before touching an existing build", async (t) => {
  const { root, output } = await fixture(t);
  await buildPublic({ rootDir: root });
  await put(output, "keep.txt");
  await mkdir(join(root, "ru.html"));
  await assert.rejects(buildPublic({ rootDir: root }), /Expected a regular file: ru\.html/);
  assert.equal(await readFile(join(output, "keep.txt"), "utf8"), "synthetic fixture\n");
});

test("an output path that is a file is preserved", async (t) => {
  const { root, output } = await fixture(t);
  await writeFile(output, "keep this file\n");
  await assert.rejects(buildPublic({ rootDir: root }), /_site must be a generated directory/);
  assert.equal(await readFile(output, "utf8"), "keep this file\n");
});

test("an allowlisted source symlink cannot copy a file outside the root", async (t) => {
  const { root, output, outside } = await fixture(t);
  await put(outside, "external.html");
  if (!await makeSymlink(t, join(outside, "external.html"), join(root, "ru.html"))) return;
  await assert.rejects(buildPublic({ rootDir: root }), /Symlinks are not allowed: ru\.html/);
  await absent(output);
  assert.equal(await readFile(join(outside, "external.html"), "utf8"), "synthetic fixture\n");
});

test("directory symlinks in an allowlisted source are rejected", async (t) => {
  const { root, output, outside } = await fixture(t);
  await mkdir(outside);
  if (!await makeSymlink(t, outside, join(root, "ru.html"), true)) return;
  await assert.rejects(buildPublic({ rootDir: root }), /Symlinks are not allowed: ru\.html/);
  await absent(output);
});

test("an output directory symlink never authorizes external writes or cleanup", async (t) => {
  const { root, output, outside } = await fixture(t);
  await put(outside, "keep.txt");
  if (!await makeSymlink(t, outside, output, true)) return;
  await assert.rejects(buildPublic({ rootDir: root }), /Symlinks are not allowed: _site/);
  assert.deepEqual(await readdir(outside), ["keep.txt"]);
  assert.equal(await readFile(join(outside, "keep.txt"), "utf8"), "synthetic fixture\n");
});

test("a source root symlink is rejected", async (t) => {
  const { root, output, base } = await fixture(t);
  const alias = join(base, "alias");
  if (!await makeSymlink(t, root, alias, true)) return;
  await assert.rejects(buildPublic({ rootDir: alias }), /Symlinks are not allowed in directory paths/);
  await absent(output);
});

test("symlinks in a source root ancestor are rejected", async (t) => {
  const { root, output, base } = await fixture(t);
  const container = join(base, "container");
  await mkdir(container);
  const alias = join(container, "alias");
  if (!await makeSymlink(t, base, alias, true)) return;
  await assert.rejects(buildPublic({ rootDir: join(alias, "site") }), /Symlinks are not allowed in directory paths/);
  await absent(output);
  assert.equal(await readFile(join(root, "index.html"), "utf8"), content("index.html"));
});

test("a nested output symlink fails the whole cleanup preflight", async (t) => {
  const { root, output, outside } = await fixture(t);
  await buildPublic({ rootDir: root });
  await put(output, "a-stale.txt");
  await put(outside, "keep.txt");
  await mkdir(join(output, "nested"));
  if (!await makeSymlink(t, outside, join(output, "nested", "linked"), true)) return;
  await assert.rejects(buildPublic({ rootDir: root }), /Symlinks are not allowed in _site/);
  assert.equal(await readFile(join(output, "a-stale.txt"), "utf8"), "synthetic fixture\n");
  assert.equal(await readFile(join(outside, "keep.txt"), "utf8"), "synthetic fixture\n");
});

test("a symlink ownership marker cannot authorize cleanup", async (t) => {
  const { root, output, outside } = await fixture(t);
  await buildPublic({ rootDir: root });
  const marker = await readFile(join(output, GENERATED_MARKER));
  await put(outside, "marker", marker);
  await unlink(join(output, GENERATED_MARKER));
  await put(output, "keep.txt");
  if (!await makeSymlink(t, join(outside, "marker"), join(output, GENERATED_MARKER))) return;
  await assert.rejects(buildPublic({ rootDir: root }), /Symlinks are not allowed/);
  assert.deepEqual(await readFile(join(outside, "marker")), marker);
  assert.equal(await readFile(join(output, "keep.txt"), "utf8"), "synthetic fixture\n");
});

test("rebuild unlinks old output files instead of overwriting external hardlinks", async (t) => {
  const { root, output, outside } = await fixture(t);
  await buildPublic({ rootDir: root });
  await put(outside, "keep.txt");
  await unlink(join(output, "index.html"));
  await link(join(outside, "keep.txt"), join(output, "index.html"));
  await buildPublic({ rootDir: root });
  assert.equal(await readFile(join(outside, "keep.txt"), "utf8"), "synthetic fixture\n");
  assert.equal(await readFile(join(output, "index.html"), "utf8"), content("index.html"));
});

test("CLI builds only the explicitly selected temporary root", async (t) => {
  const { base, root, output } = await fixture(t);
  const { stdout, stderr } = await exec(process.execPath, [builder, "--root", root], { cwd: base });
  assert.match(stdout, /Built 3 public files in _site/);
  assert.match(stdout, /Skipped optional:/);
  assert.equal(stderr, "");
  assert.deepEqual((await filesUnder(output)).sort(), [...REQUIRED_FILES, GENERATED_MARKER].sort());
  await absent(join(base, "_site"));
});

test("CLI help and invalid arguments leave the fixture untouched", async (t) => {
  const { base, root, output } = await fixture(t);
  const { stdout } = await exec(process.execPath, [builder, "--root", root, "--help"], { cwd: base });
  assert.match(stdout, /Usage:/);
  assert.match(stdout, /--strict/);
  for (const args of [["--root", root, "--unknown"], ["--root"], ["--root", root, "--strict"]]) {
    await assert.rejects(exec(process.execPath, [builder, ...args], { cwd: base }), (error) => {
      assert.equal(error.code, 1);
      assert.match(error.stderr, /Public build failed:/);
      return true;
    });
  }
  await absent(output);
  await absent(join(base, "_site"));
});
