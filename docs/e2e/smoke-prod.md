# Smoke test: `npm run smoke:prod`

One command runs the main business journey end to end in a real browser, checks the database and the emails, then deletes everything it created and writes a report.

Code: `scripts/e2e/smoke/` (Playwright + supabase-js). Reports: `qa-results/` (git-ignored).

## What it does

| # | Step | How |
|---|---|---|
| 0 | Landing currency | `/` read-only: Asia/Dubai at 375 opens in AED with "AED 143" on Team and the "Billed in USD" note; Asia/Karachi at 1440 opens in USD, the toggle switches to "AED 143", the Team button still links to `/signup?plan=team&interval=month`. Added 2026-12-01. |
| 1 | Signup + email confirmation | `/signup` in the browser. Supabase Auth must report the confirmation email as sent (`confirmation_sent_at`). The admin API generates the same confirmation link, which is opened, so no inbox is needed. |
| 2 | Setup | Onboarding (United Kingdom, GBP, Europe/London), opening hours every day, "Add me as staff", service "Haircut" 30 min at **25.50 → must be stored as 2550**, staff hours, Booking settings "change/cancel until 1 h before". |
| 2b | Polar checkout (Solo monthly) | Settings → Billing → Monthly → Subscribe on Solo. The `billing` function must answer with a checkout URL on the right Polar server (production on prod, sandbox on DEV). Polar's page is never loaded and nothing is paid; the unpaid checkout expires on its own. Added after B-013. |
| 2c | Polar products (needs `SMOKE_POLAR_TOKEN`) | Every product mapped in `billing_products` exists in the token's Polar org, is not archived and charges exactly the DB price (same `checkProductPrice` as the `billing` function). Read-only; skipped without the token. |
| 3 | Public booking | Fresh mobile browser (375 px), no session: `/<slug>/book` → first free time tomorrow → details → Confirm. Copies the manage link. |
| 4 | Booking in DB + Calendar | Row is `confirmed` / `online` at the chosen time; visible in the owner's Calendar day view. |
| 4b | WhatsApp click-to-send | The test client gets `+971501234567`. Owner opens the drawer → "Send WhatsApp message" at 375 and 1440 (screenshots `step4b-whatsapp-*.png`), then each option: `window.open` is stubbed, so nothing is sent; the wa.me number, the exact text (branch time) and "Copy message" = opened text are checked, and the re-issued manage link must open the booking. That revokes step 3's link, so step 6 uses the new one. |
| 5 | Confirmation email | Outbox row reaches `sent`; with `SMOKE_RESEND_READ_KEY`, Resend reports `delivered` (polls up to 3 min). |
| 6 | Manage link | Reschedule to the next free time, wait for the `rescheduled` email, then cancel and check the `cancelled` email. |
| 7 | Invoice | New appointment for yesterday 10:00 from the Calendar → Mark completed → Create invoice → Issue → Add payment (cash). Must be issued, £25.50, paid. |
| 8 | Super admin (`--with-admin` only) | Password sign-in, `/admin` search finds the test business. |
| 8a | Booking chat | The owner turns the chat on; launcher, config and `ai_status`; a booking through the public functions; a left message; the owner reads it and marks it done; chat off again. |
| 9 | Cleanup | Owner erases the business (Settings → Delete business path, `gdpr` function) and deletes their account (`account` function). Admin fallback only for rows that pass the safety checks. Then the before/after row counts are compared. |
| 10 | Report | `qa-results/smoke-<env>-<date>-<time>.md`, plus screenshots and an accessibility dump for failed steps. |

## Setup (once)

1. `npm install`, then `npx playwright install chromium`.
2. Create `~/.wapee-e2e/prod.env` (and `dev.env` for `--env=dev`), mode 600, outside the repo:

```
SMOKE_SUPABASE_URL=https://bvnurpuqrcwfqguxniio.supabase.co
SMOKE_SUPABASE_ANON_KEY=            # publishable (anon) key of that project
SMOKE_SUPABASE_SERVICE_ROLE_KEY=    # service role key: generateLink, test-user lookup, row counts, fallback delete
SMOKE_EMAIL_BASE=                   # your Gmail address, no +tag; tests use <name>+zz…@gmail.com
SMOKE_RESEND_READ_KEY=              # optional: Resend API key with FULL access (a sending-only key cannot read status)
SMOKE_POLAR_TOKEN=                  # optional: Polar organization token (production on prod.env, sandbox on dev.env), for step 2c; products:read is enough
SMOKE_SUPER_ADMIN_EMAIL=            # optional: only for --with-admin
SMOKE_SUPER_ADMIN_PASSWORD=         # optional: only for --with-admin
# SMOKE_SITE_URL=                   # optional override (prod default https://wapee.online, dev default http://localhost:8090)
```

