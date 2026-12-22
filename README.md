# Signal / craft portfolio

A small, static portfolio for an independent developer working across Rust,
web interfaces, real-time graphics and 3D production.

The page is intentionally self-contained:

- plain HTML, CSS and JavaScript
- no framework, tracker or external runtime asset
- responsive layout with keyboard focus states
- reduced-motion support
- project descriptions written as public directions, not private source code

## Featured directions and demos

| Direction | Focus |
| --- | --- |
| Pulse | Music workspace concept plus the [`pulse-core`](projects/pulse-core/) Rust demo |
| Shelf Signal | Watcher concept plus the [`watch-policy`](projects/watch-policy/) Rust demo |
| Home Layer | Static portfolio site and Signal lab |
| Tidepool | Canvas 2D aquarium study |
| Stagecraft | Procedural Web Audio study |
| Briefline | Local project brief builder with Markdown export |
| Statefold | Interaction states and Briefline import |
| Tablecraft | CSV/TSV cleanup, deduplication and JSON export |
| Diffdesk | Keyed JSON snapshot comparison |
| Epoch Desk | Unix timestamps, ISO dates and time zones |
| Contrast Bench | WCAG contrast checking and CSS export |
| Scopepad | Weighted decision matrix and local export |
| Text Loom | Line cleanup, deduplication, sorting and Markdown lists |
| URL Works | Local URL inspection and query parameter editing |
| Bytewise | File size, transfer rate and duration estimates |
| Regex Lens | Time-limited regular expression checks in a Web Worker |
| Line Patch | Line-by-line text comparison with unified diff export |
| Outline | Markdown headings to a duplicate-safe nested table of contents |
| Amortize | Loan payments, extra principal and an amortization schedule |
| Split Ledger | Exact bill sharing with tax, tip and custom weights |
| Daymark | Calendar and business-day counts with optional holidays |
| Codepoint | UTF-8 hex, Base64, URL, JSON and Unicode code-point inspection |
| Hashmark | SHA-256, SHA-384 and SHA-512 for exact local file bytes (up to 32 MiB) or pasted UTF-8 text (up to 500,000 UTF-16 units) |
| Netmask | IPv4 CIDR breakdown and bounded equal-subnet planning |
| Radix | Exact signed integer base conversion for bases 2–36 |
| Unitwise | Exact unit conversion across six everyday categories |
| Clampcraft | Responsive CSS `clamp()` values for fluid type and spacing |
| Cronwell | Five-field cron explanations and upcoming local run times |
| Hueboard | Eleven-step monochrome palettes with black and white contrast checks |
| Framefit | Image fit and crop geometry with `object-fit` CSS output |
| Statwell | Descriptive statistics and quartiles for a bounded number list |
| Paperdesk | Paper presets, printable area, scale and print CSS |
| JSON Desk | Strict JSON syntax check, formatting and minification with source lexemes preserved |
| Pixelpress | Local PNG, JPEG and WebP resizing with explicit Canvas export |
| Setwise | Compare two line-based lists for shared entries, one-sided items and duplicates |
| Subshift | Shift plain SRT or WebVTT subtitle timing and export either format |
| Calforge | Create one local .ics event file: UTC, floating local time or all-day |
| Semview | Parse and compare strict Semantic Versioning 2.0.0 values without ranges, prefixes or registry access |
| Specwise | Calculate CSS selector specificity, including CSS4 selector functions, with explicit syntax limits |
| Headerwise | Review pasted HTTP headers for basic syntax and duplicates, then produce a redacted field-only copy |
| Claimview | Decode compact JWT headers and claims locally; inspect standard time claims without verifying signatures or validity |
| Policy Lens | Inspect pasted Content-Security-Policy structure, duplicates and advisory source risks without browser validation |
| Link Ledger | Inventory Markdown links and images, and find unresolved reference labels and duplicate definitions without opening destinations |
| Column Atlas | Profile pasted CSV or TSV columns for empty and distinct cells, inferred types, numeric ranges and uneven rows |
| Pointer Studio | Resolve an RFC 6901 JSON Pointer and inspect a node's shape without revealing its value |
| Cookie Lens | Review one Set-Cookie field per line for flags and attribute structure without exposing names or values |
| Header Diff | Compare two header blocks by field names, additions, removals, count changes and duplicates without showing values |
| Cache Map | Review Cache-Control directive structure, repeats and limited advisory combinations without exposing arguments |

