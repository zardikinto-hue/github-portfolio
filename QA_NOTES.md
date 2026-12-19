# QA notes: accessibility and UX

Static review of the current portfolio pages, styles, scripts and release files.

## Findings

- **Resolved — contrast:** the Tidepool art label now has a light foreground on the teal field.
- **Resolved — filter feedback:** the filter group has `role="group"`, and `script.js` announces the visible project count through `#filter-status`.
- **Resolved — empty contact CTA:** the main page now links to the local Signal lab instead of an unowned generic profile.
- **Resolved — motion control:** the signal board has an explicit pause/resume button and still honors reduced motion.
- **Resolved — visual review:** browser checks covered the lab, Tidepool and Tone lab at 360, 768 and 1440 pixels, including keyboard controls; the concept pages were also checked in print layout.
- **Resolved — Briefline:** the local brief builder has a named form, focus indicators, live preview feedback, Markdown copy/download/print actions, and browser coverage at all three widths.
- **Resolved — Statefold:** the interaction contract tool imports Briefline Markdown, exposes a four-state path, keeps export local, and passes browser coverage at all three widths.
- **Resolved — Watch Policy Lab:** the browser companion covers logical time, due checks, backoff, pause/resume, reset and bounded event history at all three widths.
- **Resolved — Pulse Queue Lab:** the browser companion covers queue navigation, repeat modes, seeded shuffle and local favorite refresh behavior at all three widths.
- **Open — privacy scope:** the checker catches supported text patterns; it is not proof that every possible file format contains no personal information. Re-run it after edits and review the allowlist.

## Utility checks

Each utility has Node checks for parsing or calculations and an interaction module for the browser suite. The English and Russian catalogues share categories, search and an empty state. Russian search includes local aliases such as «сортировка» and «дубликаты».

The twenty-four utility pages cover CSV quoting and formula-safe export, keyed JSON differences, timestamp precision and daylight saving offsets, unrounded WCAG thresholds, incomplete decision scores and Unicode text sorting. URL Works excludes credentials and edits query pairs without fetching the address. Bytewise keeps byte/bit and decimal/binary units explicit. Regex Lens runs each pattern in a fresh Web Worker, stops exhaustive work at 450 ms and rejects results above 200,000 characters or 20,000 capture values. Line Patch computes bounded line diffs and GNU-style unified hunks. Outline parses ATX headings outside fences, uses one nesting step per open heading and suffixes duplicate anchors. Amortize uses integer cents, half-up rounding and final-payment adjustment for extra principal. Split Ledger allocates integer cents by largest remainder with stable tie-break. Daymark uses strict proleptic Gregorian date-only arithmetic and half-open date ranges. Codepoint rejects unpaired surrogates instead of silently replacing them during encoding. Netmask parses strict dotted-decimal IPv4, handles /31 and /32 host rules correctly and caps equal-subnet rows at 256 with exact totals. Radix converts bounded signed inputs in bases 2–36 with native BigInt and rejects misplaced separators. Unitwise uses exact rational conversion factors, applies temperature as an affine transform with a 0 K lower bound and reports when results are rounded. Clampcraft derives CSS fluid values from explicit viewport endpoints. Cronwell parses bounded five-field schedules and applies documented day-of-month/day-of-week matching rules. Hueboard generates a deterministic 11-step HSL lightness palette and reports WCAG contrast against black and white. Framefit calculates contain, cover, fill, none and scale-down geometry with percentage focal positions and no image uploads. Statwell summarizes a bounded numeric list with explicitly selected Tukey hinge quartiles and stable standard deviations. Paperdesk computes page sizes, printable bounds, scaled content and a matching local print stylesheet. Pending file imports cannot replace input after a later edit or clear action. JSON comparisons reject excessive nesting and unsafe numeric IDs. Exports require a current valid result.
