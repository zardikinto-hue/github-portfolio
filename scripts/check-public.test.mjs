import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { formatFinding, scanPortfolio, scanText } from "./check-public.mjs";

const scanner = fileURLToPath(new URL("./check-public.mjs", import.meta.url));
const types = (value, file = "example.txt") => scanText(value, file).map((finding) => finding.type);
const assignment = (name, value) => `${name}: ${JSON.stringify(value)}`;
const address = () => ["synthetic", "example", "invalid"].join("@").replace("@invalid", ".invalid");
const home = () => ["/", "home", "/", "synthetic-reader", "/draft.txt"].join("");
const opaque = () => ["Synthetic", "Only", "Q".repeat(32)].join("");
const permission = (value = "write") => ["id-", "token", ": ", value].join("");

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), "portfolio-check-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

async function linkOrSkip(t, target, destination, kind) {
  try {
    await symlink(target, destination, kind);
    return true;
  } catch (error) {
    if (!["EPERM", "EACCES", "ENOSYS", "ENOTSUP"].includes(error.code)) throw error;
    t.skip("Symbolic links are unavailable for this account.");
    return false;
  }
}

test("POSIX home locations, tilde forms and local file URIs", () => {
  const examples = [
    home(),
    ["/", "Users", "/synthetic-reader/file"].join(""),
    ["/", "root"].join(""),
    ["/var/", "root", "/file"].join(""),
    ["/usr/", "home", "/synthetic-reader/file"].join(""),
    ["/var/", "home", "/synthetic-reader/file"].join(""),
    ["~", "/draft.txt"].join(""),
    ["~synthetic-reader", "/draft.txt"].join(""),
    ["file://", home()].join(""),
  ];
  for (const value of examples) assert.ok(types(`path=${JSON.stringify(value)}`).includes("POSIX home path"));
  for (const value of ["https://example.invalid" + home(), "docs" + home(), "/rooted", "/homepage"]) {
    assert.deepEqual(types(value), []);
  }
});

test("Windows paths and private-key formats are found without public-key matches", () => {
  assert.ok(types(["C", ":", "\\", "Synthetic", "\\file.txt"].join("")).includes("Windows local path"));
  for (const label of ["", "RSA ", "EC ", "DSA ", "OPENSSH ", "ENCRYPTED ", "SSH2 ENCRYPTED ", "PGP "]) {
    const value = ["-----", "BEGIN ", label, "PRIVATE", " KEY", label === "PGP " ? " BLOCK" : "", "-----"].join("");
    assert.ok(types(value).includes("private key"));
  }
  for (const version of [2, 3]) {
    assert.ok(types(["PuTTY-User-", "Key-File-", version, ": ssh-rsa"].join("")).includes("private key"));
  }
  assert.deepEqual(types(["-----BEGIN ", "PUBLIC KEY-----"].join("")), []);
});

test("provider credentials, temporary AWS IDs, JWTs and bearer values", () => {
  const prefixes = [
    ["gh", "p_"], ["gh", "o_"], ["gh", "u_"], ["gh", "s_"], ["gh", "r_"],
    ["github_", "pat_"], ["gl", "pat-"], ["np", "m_"], ["h", "f_"],
    ["py", "pi-"], ["dckr_", "pat_"], ["s", "k-"], ["sk-", "proj-"], ["sk-", "svcacct-"],
    ["sk_", "live_"], ["rk_", "test_"], ["xo", "xb-"],
  ];
  for (const parts of prefixes) assert.ok(types(parts.join("") + opaque()).includes("token/secret"));
  for (const parts of [["AK", "IA"], ["AS", "IA"]]) {
    assert.ok(types(parts.join("") + "Q".repeat(16)).includes("token/secret"));
  }
  assert.ok(types(["AI", "za", "q".repeat(35)].join("")).includes("token/secret"));
  const segment = ["ey", "J", "q".repeat(12)].join("");
  assert.ok(types([segment, segment, "q".repeat(20)].join(".")).includes("token/secret"));
  assert.ok(types(["Bear", "er ", opaque()].join("")).includes("token/secret"));
  assert.deepEqual(types(["Bear", "er YOUR_", "VALUE_HERE"].join("")), []);
});

test("literal assignments in JSON, YAML and source code", () => {
  const names = [["api", "Key"], ["api_", "key"], ["client-", "secret"], ["access_", "token"],
    ["pass", "word"], ["private_", "key"], ["author", "ization"]];
  for (const parts of names) {
    const name = parts.join("");
    assert.ok(types(assignment(name, opaque())).includes("token/secret"));
    assert.ok(types(`{${JSON.stringify(name)}: ${JSON.stringify(opaque())}}`).includes("token/secret"));
    assert.ok(types(`const ${name.replaceAll("-", "_")} = '${opaque()}';`).includes("token/secret"));
  }
  for (const value of ["example", "REDACTED", "your_value_here", "replace-me", "null", "true", "xxx"]) {
    assert.deepEqual(types(assignment(["api_", "key"].join(""), value)), []);
  }
  for (const value of ["process.env.SYNTHETIC_VALUE", "import.meta.env.SYNTHETIC_VALUE", "$SYNTHETIC_VALUE",
    "${SYNTHETIC_VALUE}", "${{ secrets.SYNTHETIC_VALUE }}"]) {
    assert.deepEqual(types(assignment(["api_", "key"].join(""), value)), []);
  }
});

