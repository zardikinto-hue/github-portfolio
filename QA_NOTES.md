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
