# GoHyperLevel upstream contribution plan

Checked on 2026-12-11 against [upstream main at 09ea313](https://github.com/BAISESYSTEMS/GoHyperLevel/commit/09ea313839fcc83c9c05b040aec32c392f5d0691) and [fork ae189ce](https://github.com/hottweelz/GoHyperLevel/commit/ae189ceb163c11c3526cb5a86f233680aa0da6a2). No PR has been opened.

Start with the [issue 25 draft](issue-25-demo.md). Keep its review independent of the larger translation work. The branch names below are proposals. Start each independent branch from refreshed upstream main. For a dependent branch, target its parent until that parent lands, then rebase and retarget to upstream main.

| Unit and proposed branch | Base | Stands alone? | Verification |
| --- | --- | --- | --- |
| A · `codex/english-demo` | main | Yes | 54 tests, CLI, build, typecheck and offline Docker seed |
| B · `codex/invoice-locale` | main | Yes for invoice presentation and preferences | 118 tests, i18n check |
| C · `codex/mail-attachments` | B for the full delivery path | Transport alone works on main | 49 transport tests, 9 more with B |
| D · `codex/agency-mcp-english` | main, after reconciling the i18n work below | Yes on the checked base | 40 tests, i18n check |
| E · `codex/shutdown-drain` | main | Yes | 14 tests and two successful container stops |
| F · `codex/ci` | Integrated A–E | No, the file list requires tests from the earlier changes | 23 focused files, all 430 full-suite files reported |

The A–E checks below used separate copies of upstream on Node 22.23.4, with only the specified changes and the existing locked dependencies. The combined B+C checks used mocked mail. Docker and Actions evidence comes from the integrated fork. Counts describe each check and can overlap. Recheck the actual branch head before submitting.

## Files and review boundaries

Paths in braces indicate separate files. Test names without a path mean `tests/<name>.test.ts`. Split the mixed commit `9aff9bc` by path and hunk for B–D. Leave the unrelated Enable Banking comment in `.env.example`, fork handoffs, deployment files and this planning folder out of the upstream patches.

### A · English demo for [issue 25](https://github.com/BAISESYSTEMS/GoHyperLevel/issues/25)

Cherry-pick `75b9126` and `25f2203` together. The 18-file patch matches the combined tree from both picks. It changes the demo-language hunk of `.env.example`, `docs/{demo-mode,self-hosting}.md`, `scripts/demo-seed.ts`, `server/modules/hq-template.ts`, `server/services/demo-seed.ts`, `server/services/demo-seed-{content,data,depth,extras,history,hq,hq-mails,messages,more,more-en,templates}.ts` and `tests/demo.test.ts`.

The isolated `demo`, `hq-template` and `docs` files passed 25, 9 and 20 tests. The CLI completed 5,574 steps with zero skips. The paired seed test checks record counts, deal values by stage and status, dates and repeat runs. Keep German as the default. Before review, add an Unreleased note and the configuration example to both READMEs per [CONTRIBUTING.md](../../CONTRIBUTING.md).

### B · Invoice language, currency and calendar dates

- Include `server/core/page.ts`, `server/modules/{agent-ops-tools,dunning-invoices,invoicing,pay-registry,payments,stripe}.ts`, `server/services/{dunning-pdf,einvoice-model,mobile-read}.ts` and `server/services/invoice-{doc,flow,model,pdf,preferences,presentation,render,zugferd}.ts`.
- Include `web/src/pages/{InvoiceSettings,Payments}.tsx`, `web/src/i18n/en/{invoices,settings}.ts`, only the `InvoicePreferences` selector in `web/src/i18n/registry.ts`, and the US invoice section of `docs/invoicing.md`. Keep the template and attachment wording together in `sendInvoice`. Upstream already supplies PDF and XML attachments to the transport.
- Include changes to `invoice-preferences`, `invoice-flow`, `invoice-docs` and `invoice-pdf`. Run those plus `einvoice`, `invoice-tools`, `creator-dunning` and `creator-mobile`. All 118 passed. Check that a later settings edit preserves an issued snapshot, that legacy snapshots retain their hash and German fallback, and that New York date-only deadlines survive daylight-saving changes.

### C · Provider and mailbox attachment delivery

- The independent patch is `server/modules/email-providers.ts`, `server/services/{email-providers,mailbox-send,messaging}.ts` and the `channels-email` and `mailbox-gmail` tests. All 49 tests passed on main. Preserve text XML and binary PDF bytes through Resend, Postmark, SES, Brevo, Mailgun and the connected mailbox path.
- Stack the complete proposal on B so `tests/us-invoicing.test.ts` checks the public PDF against the attachment. The additional `scripts/mailgun-sandbox-invoice.ts`, `tests/mailgun-sandbox-invoice.test.ts` and sandbox subsection of `docs/invoicing.md` belong together. The two test files passed nine cases on B+C. Keep the live sender opt-in and run only the offline tests in CI. Omit the sandbox utility and its corresponding CI entry together if upstream wants transport only.

### D · Agency, integrations and MCP discovery

- Include `web/src/pages/{Agency,AgencyBanners,AgencyLists,AgencyPlatform,CogneeAgency,Integrations}.tsx`, `web/src/pages/integration-status.ts`, `web/src/i18n/en/{agency,agency-screens,integration-data,integrations}.ts` and the agency and integration hunks of `web/src/i18n/registry.ts`.
- Include `server/modules/mcp.ts`, `server/services/{mcp-en,mcp-localization}.ts` and `tests/mcp-localization.test.ts`. Keep tool identifiers, input schemas and results stable. Only discovery metadata and search need localization.
- The `agency`, `integrations`, `mcp-localization` and `i18n` files passed 40 tests. After reconciling #44, check the actual pages in German, English and Spanish. The isolated tests do not establish visual coverage.

### E · Graceful shutdown

Cherry-pick `b00b3d6` for `server/core/app.ts`, `server/index.ts` and `tests/shutdown.test.ts`. The `shutdown`, `scheduler` and `robustness` checks passed 14 tests. With an authenticated presence stream open, the integrated image stopped in 293 ms. A controlled stop of the deployed service took 554 ms. Both exited 0 inside the 30-second deadline.

### F · CI

Extract only `.github/workflows/ci.yml` from `ae189ce`. Its source commits are `ce794f1`, `679828f`, `d4ca25a` and `ae189ce`. Keep build, typecheck, i18n and focused tests required. Discuss upstream's existing full-suite gate with maintainers before proposing any relaxation. Refresh the failure baseline on the target revision. Verify the MCP sweep before changing the full-suite runtime pin.

The [push run](https://github.com/hottweelz/GoHyperLevel/actions/runs/48891246119) passed required checks, including Docker and Android. Focused tests had 287 passes and one opt-in skip. The informational report covered 430 of 430 files with 6,039 passes, eight known failures, eight skips and zero failures outside the documented baseline. The PR trigger is configured. No PR run was requested.

## Rebase and conflict resolution

At `ae189ce` the fork was 17 commits ahead and zero behind the checked upstream main. A detached rebase in a disposable clone left `ae189ce` unchanged. Separate rebase trials onto the two open PR heads stopped at `9aff9bc`. Three-way merge checks gave the same conflict paths. The demo patch alone passed `git apply --cached --check` against all three bases.

| Open PR | Checked head | Conflict result |
| --- | --- | --- |
| [#43 · Server text in the UI language](https://github.com/BAISESYSTEMS/GoHyperLevel/pull/43) | `8b8b8eb` | Two content conflicts in `server/modules/invoicing.ts` and `web/src/i18n/registry.ts` |
| [#44 · Remaining pages, tours and handbook](https://github.com/BAISESYSTEMS/GoHyperLevel/pull/44) | `0601294` | Ten total, including the two above, two add/add catalogs and six page conflicts below |

The #44 head contains #43 and two later commits. If both land, start from the merged upstream tip and apply the fork changes once. Check the actual merge base again if either PR is squashed or rebased.

1. In `server/modules/invoicing.ts`, keep #43's `settingsOut(loc, lang)`, `dataLang(ctx.req)` for both GET and PUT, and translated range and tax labels. Add B's validated overrides and resolved invoice language and currency. Keep document notes and issued snapshot language independent of the operator's UI language.
2. Keep #43's namespace definitions in `web/src/i18n/registry.ts` and loaders in `web/src/i18n/catalogs.ts`. Discard the obsolete inline loader block. Supply English and Spanish entries for any new keys in complete namespaces. Preserve German source strings.
3. For #44's add/add conflicts in `web/src/i18n/en/{agency,integrations}.ts`, start with upstream catalogs and add only missing keys. Preserve interpolation tokens and plural forms. Use upstream server data translations for catalog fields when available. Check whether the fork's `integration-data.ts` and `integration-status.ts` still add coverage before carrying them forward.
4. Resolve `web/src/pages/{Agency,AgencyLists,AgencyPlatform,CogneeAgency,Integrations,InvoiceSettings}.tsx` on the #44 versions. Port unique behavior and preference controls. Keep #44's `agency`, `ai`, `integrations` and `accounting` namespaces. Keep `AgencyBanners.tsx` in `gaps` where possible. Remove redundant `agencyScreens` entries and duplicate file ownership.
5. Review the clean merges in `server/core/app.ts` and `server/modules/pay-registry.ts` for shutdown draining, localized API responses and invoice-language payment buttons. Run build, typecheck, i18n, the affected checks above, `data-i18n-status` and `data-i18n-integrations` on the resolved tree. Recheck PDF bytes, invoice dates, MCP discovery and the live stream stop case.

These are proposed resolutions. The trials were discarded without changing either PR or rewriting the fork's main branch.