Browse the searchable [tools collection](tools.html), also available
[in Russian](tools-ru.html). Application interfaces are in English. Inputs stay
in page memory; use the explicit copy or download actions to keep a result.
Both catalogues list 48 tools: 25 Data, 6 Planning, 6 Time, 6 Design, 2 State
simulators and 3 Experiments. The public allowlist contains 182 files.

The included browser demos are `lab.html`, `tidepool.html`, `tone-lab.html` and
[`brief-builder.html`](brief-builder.html). Briefline builds a short project
brief entirely in the browser and exports Markdown without network or storage.
[`statefold.html`](statefold.html) imports that brief and maps its interaction
states into a second local Markdown contract.
[`watch-policy-lab.html`](watch-policy-lab.html) is a browser companion for the
Rust scheduling policy, with logical time, bounded backoff and visible history.
[`pulse-queue-lab.html`](pulse-queue-lab.html) does the same for queue
transitions, repeat modes, seeded shuffle and local favorite overrides.
[`rust-demos.html`](rust-demos.html) gives run commands for the Rust crates under
[`projects/`](projects/). The source privacy scan checks common text patterns;
review public files before each commit and publication.

Open `ru.html` for the Russian portfolio. Browser experiments are in `lab.html`,
`tidepool.html` and `tone-lab.html`. See [`projects/`](projects/) for the Rust source.

The pages distinguish small working demos from concept directions. The public
Pages artifact is built from an allowlist and does not include private project
directories or their assets.

## Run locally

Open `index.html` directly, or run a local server:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080`.

## Run release checks

```bash
node scripts/check-public.mjs
node scripts/smoke-test.mjs
```

The first command scans this folder for common personal-data and secret patterns
without printing matched values. The second checks local links, page basics and
JavaScript syntax. The Pages workflow runs both checks, then builds the explicit
public allowlist into `_site/`.

## Publish with GitHub Pages

1. Create an empty public repository.
2. Use this folder as its root, including `.github/workflows/pages.yml`. Review
   `git status` and the files to be committed; keep `_site/`, `target/` and local
   configuration out of the commit.
3. Push the default branch.
4. In **Settings → Pages**, select **GitHub Actions**. The workflow checks the
   repository and deploys only the files copied into `_site/`.

To inspect the deployable files locally, run `node scripts/build-public.mjs --strict`
and then `node scripts/smoke-test.mjs --site`. Generated `_site/` and Rust `target/`
directories are ignored by Git. The source privacy scan excludes `.git`, `_site`,
`target` and `node_modules`; it does not inspect binaries or guarantee that every
possible form of personal information will be detected.

Before publishing, add only the public identity and contact link you actually
want to use. No personal contact information is required for the page to work.

## Optional browser checks

The normal checks have no npm dependencies. For real browser regression checks,
install the pinned development dependency with `npm install`, build with
`npm run build`, and run `npm run test:browser`. Chrome must already be installed;
`BROWSER_EXECUTABLE_PATH` can select another compatible Chromium browser.

The browser suite serves only the generated allowlist on a temporary loopback
port. It checks forty-five pages per selected width (360, 768 or 1440 pixels), keyboard controls, filter
counts, particle limits, worker limits, and native audio start/stop behavior. It closes its own
browser and server when finished. Captures are disabled unless an external
temporary `PORTFOLIO_CAPTURE_DIR` is explicitly supplied.

`npm test` runs the release tooling tests and the application edge-case tests.
The browser checks cover both tool catalogues and the 34 utilities with dedicated
interaction scenarios. The CI workflow runs the same dependency-free Node tests.

After pushing an already checked build, `npm run verify:pages` checks the current
commit's GitHub Actions result and compares every published file with `_site/`.
