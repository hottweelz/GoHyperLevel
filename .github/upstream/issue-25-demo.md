# Seed the public demo in English with `PGHL_DEMO_LANG=en`

## What and why

Fixes #25.

Visitors who choose English see German customer names, messages and course material in the current demo. Set `PGHL_DEMO_LANG=en` to create English sample data through the seed command or on initial creation and scheduled resets in demo mode. Leaving the variable unset keeps the German seed. The browser still controls the interface language.

The English seed follows the same six business stories. It uses fictional names, addresses, `.example` domains and reserved demo phone numbers. It translates deal and task titles, correspondence, templates, courses and related content. Workflow recipe keys and operational tags stay stable. With the same seed time, both languages produce the same record counts, stage totals, deal values and relative dates.

An existing standalone database is left intact. The change adds no migration or dependency.

## How to test

Use Node 22 and a fresh directory. The seed command blocks outbound connections.

```sh
npm ci
demo_dir="$(mktemp -d)"
PGHL_DEMO_LANG=en npm run demo:seed -- --data-dir "$demo_dir"
PGHL_DEMO_LANG=en npx vitest run --maxWorkers=2 tests/demo.test.ts tests/hq-template.test.ts tests/docs.test.ts
npm run docs:check
npm run i18n:check
npm run typecheck
npm run build
```

Expect six businesses, starting with Northern Lights Digital. Check that the command reports zero skipped operations. The parity test creates independent German and English databases, compares counts by location and deal values by stage and status, and checks dates, sample text and repeat seeding.

## Verification

- Applied just the two demo commits to upstream `09ea313`. All 54 tests above passed on Node 22.23.4. Build, typecheck, documentation, translations, licenses and the publication scan passed.
- The isolated CLI run created 388 contacts, 438 deals, 368 appointments, 1,326 messages, 822 invoices and 93 tickets. All 5,574 operations completed.
- An offline Docker check with `PGHL_DEMO_MODE=1` and `PGHL_DEMO_LANG=en` produced the same counts, eight courses and 53 lessons. It verified English samples, reserved addresses and local-only messaging.
- [Fork Actions run for ae189ce](https://github.com/hottweelz/GoHyperLevel/actions/runs/48891246119) passed all required checks. This run covers the integrated fork. The separate full suite reported 6,039 passes, eight known upstream failures and eight skips across all 430 files. No failures fell outside the recorded baseline.

## Checklist

- [x] Covered English, German default, parity and repeat runs.
- [x] Updated `.env.example`, the demo guide and the self-hosting reference.
- [x] Verified fictional data, outbound isolation and compatible dependencies.
- [ ] Add the upstream Unreleased entry and update both README examples before review.
- [ ] Confirm full-suite status on the eventual PR head and report any remaining baseline failures.
- [ ] Confirm the contributor agreement status with the upstream CLA Assistant.
