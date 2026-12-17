# Public release check

This folder contains a public presentation layer plus a small, separately
written Rust demo. The Pages artifact is built from an explicit allowlist and
does not include the repository's project source directories.

Checked on 2026-12-17 for the current working tree:

- the text privacy scan found no matches for its supported patterns
- the manual review found no intended email, username, phone number, credential or private key
- the Pages build copies only the allowlisted public files
- no image, audio, model or log files are part of the Pages allowlist
- no third-party library download is needed

The scan is a limited text-pattern check. It cannot prove that arbitrary
personal information is absent from every possible file format, so review the
working tree again before each real publication.

The source scan skips `.git`, `node_modules`, Rust `target` and generated
`_site` directories. Build artifacts can contain machine-local compiler paths
and are excluded from Git and the Pages allowlist. The builder copies public
source bytes into `_site`; run `smoke-test.mjs --site` to check its local links.

The project names and descriptions are public-facing case studies. `Shelf
Signal` is a generic retail concept with no retailer affiliation. `Pulse` is a
provider-agnostic music direction; its included Rust demo has no network,
account or provider integration.
