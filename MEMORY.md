# GoHyperLevel fork

- Invoice preferences belong to the issuing location. Configure them under Settings → Invoices or through `/api/invoice-settings`. A user’s interface language controls the app menus. The location’s invoice language controls customer documents.
- Finalization saves the language in the invoice snapshot. A snapshot without a language uses German. Keep stored snapshots and their hashes intact when changing presentation code.
- For invoice due dates, a date-picker value and a legacy UTC-midnight value represent the stated calendar day. Other timestamps represent instants in the issuing location’s timezone.
- For local acceptance, use fictional invoices and mock transports. Test Mailgun delivery with a sandbox and an authorized test recipient. Build the fork’s image when staging it on a VM. See [US English invoices](docs/invoicing.md#us-english-invoices).
- Mailgun Logs can report a larger attachment size than the decoded PDF. Correlate events by message ID, domain, recipient, filename, and media type. Verify byte identity against the attachment saved from the recipient’s inbox. Recheck an existing submission with `verifySandboxInvoice` before considering another send.