test("workflow permissions have narrow block and inline mapping exceptions", () => {
  const body = [
    "permissions:", `  ${permission()} # deployment permission`,
    "jobs:", "  deploy:", "    permissions:", `      ${permission("'read'")}`,
    "    steps:", "      - run: echo ready",
    `permissions: { ${permission("none")}, contents: read }`,
  ].join("\n");
  assert.deepEqual(scanText(body, ".github/workflows/pages.yml"), []);
  assert.deepEqual(scanText(body, ".github/workflows/pages.yaml"), []);
  assert.ok(types(body).includes("token/secret"));
  assert.ok(types(permission(), ".github/workflows/pages.yml").includes("token/secret"));
  assert.ok(types(`env:\n  ${permission()}`, ".github/workflows/pages.yml").includes("token/secret"));
  assert.ok(types(`permissions:\n  ${permission(opaque())}`, ".github/workflows/pages.yml").includes("token/secret"));
  const extra = `permissions: { ${permission()}, ${assignment(["api_", "key"].join(""), opaque())} }`;
  assert.ok(types(extra, ".github/workflows/pages.yml").includes("token/secret"));
  assert.ok(types(`permissions:\n  ${permission()} # ${address()}`, ".github/workflows/pages.yml").includes("email"));
  const scalar = ["run: |", "  permissions:", `    ${permission()}`].join("\n");
  assert.ok(types(scalar, ".github/workflows/pages.yml").includes("token/secret"));
});

test("code regexes and computed token variables are not credential literals", () => {
  assert.deepEqual(types("const tokens = /literal/g;"), []);
  assert.deepEqual(types("const token = match[0];"), []);
  assert.ok(types(assignment(["access_", "token"].join(""), opaque())).includes("token/secret"));
});

test("public SVG namespaces do not exempt sensitive data on the same line", () => {
  for (const suffix of ["/2000/svg", "/1999/xlink", "/XML/1998/namespace"]) {
    const value = ["http://", "www.w3.org", suffix].join("");
    assert.deepEqual(types(`<svg xmlns:public="${value}"></svg>`, "icon.svg"), []);
  }
  const namespace = ["http://", "www.w3.org", "/2000/svg"].join("");
  const declaration = `<svg xmlns="${namespace}"`;
  assert.deepEqual(types(`${declaration}></svg>`, "icon.svg"), []);
  assert.ok(types(`${declaration} data-note="${address()}"></svg>`, "icon.svg").includes("email"));
  assert.ok(types(`${declaration} data-note="${home()}"></svg>`, "icon.svg").includes("POSIX home path"));
  assert.ok(types(`<svg xmlns="${home()}"></svg>`, "icon.svg").includes("POSIX home path"));
});

test("existing PII checks and line numbering survive CRLF and CR input", () => {
  const numeric = ["123", "45", "6789"].join("-");
  const telephone = ["+1", "555", "010", "0142"].join(" ");
  const findings = scanText(["safe", address(), numeric, telephone].join("\r\n"), "sample.txt");
  assert.ok(findings.some((finding) => finding.line === 2 && finding.type === "email"));
  assert.ok(findings.some((finding) => finding.line === 3 && finding.type === "SSN"));
  assert.ok(findings.some((finding) => finding.line === 4 && finding.type === "phone number"));
  assert.equal(scanText(["safe", address()].join("\r"), "sample.txt")[0].line, 2);
  const base = ["4", "2".repeat(14)].join("");
  const sum = [...base].reverse().reduce((total, digit, index) => {
    const n = Number(digit) * (index % 2 === 0 ? 2 : 1);
    return total + (n > 9 ? n - 9 : n);
  }, 0);
  assert.ok(types(base + ((10 - sum % 10) % 10)).includes("payment card number"));
  assert.ok(!types("0".repeat(16)).includes("payment card number"));
});

test("findings contain only relative filename, line and type; reports escape control characters", () => {
  const value = opaque();
  const findings = scanText(assignment(["api_", "key"].join(""), value), "nested/sample.txt");
  assert.deepEqual(findings, [{ file: "nested/sample.txt", line: 1, type: "token/secret" }]);
  assert.equal(formatFinding(findings[0]), "nested/sample.txt:1: token/secret");
  assert.ok(!JSON.stringify(findings).includes(value));
  assert.ok(!formatFinding(findings[0]).includes(value));
  assert.equal(formatFinding({ file: "odd\nname.txt", line: 2, type: "email" }), "odd\\u000aname.txt:2: email");
});

