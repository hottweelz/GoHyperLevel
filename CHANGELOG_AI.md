# AI handoff

## 2026-12-11 15:30 EST · Codex · Pre-VM US invoicing

Implemented the fork’s local invoicing brief on `main`, starting at upstream v1.0.77 (`09ea313`). Codex owned integration, review, verification, and Git. Luna workers covered document rendering, settings, dates, mail transports, agency and integration screens, MCP metadata and translation, baseline comparisons, and a browser check.

### Changes and decisions

- New drafts use the issuing location’s default currency. A US seller gets USD automatically. A caller can choose another supported currency. Product selection uses the invoice currency.
- The PDF, public page, and invoice email use the document language. Locations can save an email subject and body. Finalized snapshots retain their language, including the German fallback for older snapshots. Invoice date-picker input and legacy UTC-midnight due dates retain their calendar day in New York.
- Mailgun sends multipart files. Resend, Postmark, Brevo, SES, and the connected Gmail/Outlook mailbox transport forward the attachment bytes using their supported formats.
- Translated the core agency pages, integrations catalog, and titles and descriptions for 357 built-in MCP tools plus the two compact tools. The MCP server uses Accept-Language. Provider-specific setup consoles, some admin settings, plugin-supplied text, and MCP input schemas can still show German.
- Corrected a stray uncommented line in `.env.example` that prevented Docker Compose from parsing the sample. Documented how to build the fork’s image for the VM.

### Files

- Server invoice changes include `server/modules/{payments,invoicing,stripe,pay-registry,agent-ops-tools,dunning-invoices}.ts`, `server/core/page.ts`, `server/services/invoice-*.ts`, `einvoice-model.ts`, `dunning-pdf.ts`, and `mobile-read.ts`.
- Mail changes include the email provider module and service, messaging, and mailbox sending. MCP changes include the MCP module, English catalog, and locale selection. Web changes cover invoice settings and editing, agency pages, the integration catalog and status formatter, and their English catalogs and registry.
- Tests cover invoice preferences, documents, PDF, dates, English customer surfaces, provider requests, connected mailbox attachments, and MCP discovery. Setup instructions are in [docs/invoicing.md](docs/invoicing.md#us-english-invoices). Added project-local [MEMORY.md](MEMORY.md).

### Verification

- Installed locked dependencies with `npm ci`. On Node 22.23.4, `npm run build`, `npm run typecheck`, and `npm run i18n:check` passed. Docker Compose configuration passed. The opt-in Docker image smoke test was skipped.
- Focused Vitest checks covered 16 files with 211 passing tests and one opt-in skip. A separate full mobile test file passed 25/25. A live Chrome check against the local compiled server and web assets saved English/USD, created an invoice, edited and finalized its New York due date, and checked the date in the public page and extracted PDF text.
- The US acceptance test compared the mocked Mailgun file to the public PDF byte for byte. The PDF, page, and email displayed $1,000.00 and 12/11/2026. The test also verified the frozen content guard (HTTP 409) and saved templates. The German tests checked the PDF, page, and email.
- Broad regression used five workers and split off the i18n, MCP localization, and bundle-budget files. The 425-file batch initially returned 5,995 passes, 18 failures, eight skips, and one suite teardown timeout. Two agency assertions and one Compose assertion passed after fixes. Fourteen other failing assertions also failed in a pristine archive of `09ea313` on this Mac. They were in agent coverage, own roles, Office, presence, date workflows, voice, CRM appointment cancellation, and XR. A testimonial upload socket failure and the record-access teardown timeout remain unclassified. The full suite is still red.
- Tests used fictional records and local or mocked transports. Live Mailgun inbox receipt and VM deployment remain unverified.

### Lessons learned

- **Mistake.** The first agency translation edit moved the tab list, and two existing tests failed.
- **Root cause.** The existing simple-mode coverage reads the tab tuples from the agency page source.
- **Future trigger.** When changing agency navigation, check how the simple-mode tests read the tabs.
- **Required behavior change.** Keep the tab tuple list discoverable and apply translations to the display labels.
- **Verification step.** Run `tests/easy-settings.test.ts` and the i18n check. Both passed after the fix.
- **Durable memory update.** Added the invoice locale, snapshot, due-date, and staging conventions to project-local MEMORY.md.

### Next steps

1. Resolve or explicitly accept the outstanding regression results before promoting a release.
2. Stage this fork’s image on the VM when authorized. Follow the [acceptance check](docs/invoicing.md#us-english-invoices) with an authorized Mailgun sandbox recipient and compare the received attachment to the public PDF.

**For the next agent.** This checkout began with a maintainer-supplied, untracked AGENTS.md. It was left in place. The delivery target is the fork’s tracked `origin/main`. Earlier project-local continuity files were absent.