The script refuses to start when the URL or a JWT key belongs to another project.

3. DEV only: a local web build pointed at DEV, served like Vercel on port 8090 (the script starts the server itself):

```
( set -a; . ./.env.remote-backup; set +a; export EXPO_PUBLIC_BILLING_CHECKOUT=1; npm run build:web -- --clear ) && rm -rf ~/.wapee-e2e/web-dist && cp -R dist ~/.wapee-e2e/web-dist
```

`EXPO_PUBLIC_BILLING_CHECKOUT=1` mirrors production (step 2b needs the Subscribe buttons). `--clear` is required: Metro caches the inlined `EXPO_PUBLIC_*` values, so without it a changed flag silently keeps its old value.

```
```

## Run

```
npm run smoke:prod                       # production, https://wapee.online
npm run smoke:prod -- --env=dev          # DEV project + local build
npm run smoke:prod -- --with-admin       # also step 8
npm run smoke:prod -- --headed           # watch the browser
npm run smoke:prod -- --cleanup-only     # finish cleanup of runs that crashed (from ~/.wapee-e2e/runs/)
npm run smoke:prod -- --until=2b         # stop after a step (cleanup still runs); spends no booking before step 3
```

A run takes about 3–6 minutes (most of it waiting for emails). Exit code 0 = PASS, 1 = FAIL.

## Reading the result

The last line of the output is the summary, e.g. `Smoke PROD PASS: 8 pass, 1 skipped (240 s) — known bugs seen: B-002`. The report lists every step with its checks:

- `✔` passed · `✘` failed (fails the step) · `ℹ` info only (never fails) · `⚠ known bug B-xxx` (a recorded bug, reported but does not fail the run).
- **PASS / FAIL / INFO / SKIP** per step. INFO = every check was info (for example email on DEV). A failing critical step (1–4) skips the later steps, but cleanup always runs.
- "Row counts before and after": whole-database counts. Expected leftovers are marked; anything else marked **changed** fails step 9. On a database with real users, a change can be their normal activity: look at the table name.
- Failed steps have `stepN.png`, `stepN.aria.txt` (the page's accessibility tree) and `stepN.error.txt` in `qa-results/smoke-<env>-<stamp>/`. Passwords and link tokens are redacted from the text files. Screenshots cannot be redacted: one may show a one-time link (review / manage) of the test business, which stops working when cleanup erases the business. Keep `qa-results/` local (it is git-ignored).

## Safety rules (enforced in code, `scripts/e2e/smoke/safety.mjs`)

- Everything created is marked: business `ZZ Test <stamp>`, slug `zz-test-<stamp>`, emails `<gmail>+zz…@gmail.com`, fictional phone `07700 900xxx`.
- Nothing is deleted unless it passes those checks; every id is recorded in `~/.wapee-e2e/runs/<env>-<stamp>.json` the moment it exists.
- At most 2 signups per run (uses 1). The owner password is random, kept in memory only.
- No password, key or token is printed or written to the report.
- Never changes settings, migrations or data outside the test business.

## Things to know

- **Rate limits:** each run makes 1 public booking. The booking endpoint allows 10 per hour per IP, so do not run it more than a few times an hour from one machine. If it hits the limit, step 3 says so.
- **DEV:** its Resend sender refuses outside addresses, so email checks are INFO. Its built-in Auth mailer allows only a few signup emails per hour; when it refuses, the account is created with the admin API and that check is INFO. Neither is accepted on prod.
- **What stays after a clean run (by design):** one `erasure_log` row (ids and counts only), hashed rate-limit rows (deleted after 7 days by cron), the account-deletion audit row, and the emails in your inbox. With `--with-admin`, also the `admin.signed_in` audit row and a sign-in alert email.
- B-003 is checked in step 2 (a 3-decimal GBP price must be refused with a message).