test("filesystem scan includes hidden text and same-named scripts, skips Git and binary data", async (t) => {
  const root = await fixture(t);
  await mkdir(join(root, ".git"));
  await mkdir(join(root, "nested"));
  await writeFile(join(root, ".hidden.txt"), address());
  await writeFile(join(root, "nested", "check-public.mjs"), address());
  await writeFile(join(root, ".git", "ignored.txt"), address());
  await writeFile(join(root, "binary.dat"), Buffer.concat([Buffer.from([0]), Buffer.from(address())]));
  await writeFile(join(root, "invalid.dat"), Buffer.concat([Buffer.from([255]), Buffer.from(address())]));
  await writeFile(join(root, "safe.txt"), "A safe synthetic fixture.");
  assert.deepEqual(await scanPortfolio(root), [
    { file: ".hidden.txt", line: 1, type: "email" },
    { file: "nested/check-public.mjs", line: 1, type: "email" },
  ]);
});

test("generated build and dependency directories are outside the source scan", async (t) => {
  const root = await fixture(t);
  for (const directory of ["target", "node_modules", "_site"]) {
    await mkdir(join(root, directory));
    await writeFile(join(root, directory, "generated.txt"), address());
  }
  assert.deepEqual(await scanPortfolio(root), []);
});

test("external directory links are reported without traversing their targets", async (t) => {
  const root = await fixture(t);
  const external = await fixture(t);
  await writeFile(join(external, "outside-only.txt"), address());
  if (!await linkOrSkip(t, external, join(root, "linked"), process.platform === "win32" ? "junction" : "dir")) return;
  assert.deepEqual(await scanPortfolio(root), [{ file: "linked", line: 1, type: "symbolic link" }]);
});

test("internal directory links are rejected too", async (t) => {
  const root = await fixture(t);
  await mkdir(join(root, "inside"));
  await writeFile(join(root, "inside", "sample.txt"), address());
  if (!await linkOrSkip(t, join(root, "inside"), join(root, "shortcut"), process.platform === "win32" ? "junction" : "dir")) return;
  assert.deepEqual(await scanPortfolio(root), [
    { file: "inside/sample.txt", line: 1, type: "email" },
    { file: "shortcut", line: 1, type: "symbolic link" },
  ]);
});

test("file links are never read", async (t) => {
  const root = await fixture(t);
  const external = await fixture(t);
  await writeFile(join(external, "sample.txt"), address());
  if (!await linkOrSkip(t, join(external, "sample.txt"), join(root, "linked.txt"), "file")) return;
  assert.deepEqual(await scanPortfolio(root), [{ file: "linked.txt", line: 1, type: "symbolic link" }]);
});

test("dangling links fail closed", async (t) => {
  const root = await fixture(t);
  if (!await linkOrSkip(t, join(root, "missing.txt"), join(root, "dangling.txt"), "file")) return;
  assert.deepEqual(await scanPortfolio(root), [{ file: "dangling.txt", line: 1, type: "symbolic link" }]);
});

test("a symbolic scan root is refused", async (t) => {
  const root = await fixture(t);
  const external = await fixture(t);
  const destination = join(root, "linked");
  if (!await linkOrSkip(t, external, destination, process.platform === "win32" ? "junction" : "dir")) return;
  await assert.rejects(scanPortfolio(destination), { message: "Expected a regular directory." });
});

test("import is silent and does not execute CLI even with unrelated argv", () => {
  const result = spawnSync(process.execPath, ["--input-type=module", "--eval",
    `await import(${JSON.stringify(new URL("./check-public.mjs", import.meta.url).href)})`, "unrelated"], { encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "");
});

test("CLI rejects path arguments without scanning them", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, "outside-only.txt"), address());
  const result = spawnSync(process.execPath, [scanner, root], { encoding: "utf8" });
  assert.equal(result.status, 2);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr.trim(), "Usage: node scripts/check-public.mjs");
});

test("CLI root is anchored to the portfolio regardless of cwd", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, "outside-only.txt"), address());
  const result = spawnSync(process.execPath, [scanner], { cwd: root, encoding: "utf8" });
  assert.ok([0, 1].includes(result.status));
  assert.equal(result.stderr, "");
  assert.ok(!result.stdout.includes("outside-only.txt"));
  assert.ok(!result.stdout.includes(address()));
});

test("CLI aliases execute with the physical portfolio root, including preserved symlinks", async (t) => {
  const root = await fixture(t);
  const alias = join(root, "alias.mjs");
  await writeFile(join(root, "outside-only.txt"), address());
  if (!await linkOrSkip(t, scanner, alias, "file")) return;
  const rejected = spawnSync(process.execPath, [alias, "unexpected"], { encoding: "utf8" });
  assert.equal(rejected.status, 2);
  assert.equal(rejected.stdout, "");
  assert.equal(rejected.stderr.trim(), "Usage: node scripts/check-public.mjs");
  for (const flags of [[], ["--preserve-symlinks-main"]]) {
    const result = spawnSync(process.execPath, [...flags, alias], { cwd: root, encoding: "utf8" });
    assert.ok([0, 1].includes(result.status));
    assert.ok(result.stdout.trim().length > 0);
    assert.ok(!result.stdout.includes("outside-only.txt"));
    assert.equal(result.stderr, "");
  }
});
