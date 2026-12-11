# GoHyperLevel fork

- Invoice preferences belong to the issuing location. Configure them under Settings → Invoices or through `/api/invoice-settings`. A user’s interface language controls the app menus. The location’s invoice language controls customer documents.
- Finalization saves the language in the invoice snapshot. A snapshot without a language uses German. Keep stored snapshots and their hashes intact when changing presentation code.
- For invoice due dates, a date-picker value and a legacy UTC-midnight value represent the stated calendar day. Other timestamps represent instants in the issuing location’s timezone.
- For local acceptance, use fictional invoices and mock transports. Test Mailgun delivery with a sandbox and an authorized test recipient. Build the fork’s image when staging it on a VM. See [US English invoices](docs/invoicing.md#us-english-invoices).
- Mailgun Logs can report a larger attachment size than the decoded PDF. Correlate events by message ID, domain, recipient, filename, and media type. Verify byte identity against the attachment saved from the recipient’s inbox. Recheck an existing submission with `verifySandboxInvoice` before considering another send.
- On the OptiPlex, Docker Compose uses a host-local override that pins the application image and the clean release build context. Inspect the effective Compose configuration and running image’s OCI revision to identify the live release. The base checkout and package version can be shared across different builds.
- The demo CLI and demo-mode resets share `PGHL_DEMO_LANG=en`. German is the default. Keep programmatic selectors, random draw order and relative dates stable across translations.
- Fork CI gates the focused checks. The full-suite report compares exact failing assertions with the upstream baseline, and lists known intermittent results separately. Review newly reported failures before changing that baseline.
- The full regression shards use Node 22.23.4. Before advancing that pin, verify `tests/mcp-sweep.test.ts` on the candidate runtime. Node 22.23.5 crashed in SQLite FTS5 on both upstream and the fork.
