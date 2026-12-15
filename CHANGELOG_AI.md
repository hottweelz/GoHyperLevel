# AI handoff

## 2026-12-15 08:44 EST · Codex · Demo dashboard clock in focused CI

[Run 21](https://github.com/hottweelz/GoHyperLevel/actions/runs/49551949060) passed the translation scan in 12.324 s at `f4074f4`. The only failure across all four shards also failed in the focused job. Codex reproduced it on unchanged `62d81fe` with `TZ=UTC`. Luna traced the date calculations. In `tests/demo.test.ts`, fixed the fixture clock at the default 03:00 reset. Used `performance.now()` for real elapsed time. Kept the dashboard, seed, bookkeeping and all thresholds unchanged. Updated this handoff.

All 26 demo tests and the 35-file selection passed in UTC, with one focused skip. Reran local shard 1 in New York time. All 26 demo tests passed. The combined local results matched the previous entry. The seven unrelated failures remain local checks to track separately.

### Lessons learned

- **Mistake** — The test used the runner clock for a fixed revenue threshold.
- **Root cause** — Payments at 11:56 and 12:31 UTC aged out of the 30-day window. The same fictional account showed 4,325.65 at reset and 2,964.29 at CI time.
- **Future trigger** — A demo assertion depends on a rolling date range.
- **Required behavior change** — Give the fixture and its reader the same clock. Measure execution time separately.
- **Verification step** — Compare both cutoff times and run the demo tests in UTC and New York time.
- **Durable memory update** — MEMORY.md update: not needed.

**Next step and note** — Verify the focused job and full regression gate on this push. Actual demo totals can still vary during the day.

## 2026-12-15 08:32 EST · Codex · Focused translation scan timeout

Codex worked on fork main without delegation. At `62d81fe`, the [focused job](https://github.com/hottweelz/GoHyperLevel/actions/runs/49467049162/job/152277943778) timed out after 20.814 s. The same scan passed in 9.130 s in shard 3 and 13.007 s on retry. In `tests/i18n.test.ts`, set a 60 s limit only for the repository scan. Kept all assertions, the 20 s default and the CI gate. Updated this handoff. No app or data changes.

- Delayed one registry read by 20.1 s outside the checkout. The real scan failed at 23.62 s before the fix and passed at 23.80 s after it. Without that delay, `npm run i18n:check` and all 12 language tests passed. The four-worker CI selection on Node 22.23.5 had 408 passes and one skip.
- Ran four Vitest shards on Node 22.23.4. All 474 files reported. Local results were 6,391 passes, seven failures and eight skips. Four upload errors and two XR path errors also failed on unchanged `62d81fe`. The billing order failure matched the saved upstream result at `tests/pm-time.test.ts:419`. All 21 tests in that file passed in isolation. No new local failure. The local gate flagged the billing order and two upload tests outside its exception list.

### Lessons learned

- **Mistake** — A repository scan used the same time limit as a small unit test.
- **Root cause** — Parsing the web and server sources can exceed 20 s under concurrent load.
- **Future trigger** — A focused check times out while its full regression shard passes.
- **Required behavior change** — Compare both timings and check the assertion before changing a limit.
- **Verification step** — Reproduce the slow scan and verify the focused job and all four reports on the pushed commit.
- **Durable memory update** — MEMORY.md update: not needed.

**Next step and note for the next agent** — Check the [main CI run](https://github.com/hottweelz/GoHyperLevel/actions/workflows/ci.yml?query=branch%3Amain) for this commit. Keep the local failures separate from the hosted results. No deployment is required.

## 2026-12-14 23:56 EST · Codex · Phase 5 scalability and compatibility

Checked the merge and deployment records for Phases 1 to 4. Verified Phase 4 on the OptiPlex. Merged the seven commits from `codex/phase-5-scalability-compatibility` into fork main at `3bd1e39`. The merge tree matched the tested branch.

Codex owned integration, browser checks, the mobile API, Git and deployment. Luna covered the clone helper and ad language. Terra 6.1 handled the React lifecycle, SaaS, Android and connector changes because they required checks across components. Sol 6.1 handled recovery and a separate review because failure handling protects stored data. Followed the local `AGENTS.md` and STE rules. Left the existing untracked `AGENTS.md` intact.

### Changes and verification

Ran the new tests against the original fork main `f9272fa` and the fixes. Used disposable data. Each finding had a failing case on main.

- **14** · `1b59e18` · A late response could replace the current result. In `web/src/ui.tsx`, each `useLoad` instance now checks its request number before it sets data, errors or loading state. All three cases in `tests/use-load-race.test.ts` changed from failure to pass. In the built Contacts page, the latest search stayed visible when the old request finished last.
- **15** · `03f977e` · The list loaded plans, subscriptions and usage for each account. Updated `server/modules/saas.ts`, `web/src/pages/Saas.tsx` and `docs/saas.md`. The server now searches and pages locations first. It batches the related records and groups monthly usage. The settings selector gets only IDs and names. In `tests/saas-locations-pagination.test.ts`, query counts rose from 7 to 304 on main as the account count rose from 2 to 121. The same requests now take five queries each, including authentication. Row comparison, Unicode search, page navigation and the selector passed.
- **16** · `ea3172c` · The HTTP thread ran SQLite checks and counts. Updated `server/services/backup-offsite.ts`, `server/modules/offsite-backup.ts` and `docs/{backups,performance}.md`. The worker and CLI use the same read-only checks. In `tests/offsite-verification.test.ts`, ten clients accessed contacts during checks on a 687,595,520-byte database. Local HTTP p95 fell from 377.27 to 1.70 ms for quick checks and from 369.62 to 1.12 ms for full checks. The limit is 200 ms. All 11 cases in that file, `tests/offsite-verification-jobs.test.ts` and `tests/offsite-failures.test.ts` passed. Failed checks and file errors kept prior snapshots and blocked pruning.
- **17** · `b3491e7` · Eleven calls required a browser API that some supported versions lack. Added `web/src/clone.ts` for plain data. Updated the conversions, community, email, helpdesk, calendar, inbox and site editors under `web/src/pages`. In `vite.config.ts`, kept the helper separate and removed duplicate preload entries. The site editor failed without the native function on main. All four cases in `tests/clone-compat.test.ts` passed. The browser targets and bundle limit stayed the same.
- **18** · `95d62e3` · Android discarded the deal currency. Updated `server/services/mobile-read.ts`, `docs/api.md` and Android `ApiModels.kt`, `DemoData.kt`, `QuickActivity.kt`, `MoreWidgets.kt` and `DealFormatting.kt`. Quick actions and widgets keep the ISO code. Mixed totals use counts. The new `deals-usd.json` fixture showed euros on main. All three `DealCurrencyTest.kt` cases passed, including the old EUR fixture. German formatting stayed the same. The mobile API checks in `tests/mobile.test.ts` passed.
- **19** · `03da712` · The connectors assumed EUR in their labels and omitted the currency input. Updated `integrations/zapier/lib/definitions.js`, both Make creation modules and both connector guides. An optional code overrides the location default. All four tests in `tests/connector-currency.test.ts` changed from failure to pass. Checked stored USD and EUR invoices and opportunities through both adapters. Checked the default when the code was absent.
- **23** · `9de2699` · Ad descriptions used the invoice language. Updated `server/{modules,services}/ads-rules.ts` and `docs/ads-manager.md`. Reads and writes now use the interface language. The English, Spanish and write cases failed on main. All four cases in `tests/ads-rule-language.test.ts` passed with German invoice settings. The rule engine did not change.

[Branch run 18](https://github.com/hottweelz/GoHyperLevel/actions/runs/49464175273) and [merge run 19](https://github.com/hottweelz/GoHyperLevel/actions/runs/49465490269) each passed nine jobs. Used `gh run download` to compare all four reports with Git, upstream `565b193` and fork `f9272fa`. Both runs covered 474 files with 6,398 passes, zero failures, zero unhandled errors and eight unchanged skips. No CI exception changed.

Ran Vitest, the Gradle debug build and unit tests, the Zapier tests, build, typecheck, i18n, license, documentation, export and whitespace checks. An intermittent local APK upload error also occurred on main. All 27 mobile tests passed in isolation and in both CI runs. Tested delayed responses and the clone fallback in the built app with Chromium. Did not test physical Android devices or every older browser version.

### OptiPlex sandbox

- Before staging, strict health returned HTTP 503. Free space fell below 10%. Verified the Docker build commands, parent chains and exact cache IDs with `docker buildx du`. Removed only 16 old, unused, private GoHyperLevel build cache entries with ID filters. Docker reported 1.023 GB reclaimed. No other cache entry was removed. Kept all images and the health threshold.
- Built `gohyperlevel-local:3bd1e39` for linux/amd64 from the verified Git archive. Image ID `sha256:23f72af321279257032e5aef388891f03c97238b16a88c2d56c02502f39bc7d5`. Verified Node 22.24.0 and SQLite 3.54.1. All 20 SQLite and MCP tests passed in `bash scripts/check-image-runtime.sh`. On an isolated copy, the compiled worker matched the CLI for quick checks, full checks and row counts. The worker rejected a missing file.
- Retained `gohyperlevel-local:rollback-af765a6` and the private configuration and stopped-volume archive in `~/gohyperlevel-rollback/pre-3bd1e39`. Verified the six restored files, SQLite integrity, foreign keys, all 312 migrations, application records, issued invoice and audit. The private environment, backup keys and app secret stayed intact.
- Changed only the image, build context and revision in the Compose override. The new service stopped in 5.387 seconds with exit 0. After startup and after the restart, strict health returned HTTP 200 with zero automatic restarts. Bookkeeping and demo mode stayed off. All 13 other containers, including six Rakazo services, kept the same IDs, start times and restart counts. No GHL import, change to financial automation or action on upstream PR #47.

### Lessons learned

- **Mistake** — A slow response could replace a current result. A background snapshot still blocked HTTP during verification. Clients could discard the currency or use the wrong language.
- **Root cause** — The hook accepted each reply. Verification ran on the HTTP thread. Some clients assumed a fixed currency or read an unrelated preference.
- **Future trigger** — Change a shared request hook, server list, SQLite check, browser target, mobile amount or connector field.
- **Required behavior change** — Check request order, query growth and concurrent HTTP latency. Keep explicit currency and interface language through each layer.
- **Verification step** — Reverse two responses. Compare query counts with two and 121 accounts. Run ten clients during verification. Fail the check and restore the prior snapshot. Test without native cloning and use different document and interface settings.
- **Durable memory update** — Updated `MEMORY.md` with the request, paging, worker, browser, currency, language and disk checks.

### Known issues, next steps and notes for the next agent

- Free space was 10.72% after rollout. Plan additional disk capacity before another build. Recheck strict health first.
- The default SaaS page has 100 rows. External clients must request additional pages. Connector installations need the updated definitions. No external app or APK was published.
- Ran `npm audit --package-lock-only --ignore-scripts --json` for the app and docs. The app had zero matches. The docs had three moderate matches for `css-what@7.0.0`. Astro 7.5.1 uses SVGO 4.1.0. Its direct dependency and its path through css-select 6 exclude 8.1.0. Update the parents when both paths accept a fixed version. Repeat the audit and docs build. See [Supply chain](docs/security.md#supply-chain).

### December 14 review ledger · `4c0f376`

| Phase | Status | Findings |
| --- | --- | --- |
| 1 · `0e58511` | Fixed | 1 staged restore, 2 invalid retention, 3 recoverable key rotation, 4 attachment identity, 5 incomplete backups |
| 2 · `12f3843` | Fixed | 6 EUR ledger guard, 7 separate payouts, 11 complete Stripe fee pages, 12 comparable ad spend |
| 3 · `e54fc8d` | Fixed | 8 offline customer data |
| 3 · `e54fc8d` | Partly open | 22 CLA pin and permissions fixed. Advisory matches fell from 17 to 3 in the two lockfiles. The three docs matches remain open. |
| 4 · `af765a6` | Fixed | 9 workflow cancellation, 10 channel retries and consent, 13 clock validation, 20 complete regression reports, 21 pinned and tested Node image |
| 5 · `3bd1e39` | Fixed | 14 request order, 15 SaaS queries, 16 verification latency, 17 browser cloning, 18 Android currency, 19 connector currency, 23 ad description language |

## 2026-12-14 22:47 EST · Codex · Phase 4 reliability

Verified the Phase 1, 2 and 3 merges and the Phase 3 sandbox on the OptiPlex. Merged `codex/phase-4-reliability` into fork main at `af765a6`. Codex owned integration, the Docker pin, testing, Git and deployment. Luna checked calendar validation. Terra 6.1 handled the workflow state transitions and the CI gate across jobs. Sol 6.1 handled delivery state and independently reviewed duplicate sends, consent and concurrent operations.

### Changes and verification

Compared the regression tests with an archive of fork main `4add462`. Used fictional data and simulated message providers.

- **9** · `d913537` · An action could continue after a stop and overwrite the saved status. In `server/services/workflow-engine.ts`, the engine now checks the state between actions. It saves results only while the run is active. The success, wait and error cases in `tests/workflow-cancellation.test.ts` changed from three failures to three passes.
- **10** · `23ff5f4` · The schedulers marked a message complete before checking each result. Updated `server/modules/{calendars,booking-extras}.ts`, `server/services/{booking-messages,messaging,channel-kit}.ts` and `docs/booking.md`. The scheduler claims each channel, checks consent on each attempt and retries only confirmed temporary failures. The 28 tests in `tests/booking-delivery.test.ts` went from 22 failures to all passing. They cover transient failure, successful channel retention, consent, restart, lost replies and retry through the no-show scheduler.
- **13** · `d1a3d72` · Weekly hours checked the text format only. Reused `cleanWindows` from `server/services/booking-rules.ts` in `server/modules/calendars.ts`. Six cases in `tests/calendar-availability-validation.test.ts` failed on main. All seven passed, including adjacent windows and the two limits of the day.
- **20** · `50e1ec7` · The workflow tolerated failed jobs and reported new failures without blocking the run. Updated `.github/workflows/ci.yml` and added `scripts/ci-regression-report.mjs` and `scripts/ci-regression-reporter.mjs`. The old workflow and report failed nine of the first 12 checks. All 14 cases in `tests/ci-regression.test.ts` passed. New failures and incomplete reports block CI. The exact upstream exception test passed. No exception was added.
- **20** · `cd37219` · [Run 14](https://github.com/hottweelz/GoHyperLevel/actions/runs/49453177206) caught an existing random failure in `tests/features.test.ts`. Reproduced it on the original main with a valid hyphenated visitor ID. Changed one assertion to check all 24 base64url characters. The same replay passed. The two relevant files passed all 32 tests. Live chat code stayed unchanged.
- **21** · `ae4e58d` · The floating Node images could select the patch that crashed SQLite. Pinned both stages in `Dockerfile` to Node 22.24.0 and separate official index digests. Updated `tests/docker.test.ts`, the Docker job and `docs/self-hosting.md`. The new pin test failed on main and passed after the change. Ran `bash scripts/check-image-runtime.sh` in CI and on the built sandbox image. All seven tests in `tests/gaps-crm-inbox.test.ts` and 13 in `tests/mcp-sweep.test.ts` passed. The full regression runtime remains Node 22.23.4.

Ran Vitest, build, typecheck, i18n, license, documentation, export and whitespace checks. The CI file passed actionlint 1.7.12. [Branch run 15](https://github.com/hottweelz/GoHyperLevel/actions/runs/49454770581) passed all nine jobs. The focused translation test exceeded 20 seconds once. It passed in the full suite and on a retry of the focused job. No timeout changed. [Merge run 16](https://github.com/hottweelz/GoHyperLevel/actions/runs/49456609580) passed all nine jobs on the first attempt. Downloaded all four reports with `gh run download`. Checked 467 files against Git, fork main `4add462` and upstream `565b193`. The suite had 6,375 passes, zero failures and the same eight skips. The focused job passed 408 tests with one skip.

### Sandbox and recovery

- Built `gohyperlevel-local:af765a6` for linux/amd64 from the verified merge archive. Image ID `sha256:1ca45c993ac48d87841c686ed07b8579a440acdd9ba7f0b36691b3220433923f`. Both the candidate and the running container reported Node 22.24.0 and SQLite 3.54.1.
- Tested an isolated copy without networking. Retained `gohyperlevel-local:rollback-e54fc8d` and the private configuration and stopped-volume archive in `~/gohyperlevel-rollback/pre-af765a6`. All six restored files matched their checksums. The override changed only the image, source directory and revision. Kept the existing environment and backup keys.
- Verified the 311 previous migrations and the new `calendars:003-booking-deliveries` migration. The retry index exists. The delivery table was empty. Integrity, foreign keys, existing records, issued invoice, audit and app secret checks passed.
- Stopped only GoHyperLevel. The candidate stopped in 5.315 seconds with exit 0. After the explicit start, strict health returned HTTP 200 with zero automatic restarts. Bookkeeping and demo mode stayed off. All 13 other containers, including six Rakazo services, kept the same IDs, start times and restart counts.

### Lessons learned

- **Mistake** — A pending request counted as complete. A late action could replace the current workflow status. CI could pass with unexamined failures.
- **Root cause** — The code did not distinguish an attempt from its result. The workflow wrote stale state. CI did not require complete evidence.
- **Future trigger** — A change affects an asynchronous action, message transport, test report or Node image.
- **Required behavior change** — Check current state after each wait. Keep an uncertain send for review. Validate all shard reports. Check the actual image before deployment.
- **Verification step** — Stop an action while it waits. Fail only one channel. Revoke consent. Simulate a partial report. Run SQLite and MCP in the candidate image.
- **Durable memory update** — Updated `MEMORY.md` with the cancellation, delivery, calendar, CI and runtime rules. Followed the local `AGENTS.md` and STE rules. Kept the existing untracked instruction file intact.

### Known limits and next steps

GitHub reported action runtime and Android tool deprecation warnings. Review these separately. They did not cause a test failure.

A stop cannot recall a request that has already left the server. Do not replay historical completion markers. If a provider reply is missing, compare `bookingDeliveryIssues(app, locationId)` with provider records before any manual send. Before a future Node update, follow [Check a Node image update](docs/self-hosting.md#check-a-node-image-update). No GHL import or changes to financial automation, backup and restore code, Android, the German demo path or upstream PR #47.

## 2026-12-14 21:39 EST · Codex · Phase 3 hosted CI

With maintainer approval, Codex restored workflows on the fork's Actions page. The repository API accepted `enabled=true`, but GitHub still rejected dispatch until the fork control showed “Actions Enabled.” The default token stayed read-only. No OptiPlex or upstream changes were made.

Ran `gh workflow run ci.yml --repo hottweelz/GoHyperLevel --ref main`. [Run 12](https://github.com/hottweelz/GoHyperLevel/actions/runs/49447216813) passed all nine jobs at `587b961`. The focused checks passed 393 tests with one skip. All four CLA policy tests and eight dependency checks passed. CI did not collect signatures or trigger a live CLA event.

Downloaded all four reports with `gh run download` and matched them against the Git file list and upstream `565b193`. All 463 files were present. The suite had 6,322 passes, zero failures and the same eight skips. This closes the hosted CI check below. Only `CHANGELOG_AI.md` changed. MEMORY.md update: not needed.

2026-12-14 - Codex - trivial: Identified the fork workflow pause on the GitHub Actions page. Updated the next step for Phase 3 in CHANGELOG_AI.md.

## 2026-12-14 21:08 EST · Codex · Phase 3 customer information protection

Merged `codex/phase-3-customer-protection` at `e54fc8d` after verifying both prerequisite merges and the healthy Phase 2 image on the OptiPlex. Codex owned the service worker, regression comparison, integration, Git and rollout. Luna traced the browser session paths. Terra 6.1 checked dependency compatibility across both builds. Sol 6.1 reviewed the privileged CLA code and independently checked concurrent service worker requests.

### Changes and verification

- Finding 8, `e4d3cb6`. The old worker stored CRM JSON despite `no-store`. It keyed entries by URL and location and retained them after 403. Updated `web/public/sw.js` and `server/modules/{core,language}.ts`. The worker removes previous API caches, bypasses the HTTP cache and keeps only validated public language codes in memory. Updated the web app guides in English, German and Spanish and both iOS guides.
- Ran the revised `tests/service-worker.test.ts`, `tests/service-worker-ios.test.ts` and `tests/i18n.test.ts` against an archive of fork main `9b62cb3`. The old worker returned cached contacts after a 403 and let a second session use the previous copy. Two additional checks exposed a missing HTTP cache bypass and a delayed response after a newer no-store instruction. The final suites passed 41/41, 13/13 and 12/12. Chrome removed a seeded old cache, kept public language codes available offline, handled a second login in the same tab and returned 200, 403 and then offline 503 for a fictional contact list. Cache Storage held no API entries.
- Finding 22, `982204d` and `482c702`. Updated `.github/workflows/{cla,ci}.yml`, `package.json`, both npm lockfiles, `NOTICE` and `docs/security.md`. Pinned CLA Assistant v2.6.1 to `ca4a40a7d1004f18d9960b404b97e5f30a505a08`. Removed status writes. Only the CLA job has write access to actions, contents and pull requests. Avoided dependency overrides. Removed the obsolete minimum worker option.
- `tests/cla-workflow.test.ts` had two failing checks on main. All four passed on the branch. `tests/dependency-advisories.test.ts` went from eight failures to eight passes. Both workflows passed actionlint 1.7.12. The reviewed action bundle passed three isolated checks with simulated GitHub APIs for signature storage, reruns and closed PRs. No live signatures or PR events were sent.
- Ran clean installs and `npm audit --package-lock-only --ignore-scripts --json` in both roots. The app dropped from 12 package and advisory pairs to zero, including the runtime `ip-address` dependency. Docs dropped from five to three. Combined counts changed from 17 pairs, eight packages and 16 advisory IDs to three pairs, one package and three IDs. The fresh npm feed classified three IDs on two development packages as critical before the update and zero after it. The root production scan was clean.
- The local CI command passed 393 tests with one skip in 34 files. App build, typecheck, translations, licenses, export checks, whitespace checks and documentation checks passed. The docs build produced 245 pages. Hosted CI did not start. GitHub reported an active workflow and enabled Actions settings, but both dispatch methods returned HTTP 422 because Actions was disabled. No repository settings changed.
- Four Vitest shards ran all 463 files on Node 22.23.4. The first pass had 6,312 passes, 10 failures and eight skips. The new failure identified the old `ip-address` version in `NOTICE`. After the correction, all 11 tests in `tests/oss.test.ts` passed. The final comparison had 6,313 passes, nine failures and eight skips. Every remaining failure matched the upstream `565b193` results. No new skips. Checked changed test names and the Vitest 5 formatting of the two Berlin times without changing the baseline.

### Sandbox and recovery

- Built `gohyperlevel-local:e54fc8d` for linux/amd64 on Node 22.24.0. Image ID `sha256:622ef51df491566232f8bab4e8facde1c0dd383f90a9054b2fdf05d71acf6d04`. Verified the merge archive, OCI revision and UID 1000 access. The isolated rehearsal and the restarted service returned the expected worker SHA-256 and public language response.
- Retained `gohyperlevel-local:rollback-12f3843` and the private configuration and stopped-volume archive under `~/gohyperlevel-rollback/pre-e54fc8d`. All six extracted files matched. Verified integrity, foreign keys, the issued invoice and both audit rows. Matched the previous 311 migrations, account data, CRM records, ledger, app secret and environment. Kept the existing backup encryption keys.
- The new service stopped in 382 ms with exit 0 and passed an explicit start. Strict health returned HTTP 200. Demo mode and bookkeeping stayed off. Zero automatic restarts. All 13 other running containers, including the six Rakazo services, kept their IDs, start times and restart counts.

### Lessons learned

- **Mistake** — A successful JSON response was treated as permission to keep it offline. The first dependency change also left an old package version in `NOTICE`.
- **Root cause** — Cache Storage had no sensitivity rule, access boundary or expiry. The package list is generated separately from npm.
- **Future trigger** — A change affects offline reads, authenticated sessions, permissions, a package lock or a privileged workflow.
- **Required behavior change** — Allow only known public fields. Invalidate pending reads on access changes. Check the pinned code and refresh the distributed package list.
- **Verification step** — Revoke access in a real browser and disconnect it. Compare both lockfiles against current advisories. Run the workflow tests and check all distributed licenses.
- **Durable memory update** — Updated `MEMORY.md` with offline, CLA and dependency checks. Followed the local `AGENTS.md` and STE documentation guidance. Preserved the local untracked instruction file.

### Known issues and next steps

- The [fork Actions page](https://github.com/hottweelz/GoHyperLevel/actions) reports that GitHub paused workflows because of usage volume. The permissions API still returns `enabled: true`. After the maintainer approves and restores fork workflows, run `ci.yml` on fork main and check the result for that commit.
- The fork has no `cla-signatures` branch. Provision a writable storage branch before accepting live signatures. The one-branch scope excluded creating that branch.
- The three remaining moderate advisories affect `css-what@7.0.0` in the docs toolchain. Astro 7.5.1 uses SVGO 4.1.0, which requires version 7 directly and through css-select 6.0.0. Both paths must accept 8.1.0 or later before an ordinary update can resolve them. See [Supply chain](docs/security.md#supply-chain).
- Open each existing installation online so the new worker can clear old caches. There was no GHL import. Financial automation, backup and restore code, Android, the German demo path and upstream PR #47 stayed unchanged.

## 2026-12-14 19:40 EST · Codex · Phase 2 financial accuracy

Merged `codex/phase-2-financial-accuracy` into fork main at `12f3843` after verifying Phase 1 at `0e58511` on the OptiPlex. Codex owned accounting, Stripe, integration, verification, Git and deployment. Luna traced posting paths. Terra 6.1 checked the ad report and rule runner together. Sol 6.1 handled payout integrity and a separate review of the paths that can post money or approve transfers.

### Changes and verification

- Finding 6, `fef41c8`. Guarded invoice, credit, payment, refund, bank and reversal paths in `server/services/acc-{autopost,ledger}.ts` and `server/modules/accounting-{autopost,bank}.ts`. The review identified two more paths for a foreign bank line. Both now reject the transaction before a write. Updated `docs/backoffice.md` and `docs/invoicing.md`. All 14 tests in `tests/accounting-currency.test.ts` passed.
- Finding 7, `122f7ea`. Updated `server/{modules,services}/affiliates.ts`, `web/src/pages/Affiliates.tsx`, both `agency.ts` catalogs, `docs/growth.md` and `docs/api.md`. Split balances and thresholds by currency. Invalid batches leave commissions unassigned. Blocked mixed historical payouts from export and confirmation. All 10 tests in `tests/affiliate-payout-currency.test.ts` passed. Chrome saved both thresholds and showed USD 42 for manual payment and EUR 33 for SEPA. The export link contained only the EUR ID.
- Finding 11, `19c88c8`. Updated `server/services/acc-autopost.ts` and `docs/backoffice.md`. The Stripe fixture required 11 pages. The old code recorded 7,000 cents. The new code recorded 7,007 cents once. All seven tests in `tests/stripe-fee-pagination.test.ts` passed, including incomplete responses and retries.
- Finding 12, `fe8c0dd`. Updated `server/modules/ads.ts`, `server/modules/ads-rules.ts` and `docs/ads-manager.md`. The runner skips monetary comparisons for ambiguous currencies in dry runs and automatic runs. All 12 tests in `tests/ads-rule-currency.test.ts` passed.
- Compared the same test files with an archive of fork main `a0594b9`. All 40 regression cases failed there and three controls passed. The branch passed all 43. The focused Vitest run passed 220/220. Used local fixtures and mock providers. Ran `npm run typecheck`, `npm run build`, `npm run i18n:check`, `npm run docs:check` and `git diff --check`. All passed.
- Compared all 461 files on Node 22.23.4 with the saved 445-file upstream `565b193` baseline. Four Vitest shards with two workers each produced 6,280 passes, 12 failures, eight skips and a cloud isolation teardown timeout. A local connection reset interrupted the record access test before cleanup and affected the next assertion. Reran both complete files separately on the same tree. Record access passed 6/6 and cloud isolation passed 9/9. After those reruns, 6,282 passed, eight skipped and 10 failed. All remaining failures matched upstream in Office (4), mobile (2), XR (2), voice (1) and request limits (1). No new failures or skips. Kept the original baseline.

### Sandbox and recovery

- Built `gohyperlevel-local:12f3843` on the OptiPlex from the verified merge archive. The linux/amd64 image ID is `sha256:39417592cb697bc28b110dddaf5b9180def376bc3c96e3ff3a28f4e0b6d09c31`. Verified the OCI revision, Node 22.24.0 and UID 1000. On an isolated copy, checked the compiled currency guards and the encrypted restore. The restored database SHA-256 matched.
- Kept `gohyperlevel-local:rollback-0e58511` and the private configuration and volume archive in `~/gohyperlevel-rollback/pre-12f3843`. Verified all six restored files. The only new migration, `affiliates:002-payout-thresholds`, increased the count from 310 to 311. The new threshold map defaults to `{}`. The sandbox had no programs, commissions, payouts or ledger entries. A separate migration test preserved a zero threshold and the existing USD commission.
- Verified SQLite integrity and foreign keys, the issued invoice, both audit rows, prior migrations, settings, application secret and account data. The new service stopped in 337 ms with exit 0. After an explicit start, strict health returned HTTP 200 with zero automatic restarts. The sandbox remains en-US and USD with demo mode and bookkeeping off. All 13 other running containers kept their IDs, start times and restart counts.

### Lessons learned

- **Mistake** — The app could label a foreign amount as EUR, add different currencies or post an incomplete fee total.
- **Root cause** — Some write paths trusted a default currency, a report for display or a fixed page count.
- **Future trigger** — A change groups money, imports a bank line, posts a reversal, reads a provider list or acts on a spend threshold.
- **Required behavior change** — Check the currency at the write or decision point. Reject ambiguous totals. Complete pagination before posting.
- **Verification step** — Check USD and EUR controls, a mixed payout, a zero-spend mixed window and a payout with more than 1,000 transactions. Verify rejected operations leave records unchanged.
- **Durable memory update** — Updated the financial rules in `MEMORY.md`. Followed the local `AGENTS.md` and STE documentation guidance. Preserved the local untracked instruction file.

### Known issues and next steps

Keep bookkeeping off. These changes do not repair historical entries. Before using older data, reconcile foreign postings and Stripe fees, and check whether any mixed payouts were transferred. Regenerate only unpaid open payouts. No GHL migration, provider transfer or upstream PR #47 change occurred.

## 2026-12-14 18:47 EST · Codex · Phase 1 backup and recovery

Merged the five data protection fixes from `codex/phase-1-data-protection` into fork main at `0e58511`. Codex owned integration, tests, Git and the OptiPlex rollout. Terra 6.1 handled restore staging, Luna checked local retention and Sol 6.1 handled key rotation and an independent recovery review. Scope excluded GHL imports, financial automation, Android, the German demo and upstream PR #47.

### Changes and verification

- `fe109c0` replaced both destructive restore paths with verified staging and a final rename. Updated `server/cli/backup-restore.ts`, `server/services/restore-staging.ts`, the shared offsite service and monthly restore caller. `tests/restore-safety.test.ts` passed 15/15. A separate compiled check preserved a concurrent writer and accepted an empty directory.
- `569b2a1` validates `PGHL_BACKUP_KEEP` in `server/modules/backups.ts`. Invalid settings keep every copy and raise a warning. `tests/backup-retention-safety.test.ts` passed 17/17.
- `94fe26f` changed `server/config.ts`, `server/cli/rotate-secret.ts` and `server/services/key-rotation.ts`. Environment-backed rotation verifies a protected recovery file before commit and reports only the key ID. `tests/key-rotation-recovery.test.ts` passed 11/11, including SIGKILL before and after commit.
- `4ee5029` added the file identity migration and streamed digest checks in `server/modules/offsite-backup.ts` and `server/services/backup-{offsite,crypto}.ts`. Extended `tests/s3-fake.ts`. `tests/offsite-identity.test.ts` passed 5/5 with full attachment restores after key, bucket, prefix, content and remote object changes.
- `a10eb38` stopped the same offsite modules from accepting incomplete scans, failed checks or missing manifests. `tests/offsite-failures.test.ts` passed 5/5. Prior snapshots remained available.
- Updated `.env.example`, `docs/backups.md`, `docs/security.md`, both self-hosting guides, the incident runbook, `MEMORY.md` and this handoff. Used the STE documentation guidance. Left the local untracked `AGENTS.md` in place.
- Ran the new Vitest files against an archive of `4c0f376`. All 49 regression cases failed and four positive controls passed. All 53 passed on the branch. The focused run with existing offsite and documentation checks passed 84/84. `npm run typecheck`, `npm run build`, `npm run docs:check` and `git diff --check` passed.
- Node 22.23.4 ran four Vitest shards with two workers each. All 457 files ran. The first pass had 6,239 passes, 10 failures and eight skips. Nine failures matched the saved upstream `565b193` assertions. The extra billing order assertion at `tests/pm-time.test.ts:419` also failed on an unmodified upstream run. Equal timestamps reproduced the same reverse order on upstream, original main and the candidate. The unmodified candidate file passed 21/21 on the final comparison. No new failures or skips. Kept the original baseline, tests and financial code unchanged.

### Sandbox and recovery

- Built `gohyperlevel-local:0e58511` for linux/amd64 on Node 22.24.0 from the verified merge archive. Checked OCI revision and UID 1000 asset access. On a network-isolated copy, verified startup, the new `offsite-backup:002-file-identity` migration, clean shutdown and an encrypted CLI restore with a matching SHA-256. The CLI refused the active data directory and rejected a bad key without publishing a database.
- Retained `gohyperlevel-local:rollback-e6009f0` and the private stopped-volume archive, environment and Compose files in `~/gohyperlevel-rollback/pre-0e58511`. Checked all six extracted files, SQLite integrity and foreign keys. Recreated only `gohigh` with `docker compose up -d --no-build --no-deps --pull never --wait`. The new container stopped in 340 ms with exit 0. Explicit start passed strict health with HTTP 200 and zero automatic restarts.
- The migration count increased from 309 to 310. Prior migrations, users, location, contacts, issued invoice, two audit rows, bookkeeping settings and app secret matched. No keys were rotated. All 13 other running containers, including six Rakazo services, kept the same IDs, start times and restart counts.

### Lessons learned

- **Mistake** — File timestamps and previous uploads were treated as proof that a backup could restore its attachments.
- **Root cause** — The file index omitted destination, key ID and content. The backup also ignored some read errors and the SQLite check result.
- **Future trigger** — Storage, a key or attachment contents change, or an upload stops before publication.
- **Required behavior change** — Preserve old versions, verify the source, and require a complete snapshot before pruning.
- **Verification step** — Restore with only the replacement key in disposable storage. Verify attachment bytes and confirm a failed run leaves the prior snapshot usable.
- **Durable memory update** — Added recovery, key staging and retention rules to `MEMORY.md`.

### Known issues and next steps

Offsite storage remains disabled on this sandbox. Before production, configure an isolated destination, keep previous keys and perform a full restore with attachments. Keep bookkeeping off for USD invoices pending Phase 2. Use the retained image and saved Compose override with the current volume for image rollback. Restore live data only with separate authorization.

## 2026-12-13 16:51 EST · Codex · American English and location currencies on the OptiPlex

Merged [fork PR #1](https://github.com/hottweelz/GoHyperLevel/pull/1) from `codex/american-english-usd` at `e4c9566` into fork main as `e6009f0`. Codex owned integration, validation, Git and rollout. Luna workers checked spelling, templates and other bounded copy changes. Terra 6.1 workers handled changes that crossed server, UI and currency boundaries and reviewed integration risks.

- The [inventory](.github/audits/us-localization.csv) records 2,915 findings. Each row identifies a source file, a string or pattern, a class and a fix. It covers 2,284 German copy findings, 230 currency findings and 401 spelling or locale findings. The static pass classified 177,372 candidate tokens across 2,130 files. These include comments, locale keys, identifiers and repeated words.
- Updated web formats, English catalogs, built-in labels, server messages, public pages, email and site starters, workflows, MCP, English demo defaults and the generated English handbook. Changes include `web/src/i18n/currency.ts`, `server/services/location-money.ts`, the reporting modules, asset scripts, tests and the focused CI list. Kept the German demo behavior, German documents, release history and branch for upstream PR #47 intact.
- Use the location for new amounts and keep existing record currencies. Group mixed totals by currency. Do not convert real provider prices, settlement amounts or statutory thresholds. Preserve edited copy and original legal samples. This web sandbox release excludes the separate native German Android client. No GHL import or live test email.

### Verification

- Ran `npm run build`, `typecheck`, `i18n:check`, `docs:check`, `licenses`, `oss:check` and `git diff --check`. All passed. Checked English demo text at 56 local browser URLs. The final agency check confirmed USD zero totals. The ledger and SEPA retained their actual euros.
- Ran four Vitest shards on Node 22.23.4 with two workers per shard. All 452 files ran. 6,185 tests passed, 11 failed and eight skipped. The retained upstream `565b193` baseline covered 445 files, 6,141 passes, 13 failed assertions, eight skips and one teardown timeout. All 11 fork failures matched exact upstream test names. No new failures or skips. Shared failures cover Office, XR, mobile APK, voice, testimonial uploads and request limits.
- The agency correction landed during the full suite. The relevant 30 tests passed again. The final English run passed 117 tests in 10 files, including German and English seed parity. Two former checks for German text in English starter designs now check English output and German preservation. The [GitHub PR run](https://github.com/hottweelz/GoHyperLevel/actions/runs/49167633201) passed all jobs. The four Linux reports cover all 452 files at the final branch head. 6,196 passed, eight skipped and none failed. The separate CLA workflow failed at startup before it created a job.
- The merged Git archive matched SHA-256 `87fa821b857048fcc78da2fcff872f2922b67d9f29c26c3fa7435428df796e41`. Built linux/amd64 image `gohyperlevel-local:e6009f0` at `sha256:595d6c4cb9667a8647f6a8560f38a1c83048d1a482a1af9370aefd74bb3fb9d9`. Verified asset access as UID 1000, USD, CAD and EUR formatting, 60 email designs and 357 MCP entries in the compiled image. Started it without networking on a temporary copy made with SQLite online backup.

### Sandbox and recovery

- Retained `gohyperlevel-local:rollback-aa32410` and saved the original Compose files, environment and volume in `~/gohyperlevel-rollback/pre-e6009f0` on the OptiPlex. Checked the compressed archive and all five restored files. Recreated only `gohigh` with `docker compose up -d --no-build --no-deps --pull never --wait`.
- The new container stopped in 351 ms with exit 0 and passed an explicit start. Strict health returned HTTP 200. Version 1.0.78, UID 1000, demo off, no automatic restarts. Compared IDs, start times and restart counts for all 13 other running containers, including six Rakazo services. All matched.
- Verified SQLite integrity, foreign keys, the finalized invoice and its two audit rows. Matched users, location, contacts, invoices, audit records, 309 migrations and the secret before and after the switch. The location retained en-US, USD and America/New_York.

### Lessons learned

- **Mistake** — The empty agency overview showed EUR in a USD location.
- **Root cause** — The browser selected a location, but the admin route did not set the location field used by the currency helper.
- **Future trigger** — An agency screen displays empty totals or creates a plan without a currency.
- **Required behavior change** — Use the selected location for defaults and the saved plan currency for existing amounts.
- **Verification step** — Test two different location settings, explicit CAD and the browser page with no subscriptions.
- **Durable memory update** — Updated `MEMORY.md` with location selection, template handling, regression tests and financial limits.

### Known issues and next steps

- Keep the existing USD sandbox ledger off. Review automatic posting and affiliate payouts before enabling mixed-currency processing. Both can store non-EUR amounts as EUR without conversion. Verify mixed-currency ad rule inputs separately before automating decisions. These changes cover presentation and reporting.
- Investigate the inherited CLA workflow startup failure separately. No signature, permissions or CLA changes were made. Keep upstream PR #47 separate. For an image rollback use the saved Compose override and retained image with the current volume. Restore data only with separate authorization.

## 2026-12-12 10:53 EST · Codex · HyperLevel 1.0.78 on the OptiPlex

Merged upstream `565b193` into fork `c22a298` as [aa32410](https://github.com/hottweelz/GoHyperLevel/commit/aa32410f5143f3f380226e003ccd2424a6e75b54). Codex handled integration, demo parity, CI, validation, rollout and Git. Two Luna reviewers checked the baseline and feature overlaps. Two Terra 6.1 workers reconciled the invoice API with its UI and the agency pages with their server-side translations. Those changes crossed modules and language catalogs. PR #47 stayed at `11f6815`. The follow-up on fork main changes only this log and `MEMORY.md`.

### Merge decisions

| Conflicting files | Resolution |
| --- | --- |
| `.env.example` | Kept the demo switch and a single commented PEM line with literal `\n` for Compose. |
| `.github/workflows/ci.yml` | Kept the fork’s focused checks, four full-suite shards, runtime pin and Android SDK packages. Applied upstream action versions and 40-minute server timeout. Added export, async password, migration and translated data checks. |
| `server/modules/invoicing.ts` | Preserved invoice defaults, overrides and mail templates. Both GET and PUT return upstream localized range and tax labels. |
| `server/services/demo-seed-more.ts` | Used employee work profiles and weekend and holiday shifts with translated notes. Reused the verified demo history, scoring and ticket corrections from `11f6815` on main. |
| `web/src/i18n/en/agency.ts`, `web/src/i18n/en/integrations.ts` | Adopted upstream catalogs and server data translations. Removed redundant fork dictionaries and the status helper. |
| `web/src/i18n/registry.ts` | Retained upstream loaders and three languages. Registered invoice preferences under settings and the remaining invoice settings under accounting. |
| `web/src/pages/Agency.tsx`, `AgencyLists.tsx`, `AgencyPlatform.tsx`, `CogneeAgency.tsx` | Used upstream localized components. Retained English MCP discovery separately. |
| `web/src/pages/Integrations.tsx` | Refresh the catalog on language changes and replace domain placeholders in each language. |
| `web/src/pages/InvoiceSettings.tsx` | Kept invoice language, currency and mail controls alongside the accounting translations. Added Spanish preference and price strings. |

### Verification and release gate

- Node 22.23.4. `npm run build`, `typecheck`, `i18n:check`, `docs:check`, `licenses`, `oss:check` and Git whitespace checks passed. The focused English Vitest run covered 33 files, with 351 passes and one opt-in Docker skip. German and Spanish runs each passed 26 demo tests. The English run includes those same 26 cases. Verified English USD settings with GET and PUT in each UI language. The Mailgun mock compared the attached PDF bytes to the public PDF. No live email was sent.
- Ran `vitest run --maxWorkers=2 --minWorkers=1 --shard=N/4` with JSON reports on each revision. Upstream covered 445/445 files, with 6,141 passes, 13 failed assertions, eight skips and one teardown timeout. The fork covered 450/450 files, with 6,170 passes, eight failed assertions, the same eight skips and no suite errors. All eight failures matched upstream by file and full test name. No new failures, missing tests or additional skips.
- Shared failures were four Office engine expectations, two XR stylesheet scans on paths with spaces, one voice upload and one MCP body-limit fetch. Upstream alone also showed two mobile failures, one record-access fetch, one testimonial upload, another request-limit fetch and a tenant-isolation teardown timeout. These results describe the two local runs. The historical CI allowlist was unchanged.

### Deployment and recovery

- Verified `git archive` on both hosts, including its embedded revision and SHA-256 `ebece13bb04b0dd57b7ce3a7796c974b451eb69a197e303575b6f4aacbd47119`. Built the linux/amd64 image on the OptiPlex. Compose pins `gohyperlevel-local:aa32410` at `sha256:a0937bcceac9a1cdcaa3bf03cf9ce408f233fcb5f43d6f5a32eaf79077649b6e` with a clean source directory and pull policy `never`.
- Rehearsed startup without networking on a tmpfs copy using SQLite online backup. The image stopped in 187 ms. A second disposable container seeded six English businesses and 438 deals. German, Spanish and English UI switches preserved the English data. A connected presence stream closed cleanly in 273 ms.
- Retained `gohyperlevel-local:rollback-ae189ce` at `sha256:a55b8d5f7ed75603cedb8bbb1d772da83bfee74cd07535f5baf40c084c594f5c`. Stopped only `gohigh` (426 ms). Saved Compose files, environment and a full volume archive under `~/gohyperlevel-rollback/pre-aa32410`. Verified gzip, archive SHA-256 and every restored file against the stopped volume. The database, existing backup and app secret were present. The clean stop left no WAL files.
- Recreated only `gohigh` with `docker compose up -d --no-deps --no-build --pull never --wait`. The new app passed `docker compose stop --timeout 30` in 340 ms with exit 0. Explicitly started the same container and checked again. Healthy, strict HTTP 200, v1.0.78, UID 1000, zero automatic restarts, same private binding and volume, demo off.
- Preflight, copied startup, backup restore and both live starts matched for users, location, contacts, invoices, invoice audit, 309 migrations and the app secret. SQLite integrity and foreign keys passed. The existing finalized invoice passed snapshot verification. The issuing location retained en-US, USD and America/New_York.

### Lessons learned

- **Mistake.** The initial candidate could not read a packaged form asset as UID 1000.
- **Root cause.** A private extraction mask left the source and copied asset readable only by their owners.
- **Future trigger.** Preparing a release from a Git archive in a private staging directory.
- **Required behavior change.** Extract tracked source with `umask 022` and keep private material under `umask 077`. Use `docker stop -t 30` for standalone containers on this host.
- **Verification step.** Compared source contents, checked asset access as UID 1000, repeated the offline startup and verified clean shutdown before touching production. Removed the rejected image.
- **Durable memory update.** Added release permissions, rehearsal, UI language boundaries and baseline comparison guidance.

### Next steps

Track the shared upstream failures separately. Reassess the agency contribution against upstream’s translated screens and keep the remaining MCP discovery work separate. Sub-account ZIP export is now available to admins. Keep the full-volume backup for recovery. For an image rollback, restore the saved override against the current volume and verify the retained image ID. A data restore needs separate authorization.

## 2026-12-12 10:24 EST · Codex · Rebase English demo PR #47 on 1.0.78

Codex handled integration, tests and Git. One Luna reviewer checked the language selection rules. After `git fetch --prune`, Codex rebased `pr/issue-25-english-demo` from `949404f` onto upstream `565b193` and pushed with `--force-with-lease` against the original head. [PR #47](https://github.com/BAISESYSTEMS/GoHyperLevel/pull/47) is open and GitHub reports `MERGEABLE` at [11f6815](https://github.com/hottweelz/GoHyperLevel/commit/11f681599bf143c27acf3c32a555bb1f86ff2407). No PR comment was posted.

### Changes and verification

- `5bbb812` and `4099144` replay the two demo commits. Only `server/services/demo-seed-more.ts` conflicted. Kept upstream employee profiles, IDs and weekend and holiday handling, with localized absence and approval text. Git combined the recent-win logic in `demo-seed-history.ts` and the Compose fix in `.env.example` automatically.
- `11f6815` fixes lead scoring, workflow revisions and ticket ordering in `demo-seed-extras.ts`, `demo-seed.ts` and `demo-seed-depth.ts`. `server/modules/workflows.ts` only exports the existing recipe data for the seed. Updated `tests/demo.test.ts`, `docs/demo-mode.md` and the demo entry in `docs/translating.md`. The interface supports German, Spanish and English. The seed defaults to German and accepts `PGHL_DEMO_LANG=en` for English.
- `git range-diff`, `git diff --check` and the GitHub file comparison confirmed 20 demo-related files (+1,963 / −177). No upstream catalogs, CI files or fork handoff files changed in the PR. Only this log changed on fork `main`.
- Node 22.23.4, `npm ci` and Vitest. All 26 demo tests passed in each of the `de`, `es` and `en` runs. The English run passed 84 tests including HQ, docs, i18n, lead scoring and workflow canvas. Verified the three UI catalogs and the saved demo language preference. `npm run build`, `typecheck`, `docs:check`, `i18n:check` and `oss:check` passed.
- Two fresh `npm run demo:seed` databases each completed 5,550 steps. Row counts matched in all 692 non-shadow tables. Only two SQLite full-text index tables differed. All 51 pipeline stage/status groups matched across 438 deals. Task, deal, appointment, absence and ticket dates matched. Weekend and holiday checks passed in both seed languages.

### Lessons learned

- **Mistake.** The original comparison missed differences in lead scores, workflow versions and ticket replies.
- **Root cause.** The scoring rule used a different tag, translating saved workflows created extra revisions, and tied ticket timestamps changed reply order.
- **Future trigger.** A demo translation changes selectors, write order or dated history.
- **Required behavior change.** Use the plan's lead tag, translate recipes before creation and assign replies in insertion order.
- **Verification step.** Compare fresh database counts and the same-time seed snapshots, including scores, workflow versions and ticket dates.
- **Durable memory update.** MEMORY.md update: not needed.

### Known issues and next steps

GitHub reports `UNSTABLE` for checks. [CI](https://github.com/BAISESYSTEMS/GoHyperLevel/actions/runs/48991185165) requires action. The [CLA workflow](https://github.com/BAISESYSTEMS/GoHyperLevel/actions/runs/48991184977) failed to start. The signature file still lists `hottweelz` for #47. Check the results on this head after upstream approval. Keep the fork handoff files off the PR branch.

## 2026-12-11 19:01 EST · Codex · English demo PR #47

Codex opened [PR #47](https://github.com/BAISESYSTEMS/GoHyperLevel/pull/47) for [issue #25](https://github.com/BAISESYSTEMS/GoHyperLevel/issues/25) as a draft. It is now ready for review. The fork branch `pr/issue-25-english-demo` starts at upstream `main` (`09ea313`). Its two commits are `4adce61` (seed, tests and documentation) and `949404f` (self-hosting reference). `git diff --stat` showed 18 demo-related files. This handoff changes only `CHANGELOG_AI.md` on the fork’s `main`.

- **Local verification.** Vitest passed 25 tests with German as the default and 54 tests with `PGHL_DEMO_LANG=en` across the demo, HQ template and documentation suites. Both seeds produced the same record counts, pipeline values and dates at the same seed time. `npm run typecheck` and `npm run build` passed.
- **Upstream status.** The [CLA check](https://github.com/BAISESYSTEMS/GoHyperLevel/actions/runs/48901622716) passed and the bot confirmed all contributors signed. [Upstream CI](https://github.com/BAISESYSTEMS/GoHyperLevel/actions/runs/48900723055) reported `action_required`. Check for maintainer approval and review the results on the PR head before reporting CI success.

### Lessons learned

- **Mistake.** The first `recheck` comment did not start the CLA job.
- **Root cause.** A trailing line break prevented an exact match in the workflow.
- **Future trigger.** The bot still requests a signature after a contributor posts the required text.
- **Required behavior change.** Post `recheck` alone in a new comment with no trailing line break.
- **Verification step.** Confirm that the job passed and the signature file lists the contributor. Both checks passed for `hottweelz`.
- **Durable memory update.** MEMORY.md update: not needed.

## 2026-12-11 18:33 EST · Codex · OptiPlex ae189ce rollout and upstream preparation

Codex owned the rollout, verification, contribution documents and Git sync on the fork's tracked `main`. Two Luna workers reviewed the i18n overlaps and mapped the invoice, transport and agency changes. Updated this log, `MEMORY.md`, the [issue 25 description](.github/upstream/issue-25-demo.md) and the [six-part PR plan](.github/upstream/pr-plan.md). No PR was opened.

### Release evidence

| Check | Result |
| --- | --- |
| Source | `git archive` of `ae189ceb163c11c3526cb5a86f233680aa0da6a2`. Both hosts agreed on SHA-256 `3b054d93eae33600d8f14aa4589544439752663d81951dbc9b744e97090bd744` and the embedded commit. |
| Build and pin | Built `gohyperlevel-local:ae189ce` on the OptiPlex. Linux amd64 image `sha256:a55b8d5f7ed75603cedb8bbb1d772da83bfee74cd07535f5baf40c084c594f5c`. The host-local Compose override pins the image, revision and clean build directory. The base checkout stays at `09ea313`. |
| Rollback | Retained `gohyperlevel-local:acdb1c0` and `gohyperlevel-local:rollback-acdb1c0` at image `sha256:97c91316517bf76ed15b9998135d3ce54f251f0ea1b27bbb7042b017a9383bc6`. Preserved the earlier rollback image. |
| Backup before switch | Stopped the app, archived the full volume in the private `pre-ae189ce` rollback directory, and saved both Compose files and the environment. Verified gzip, SHA-256, and all five files after restore to tmpfs, including the database, WAL, shared memory, application secret and prior database backup. |
| Data | SQLite integrity passed with zero foreign key errors. Preflight, restore, post-switch and post-start fingerprints matched for user identity, location, contact, invoice, audit rows, migrations and secret. The existing finalized invoice passed snapshot verification. |
| Service | Compose recreated only `gohigh` with `--no-build --no-deps --pull never --wait`. Same private binding and named volume, UID 1000, healthy, zero automatic restarts. Strict health and version passed. Location resolved to en-US, USD, America/New_York. Live demo mode stayed off. |
| Stop test | Old `acdb1c0` exited 137 after 30,351 ms. New `ae189ce` exited 0 in 554 ms under `docker compose stop --timeout 30`. Started the same container and repeated health and integrity checks. An isolated authenticated presence stream ended cleanly in 293 ms. |
| Disposable checks | With network disabled and temporary storage, `PGHL_DEMO_LANG=en` seeded six English businesses, 388 contacts, 438 deals, 368 appointments, 1,326 messages, 822 invoices, 93 tickets, eight courses and 53 lessons. A separate fictional USD invoice showed $1,000.00 due 12/25/2026 on both the public page and PDF. Its snapshot verified and a locked edit returned 409. Both containers were removed. No email was sent. |

### Upstream checks

- Fetched upstream main and both PR heads. A detached `git rebase` of `ae189ce` on `09ea313` was a no-op. Trial rebases on #43 and #44 stopped at `9aff9bc` with two and ten conflicts respectively. #44 includes #43. The issue 25 patch passed `git apply --cached --check` on all three bases. No branch history was rewritten.
- A clean upstream checkout with only `75b9126` and `25f2203` passed 54 tests, CLI seeding, build, typecheck, docs, i18n, license and publication checks. Separate upstream copies passed 118 invoice, 49 provider, 40 agency/MCP, 14 shutdown and nine combined invoice/provider tests. The plan lists exact boundaries and files. On the fork, all 20 documentation tests, `npm run docs:check`, `npm run oss:check` and `git diff --cached --check` passed.
- [Fork Actions for the deployed revision](https://github.com/hottweelz/GoHyperLevel/actions/runs/48891246119) passed all required jobs. The full report covered all 430 files with 6,039 passes, eight known upstream failures and eight skips. No failures were outside the baseline.

### Lessons learned

- **Mistake.** The initial private-network asset check selected a boot script and then shortened a settings filename.
- **Root cause.** The check used the first script and partial matches for dynamic imports.
- **Future trigger.** A browser asset probe reports a missing file after deployment.
- **Required behavior change.** Select the module entry and match full quoted asset paths before treating a 404 as a packaging failure.
- **Verification step.** Compared the HTTP SHA-256 values of the entry bundle and all three referenced settings bundles with the packaged files. All matched.
- **Durable memory update.** Recorded the release and rollback layout, full-volume verification, controlled stop check and demo isolation in MEMORY.md.

### Known issues and next steps

The remaining full-suite failures match upstream. Refresh upstream refs before review, add the demo's Unreleased entry and README examples on the proposed feature branch, and use the two demo commits together. Resolve the i18n overlaps before submitting the affected units. The next operator can restore the saved override for image rollback while preserving newer writes. The maintainer's untracked `AGENTS.md` was left intact.

## 2026-12-11 17:41 EST · Codex · Verify fork CI and the issue 25 patch

Codex investigated the worker crash with log analysis from the Luna CI worker. After enabling CI on the fork, a [push to main](https://github.com/hottweelz/GoHyperLevel/actions/runs/48890234106) ran the checks automatically. All required jobs passed, including Android debug assembly and unit tests. The partial regression summary reported 322 of 430 files. It found one new failure in the environment variable reference.

- Documented `PGHL_DEMO_LANG` in `docs/self-hosting.md` in `25f2203`. For an upstream PR, take **both** `75b9126` and `25f2203`. Their combined 18-file patch applies to pristine `09ea313` with `git apply --check`. Both the fork and patched upstream passed `npm run docs:check` and all 20 tests in `tests/docs.test.ts`. The demo and HQ checks are recorded below.
- Updated `.github/workflows/ci.yml` to run 23 focused files on current Node 22 and all regression shards on Node 22.23.4. Verified the pinned and floating versions by parsing the YAML. Updated MEMORY.md and this log. The production image is unchanged.

### Lessons learned

- **Mistake.** The first full regression job used a floating Node version for a baseline measured on 22.23.4.
- **Root cause.** On 22.23.5 the MCP sweep terminated with a native SQLite 3.54.1 FTS5 segmentation fault on both clean upstream and the fork. The resulting closed worker channel prevented Vitest from writing the report. The tenant isolation file passed all 11 tests separately.
- **Future trigger.** A worker exits without a test failure, or the CI runtime changes.
- **Required behavior change.** Match incomplete files against Vitest's shard order and check the native crash report. Test the candidate runtime before changing the pin.
- **Verification step.** The isolated MCP sweep passed all 13 tests on 22.23.4 with SQLite 3.53.4. Confirm the next Actions summary covers all 430 files and inspect any failures outside the baseline.
- **Durable memory update.** Recorded the regression runtime and the test to use when updating it.

## 2026-12-11 17:34 EST · Codex · Preserve regression results

Codex updated `.github/workflows/ci.yml` and this log. The Luna CI worker reviewed the aborted run. Four independent Vitest shards now upload their own JSON. The informational summary compares their combined results with the same baseline and checks coverage against tracked test files. No test was excluded. A local trial with Node 22 counted 43 passes, one known failure and no new failures. Removing one report correctly flagged a partial run. YAML parsing, `bash -n` and `git diff --check` passed.

### Lessons learned

- **Mistake.** A single report depended on all 430 test files finishing.
- **Root cause.** The initial runner lost its Vitest worker channel after 157 files, before writing the report. The log did not identify why the worker exited.
- **Future trigger.** A regression job exits without its JSON artifact.
- **Required behavior change.** Keep completed shards, report missing results, and keep the focused job independent.
- **Verification step.** Check that a push starts CI and the summary covers all tracked test files. Inspect failures outside the upstream baseline.
- **Durable memory update.** MEMORY.md update: not needed.

## 2026-12-11 17:30 EST · Codex · Android setup on the fork runner

Codex checked the [first Actions run](https://github.com/hottweelz/GoHyperLevel/actions/runs/48888982737). The server and web job passed all build and catalog checks, 267 focused tests with one opt-in skip, licenses, and the publication scan. Docker build and smoke tests passed. The Android job stopped in SDK setup before Gradle started. Updated `.github/workflows/ci.yml` and this log. Ruby YAML parsing and `git diff --check` passed.

### Lessons learned

- **Mistake.** The workflow assumed the Android action's default packages were available.
- **Root cause.** The runner's SDK manager could not find the legacy `tools` package.
- **Future trigger.** Android setup fails before Gradle runs.
- **Required behavior change.** Specify `platform-tools` and `platforms;android-36` to match the app's compile SDK.
- **Verification step.** Inspect SDK setup, debug assembly and unit tests on the next push. Review the full regression report for changes outside the baseline.
- **Durable memory update.** MEMORY.md update: not needed.

## 2026-12-11 17:25 EST · Codex · Shutdown, fork CI, and English demo

Codex owned the SIGTERM reproduction and fix, integration, validation, and Git. A Terra 6.1 worker coordinated the seed and template application because language selection crosses route, history, and HQ lookups. Luna workers handled CI, the business plans and copy, course and deal history, additional demo records, and parity tests.

### Changes and checks

- **Shutdown** (`b00b3d6`). A local Node 22.23.4 process on the previous sources stayed in `server.close()` for over 30 seconds with an authenticated `/api/presence/stream` open. Its event queue had already flushed. Releasing the stream unblocked shutdown, then SQLite closed in 16 ms. Controls exited in 23 ms idle and 20 ms with scheduled backups enabled. The old OptiPlex container lacked a connection trace, so this proves a matching failure mechanism rather than the identity of its last connection.
- In `server/core/app.ts` and `server/index.ts`, stop admission and scheduled work, end SSE responses, allow five seconds for remaining sockets, and drain active jobs and events before closing the database. A process watchdog reports failure at 25 seconds for stuck work. After the fix the same stream case exited normally in 3,023 ms, the idle case in 18 ms, and the backup case in 31 ms. `tests/shutdown.test.ts` launches the real entry point, holds an authenticated stream open, sends SIGTERM, and checks exit code, timing, and database integrity.
- **CI** (`ce794f1`). `.github/workflows/ci.yml` runs the build, typecheck, catalog checks, 22 focused test files and existing packaging checks for pushes and PRs. The separate non-blocking full-suite job publishes a JSON artifact and summary with counts and exact failure names. Its comparison baseline is the 14 upstream assertions on `09ea313` plus the intermittent upload and record-access teardown documented below. A local report trial against the presence failure showed 43 passes, 1 known failure and 0 outside the baseline.
- **[Upstream issue 25](https://github.com/BAISESYSTEMS/GoHyperLevel/issues/25)** (`75b9126`). The self-contained patch covers `server/services/demo-seed*.ts`, the demo-only HQ template selection, `scripts/demo-seed.ts`, `tests/demo.test.ts`, `.env.example`, and `docs/demo-mode.md`. Use `PGHL_DEMO_LANG=en` for English sample data. The German default and shared numbers, stage structure and relative date model are preserved. The standalone patch applied to clean upstream `09ea313` and passed all 34 demo and HQ tests with English selected.
- In fresh disposable storage, `PGHL_DEMO_LANG=en npm run demo:seed -- --data-dir <temporary-directory>` produced six locations, 388 contacts, 438 deals, 368 appointments, 1,326 messages, 822 invoices, 93 tickets and zero skipped operations. Compared per-location counts, stage/status values, deal dates, task dates and appointment schedules between languages.
- `npm run build`, `npm run typecheck`, `npm run i18n:check`, `npm run licenses`, `npm run oss:check`, and `git diff --check` passed locally. The workflow’s focused command passed 267 tests across 22 files with one opt-in Docker smoke test skipped.

### Lessons learned

- **Mistake.** The old shutdown waited for active HTTP connections to finish before reaching its connection cleanup.
- **Root cause.** A live presence stream can remain open for the lifetime of a browser tab.
- **Future trigger.** A service reaches its container stop deadline.
- **Required behavior change.** Trace connection drain, scheduler, event flush, and database close separately. Use stable seed identifiers for translated records and explicit row order when assigning pseudorandom dates.
- **Verification step.** Run the SIGTERM test with a stream open and the paired English/German demo tests with a common seed time.
- **Durable memory update.** Recorded the demo language and CI baseline conventions in MEMORY.md.

### Known issues and next steps

Review the Actions summary for failures outside the baseline. For an upstream PR, cherry-pick only `75b9126`. The OptiPlex continues to run the earlier release. Verify exit status during the next authorized rollout. Maintainer-local AGENTS.md remains untracked.

## 2026-12-11 16:51 EST · Codex · OptiPlex Docker release

The maintainer requested deployment to the existing OptiPlex Docker service. Codex built and deployed fork revision `acdb1c0ad83cf988c5aedb76d5314b9a15406c08`. A Luna worker reviewed the changes since upstream `09ea313` for migration and rollback concerns. The fork uses the existing database schema.

### Release and rollback

- Built `gohyperlevel-local:acdb1c0` on the host from a checksum-verified Git archive. The running `linux/amd64` image ID is `sha256:97c91316517bf76ed15b9998135d3ce54f251f0ea1b27bbb7042b017a9383bc6`. The source and revision labels identify the fork. The app still reports package version 1.0.77.
- Added a host-local `docker-compose.override.yml` with a pinned image, pull policy, and separate clean build context. The base checkout remains at `09ea313`. Keep the override and the release directory together. The original private binding, environment, and named data volume are in use.
- Retained `gohyperlevel-local:rollback-09ea313` and a private pre-release backup of the full stopped data volume, environment and Compose configuration on the OptiPlex. The old container exceeded the 30-second stop timeout and exited 137. The backup included the SQLite write-ahead log and app secret. Verified the archive checksum and restored it in temporary memory before starting the replacement.
- For a rollback, verify the prior image ID, point the override at the rollback image, and recreate just the app with `--no-build --pull never`. Preserve newer writes. A data restore requires a separate decision.
- Repository files changed for this deployment are `CHANGELOG_AI.md` and `MEMORY.md`. The temporary test container and superseded candidate image were removed.

### Verification

- Compared effective Compose configurations. Ran `docker build`, `docker inspect`, and a network-isolated container test with disposable data. A fictional USD invoice displayed $1,000.00 and 12/25/2026 in the English PDF and public page, verified its snapshot, and returned HTTP 409 on a locked edit. The test confirmed packaged Mailgun attachment support. No email was sent.
- Ran `docker compose up -d --no-build --no-deps --pull never --wait` for the app. The running image and revision matched the tested build. Verified healthy status, UID 1000, zero restarts, strict health, version, setup state, and the client entry and settings assets through the private network. The existing location resolves to US English, USD, and America/New_York.
- SQLite integrity passed. Preflight, restored backup and live fingerprints matched for user and contact IDs, location settings, invoice snapshots and identifying fields, migration names, and the app secret. The existing finalized invoice passed its snapshot hash verification.

### Lessons learned

- **Mistake.** The first release archive extraction applied the private staging directory’s restrictive permissions to packaged files.
- **Root cause.** The extraction inherited a 077 umask.
- **Future trigger.** Building from a staged Git archive for a non-root runtime.
- **Required behavior change.** Keep the staging parent private and preserve readable modes for the tracked build context.
- **Verification step.** Rebuilt and checked the package as UID 1000 before switching traffic.
- **Durable memory update.** Recorded how to identify the running release when the host’s base checkout differs.

### Known issues and next steps

The requested rollout is complete. The previously documented upstream and intermittent suite failures remain open. Investigate slow shutdown before the next maintenance window and check for active connections when stopping the app. The next operator can identify this release by its OCI revision and image ID.

## 2026-12-11 16:42 EST · Codex · Mailgun sandbox receipt verified

After Mailgun Support confirmed account activation, Codex checked for prior acceptance, confirmed the authorized sandbox recipient, and used a fresh local app on `4a5bcd5`. One new submission produced one accepted message. A Luna worker added offline regression cases. Codex handled the live check, integration, review, and Git sync.

### Evidence

- Mailgun accepted fictional invoice `RE-1001` at 21:39:56 UTC (event `P13O-08vS42MOHcsFzRPxA`) and delivered it at 21:39:57 UTC (event `JBryWvSwTNiHXPm-SSyqmg`, SMTP 250). Both events list `Invoice-RE-1001.pdf` as `application/pdf`.
- Matched the recipient inbox message by its exact Message-ID. The attachment and the PDF downloaded from the local public invoice endpoint each contained 4,441 bytes. `cmp` passed and `shasum -a 256` returned `3632ced3aa63cb74bea243111611bdffe8a03c2c78da0d475ae4c2cbabe141a0` for both. `pdftotext` confirmed $1,000.00 and 12/11/2026 on the received copy.
- The initial verifier timed out because Mailgun reported 6,239 bytes for that attachment. The revised verifier passed against the same live events using only the Logs endpoint. No repeat submission was needed.
- Updated `scripts/mailgun-sandbox-invoice.ts`, `tests/mailgun-sandbox-invoice.test.ts`, `docs/invoicing.md`, `MEMORY.md`, and this handoff. Node 22.23.4, `vitest run tests/mailgun-sandbox-invoice.test.ts tests/us-invoicing.test.ts` passed 9/9. `tsc -p tsconfig.scripts.json --noEmit` and `git diff --check` passed.

### Lessons learned

- **Mistake.** The original check required Mailgun’s logged size to equal the public PDF’s decoded byte count.
- **Root cause.** The mocked provider reused the raw file size. Live event metadata can differ.
- **Future trigger.** A provider queues a message but the local verifier times out.
- **Required behavior change.** Check existing events by message ID. Report both sizes and use the decoded inbox attachment to prove file identity.
- **Verification step.** Test a different positive logged size, absent or zero size, wrong filename, and mismatched message ID. Recheck the original event with the read-only verifier.
- **Durable memory update.** Recorded the Mailgun size and verification rules in project MEMORY.md.

### Remaining work

The Mailgun acceptance check passed. The previously recorded upstream and intermittent suite failures still require resolution or explicit acceptance for release. The OptiPlex runs upstream `09ea313`. Use a build from the fork for any authorized VM staging. No deployment occurred.

## 2026-12-11 16:22 EST · Codex · OptiPlex image and invoice recovery rehearsal

Codex inspected the OptiPlex Docker engine read-only. A Luna worker handled the separate disposable recovery fixture on the Mac. Codex owns verification, handoff, and Git sync. The fork under test is `19c0fdd`.

### OptiPlex image

- Running container `gohigh-gohigh-1` uses tagged image `ghcr.io/baisesystems/hyperlevel:latest`, platform `linux/amd64`, image ID `sha256:b0357f53ee9d458c86e4083ddc7e018d5c99200cd9728fdd000682fbe1286c04`. Docker reported it healthy with zero restarts.
- The image has no OCI revision label. Docker Buildx history record `1cvfnxff5w85xekqamfaz0mcz` links that exact image digest to Git revision `09ea313839fcc83c9c05b040aec32c392f5d0691`, upstream v1.0.77. The Compose checkout points to the same revision.
- The running app lacks the fork’s compiled invoice preferences and presentation modules, the resolved invoice language and currency settings, and the Mailgun multipart attachment change introduced in `9aff9bc`. Inspection used Docker image/container metadata, Buildx history, Git revision lookup, and reads of packaged app files. The OptiPlex container and data were left in place.

### Invoice backup and restore

- The fork finalized fictional US invoice `RE-1001` for $1,000.00. The rehearsal fetched its public PDF, downloaded a 9,588,736-byte SQLite snapshot via `GET /api/admin/backup`, stopped the source process, and opened a fresh app on a copy of that snapshot in an empty data directory. Both apps used the same public base URL.
- The original and restored PDF were each **4,393 bytes**. SHA-256 for both: `f16a84c10b6a4188584564128504766b6e095fcf8869ddcd3af5f928bd9dfbf6`. A direct byte comparison passed. The restored PDF shows $1,000.00 and 12/25/2026. The invoice remained finalized and its snapshot verification passed before and after recovery. SQLite `PRAGMA integrity_check` returned `ok` for the downloaded backup and restored database.
- The original fixture used Node 26.8.2. Codex restored the same backup again into another empty directory and started the compiled server on Node 22.23.4. It reported v1.0.77, served the same invoice at the original public path, and returned the same PDF bytes and hash. Checked with `cmp`, `shasum -a 256`, `pdftotext`, SQLite, and the live public route. Temporary processes were stopped.
- This covers recovery of a plain invoice from the fork’s local database backup. Off-site object storage, separately archived files, provider credentials, and live OptiPlex data were outside the rehearsal. No email was sent.
- **Next agent.** The OptiPlex still runs upstream. A future deployment requires choosing an explicit fork image and a rollout window. Mailgun ticket 4378751 and the recorded regression decisions remain open.
- **Lessons learned.** An absent OCI revision label can be resolved by matching the running image ID to the Buildx history attachment digest and reading its VCS revision. MEMORY.md update: not needed.

## 2026-12-11 16:10 EST · Codex · Local Docker packaging check

Codex ran the previously skipped image test on fork revision `90dee70`. A Luna worker checked existing fork CI results using read-only GitHub API calls. This handoff is the only tracked change.

- **Verification.** On the Mac’s Docker Desktop engine, `GOHIGH_DOCKER_SMOKE=1 node node_modules/vitest/vitest.mjs run --maxWorkers=1 tests/docker.test.ts` passed 4/4 on Node 22.23.4. The resulting `linux/arm64` image `gohigh:test-smoke` has ID `sha256:ed57d566afe7b51caacc63b210ec4b4a24213f9adc5ead0e628139f78a84e3e8`. A fresh container reported the expected version and initial setup state, ran the app as UID 1000, and served health and license responses. The test removed its container.
- **Scope.** The maintainer’s existing image is on the OptiPlex. This check exercised a fresh local build. The OptiPlex, VM, and Mailgun were outside this run.
- **Open items.** The fork’s Actions API returned zero runs and no checks for `9aff9bc`, `d1dddbc`, or `90dee70`. The local packaging check does not resolve the recorded regression failures.
- **Next agent.** Compare the OptiPlex image tag, build revision (if recorded), and architecture with the intended fork release before using it. Rehearse backup and restore with a fictional finalized invoice on disposable storage and compare the public PDF before and after restore. Resume the live sandbox check after Mailgun confirms sending access.
- **Lessons learned.** None. MEMORY.md update: not needed.

## 2026-12-11 15:51 EST · Codex · Corrected sandbox recipient

The maintainer corrected the test inbox. Codex confirmed the exact address had `activated: true` in Mailgun’s sandbox recipient list, then ran the existing invoice check once for that address. Only this handoff changed.

- **Submission.** HTTP 403. Mailgun’s send API explicitly required activation of the Mailgun account. Mailgun Logs confirmed rejection at 20:51:51 UTC, event `Zd9iG0EPRhKxi4801lyikQ`. It returned no accepted or delivered event for this invoice and recipient.
- **Attachment.** The outgoing `Invoice-RE-1001.pdf` matched the finalized public PDF, 4,441 bytes, SHA-256 `689a74e267e53284a520a878933f12ec68cea358657e13badbb59cdbd33f0392`. The provider rejected the request before delivery, so the received-file comparison remains pending.
- **Decision.** Stopped after the single submission to the corrected recipient. Across both addresses Mailgun accepted zero invoices. No VM deployment occurred.
- **15:53 EST follow-up.** The maintainer reported prior activation. A read-only preflight reconfirmed the recipient was activated and found zero accepted invoices. One retry returned the same account-activation HTTP 403. Mailgun logged rejection event `wqY1a5oLRaCz5UQy7eOhbQ` at 20:53:28 UTC. No invoice was delivered. Check the sandbox account in the control panel and give Mailgun Support this event ID if the account shows active.
- **Next agent.** Wait for the maintainer to complete Mailgun account activation. Then run the check once, verify acceptance, and compare the received attachment with the public PDF from that run. The existing regression decisions remain pending before release.
- **Lessons learned.** An active domain and an activated recipient can coexist with an account-level send restriction. For a rejected submission, inspect the provider’s response and event before deciding the next action. MEMORY.md update: not needed.

## 2026-12-11 15:50 EST · Codex · Live Mailgun sandbox result

Codex ran the existing sandbox invoice check on fork commit `d1dddbc`. The maintainer specified the credential file and one test inbox. Only this handoff changed.

| Check | Result |
| --- | --- |
| Local finalized invoice | The script compared the outgoing attachment with the public PDF before submission. Both were `Invoice-RE-1001.pdf`, 4,441 bytes, SHA-256 `2d7e7686046317c3ee3c239ae5e64f94cb9215343dc09894b75c6b95e872304a`. |
| Mailgun submission | Exactly one submission. HTTP 403, no message ID. Mailgun Logs returned a matching rejected event at 20:50:27 UTC. The query returned no accepted or delivered event. |
| Sandbox configuration | Read-only Mailgun queries confirmed an active US sandbox. The sandbox authorized-recipient list contained one entry and the requested inbox was absent. |
| Received attachment | A scoped Gmail search found no matching message. Comparison with the received PDF remains pending. |

**Commands and checks.** Used the fork’s `runSandboxInvoice` on Node 22 with a one-submission guard. Checked the Mailgun domain, authorized recipients, and logs, then searched the specified Gmail account. No test resend or VM deployment occurred. The regression classifications below still apply.

**Next step.** The maintainer must authorize and confirm the intended inbox for the sandbox associated with the supplied key. On resumption, verify its activated status before submitting. Match acceptance and attachment metadata by message ID, then compare the received PDF with the public PDF from that successful run. VM release sign-off also requires resolution or acceptance of the recorded suite failures.

**Lessons learned.** The operator’s intended test address differed from the sandbox’s authorized list. The original preflight checked Logs permission only. Before another single-send test, check the exact address and activated flag in the sandbox recipient list when that read permission is available. MEMORY.md update: not needed.

## 2026-12-11 15:40 EST · Codex · Regression comparison and Mailgun sandbox check

Codex owned integration and Git on the fork’s tracked `main`. Two Luna workers compared unchanged Vitest cases at upstream `09ea313` and fork `9aff9bc`. A third Luna worker tested the sandbox runner with an offline provider mock.

### Regression classification

Both comparisons used clean Git archives, the same installed dependencies, Node 22.23.4, and Vitest 3.2.7. The tested sources, shared fixture, and app close path matched across revisions. These results supplement the 14 upstream failures in the preceding handoff.

| Failure in the broad run | Upstream 09ea313 | Fork 9aff9bc | Classification |
| --- | --- | --- | --- |
| Testimonial upload, socket write | 0/3 passed. Two connection resets and one broken pipe. | 1/3 passed. Two broken pipes. | Pre-existing and intermittent. Both revisions failed before the response assertion. |
| Record-access suite, 10-second teardown | 6/6 passed in 91.55 s. | 6/6 passed in 88.07 s. The earlier broad run passed all six assertions before the hook timed out. | Flaky on the fork. The isolated comparisons establish intermittence. The cause of the timeout and its occurrence upstream remain unproven. |

Reproduction commands used `node node_modules/vitest/vitest.mjs run tests/sec-w10-testimonials.test.ts -t 'reads at most the normal public body limit for an unknown upload' --reporter=dot` and `node node_modules/vitest/vitest.mjs run tests/record-access-leaks.test.ts --reporter=verbose`. Both services ran only against local fixtures. No application or regression-test fixes were indicated.

### Sandbox check

- Added `scripts/mailgun-sandbox-invoice.ts`, `tests/mailgun-sandbox-invoice.test.ts`, and the [sandbox instructions](docs/invoicing.md#mailgun-sandbox-receipt-check). The runner verifies Logs access, finalizes a fictional USD invoice, compares the outbound attachment with its public PDF, and submits to the specified test inbox through the fork’s Mailgun transport.
- The script accepts Mailgun-issued sandbox domains only. The app uses an in-memory database. Mailgun must report acceptance for the matching message and PDF metadata before the script reports success. It polls logs after the send. The result distinguishes acceptance from the presence of a delivery event.

### Verification and next steps

- Node 22.23.4: `vitest run tests/mailgun-sandbox-invoice.test.ts tests/us-invoicing.test.ts` passed 6/6 with mocked Mailgun. The cases cover domain and recipient validation, the finalized PDF, one submission, log correlation, and missing proof or permissions. `tsc -p tsconfig.scripts.json --noEmit`, the CLI help check, and `git diff --check` passed. Live credentials were not used. No VM deployment occurred.
- **Pending operator input.** A private environment file for the sandbox key and domain, and one authorized, dedicated test recipient. The live sandbox result and release readiness remain pending. The existing suite still has recorded failures.
- **Next agent.** Run the sandbox command once after the maintainer supplies the settings and test recipient. Record the correlated result here and push the update. If a send received an ID, check Logs for that ID before considering another send. Resolve or accept the existing suite failures before release.
- **Lessons learned.** Mistake, root cause, future trigger, required behavior change, verification step, and durable memory update: none. MEMORY.md update: not needed.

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
- Broad regression used five workers and split off the i18n, MCP localization, and bundle-budget files. The 425-file batch initially returned 5,995 passes, 18 failures, eight skips, and one suite teardown timeout. Two agency assertions and one Compose assertion passed after fixes. Fourteen other failing assertions also failed in a pristine archive of `09ea313` on this Mac. They were in agent coverage, own roles, Office, presence, date workflows, voice, CRM appointment cancellation, and XR. Follow-up comparison: the testimonial upload socket failure also occurs on upstream (three of three runs). On the fork it occurred in two of three runs. The record-access timeout is classified as flaky: all six assertions passed before the original teardown failure, and the unchanged suite subsequently passed on both exact revisions. See the follow-up handoff above for timings. The full suite is still red.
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
