# Demo pages (sales)
Status: done · Phase: post-launch sales tooling · Last updated: 2026-11-30

## What it does
The founder turns a prospect's public info (`demos/<slug>.json`) into a real business with a published website and booking page at `wapee.online/<slug>`, marked as a DEMO: banner with a WhatsApp link, booking blocked at the last step, noindex, 30-day expiry. `demo:claim` hands it to the real owner with a fresh 14-day trial; `demo:delete` removes it; `demo:list` lists them. Instructions: `demos/README.md`.

## Business rules
- Demo = `businesses.is_demo` + `demo_expires_at` (check: expiry set exactly when the flag is). Set/cleared ONLY by the service-role RPCs `demo_mark` / `demo_claim`; `enforce_business_guard` raises 42501 when any signed-in user (incl. the demo owner) changes them.
- Public booking refused server-side: `create_booking` is a thin wrapper that returns `{ok:false, code:'demo_business'}` before any write, then calls `create_booking_core` (the unchanged engine, executable only via the wrapper). `portal_create_booking` goes through it too. The `create_booking` Edge Function checks first (`demo_not_live`, 409, nothing counted or written).
- No trial lock while live: `demo_mark` keeps the subscription's `trial_ends_at` = `demo_expires_at` (`business_is_active()` unchanged). After expiry the business is inactive and `get_website` / `get_booking_page` / `create_booking` answer `demo_expired` (410, with `business_name`) → "This demo page has expired" + WhatsApp link.
- `demo_mark` refuses: expiry in the past or > 366 days, a business that is not `trialing` or has a plan, and a non-demo business that already has appointments.
- Claim: only a NEW account (existing email → stop, nothing changed). Order: create confirmed user (random password, not stored) → demo owner `add_member_by_email` (Owner role) → new user `claim_pending_memberships` (the queued `member_added` email is then skipped by the outbox as `stale`, because the membership is already active — verified on prod) → `demo_claim` (flags cleared, `trialing`, no plan, trial = now + 14 days, `default_business_id`, audit `demo.claimed`) → `resetPasswordForEmail` (normal reset email) → demo owner deletes their account via the `account` function.
- Delete: only `is_demo` businesses; demo owner erases via `gdpr` erase_business (works when expired) and deletes the account.
- Demo owner: `wapeeglobal+demo-<slug>@gmail.com`, created confirmed via Auth admin (no email); each command gives it a fresh password, logged ONLY to `~/.wapee-e2e/demos.log` (mode 600). Demo slugs max 47 chars (email local part ≤ 64).
- Create is idempotent per slug: refuses an existing slug unless `--force`, which re-applies the file to the SAME demo (services/staff matched by name; removed ones deleted/archived the app's way). Never touches a non-demo slug.
- Booking chat: `demo:create` turns it on (`save_booking_chat_settings`, greeting + FAQs from `chat_greeting` / `chat_faqs`, defaults point only at the chat's buttons). Messages refused (`demo_not_live`), AI off on the server (`config.ai` false, `booking_chat_ai` -> `ai_off`). Old demos get it with `--force`; claim keeps the settings.
- WhatsApp number: ONE value, `src/config/demo.ts` (`DEMO_WHATSAPP_NUMBER = 923024495957`). Prefilled text "Hi, I saw the demo page for {name}".

## Files
| Path | Purpose |
|---|---|
| demos/_template.json, demos/example-dubai-barber.json, demos/README.md | input template, fictional example, instructions (other `demos/*.json` git-ignored) |
| scripts/demo/demo.mjs | CLI entry (`npm run demo:create|claim|delete|list`) |
| scripts/demo/demoFile.mjs (+ .test.mjs) | pure validation, defaults, slugify, owner email |
| scripts/demo/create.mjs | `buildDemo` (owner JWT: create_business_with_owner, branch, hours, services, staff, website, logo) |
| scripts/demo/manage.mjs | claim, `removeDemo`, list |
| scripts/demo/lib.mjs | env (reuses smoke `env.mjs`), clients, demo owner, credentials log |
| src/config/demo.ts | the WhatsApp number |
| src/features/demo/ | `PublicDemo` type, `mapDemo` / `demoWhatsAppUrl` (tested), `DemoBanner`, `DemoFrame`, `DemoExpiredPage` |
| supabase/functions/_shared/demo.ts | `loadDemo` / `publicDemo` for the Edge Functions |
| scripts/e2e/smoke/steps/demo.mjs | smoke step 8b |

## Database
- Columns `businesses.is_demo`, `demo_expires_at` (+ partial index, check constraint).
- RPCs (service_role only): `demo_mark(business, expires_at)`, `demo_claim(business, new_owner)`, `get_demo_public(slug)` → `{business_name, expires_at, expired}` or null. `create_booking` wrapper + `create_booking_core`. `list_businesses` returns `is_demo`, `demo_expires_at`.
- Migration `20261130100000_demo_businesses.sql`. Suite `supabase/tests/56_demo_businesses.sql` (42 assertions, stored rows after every refusal).

## Data & caching
`get_website` / `get_booking_page` responses carry `demo` (null for normal businesses); mapped by `mapWebsite` / `mapBookingPage`. `demo_expired` is not retried.

## Permissions & gating
None in the app: everything privileged is service-role (script). Super admin list shows a DEMO badge (`admin.businesses.demo`). No platform-wide counts exist, so nothing to exclude.

## UI
`DemoFrame` puts `DemoBanner` above `/<slug>` and `/<slug>/book` and takes the top inset (`ConsumedInsetsProvider`, same as the trial banner). Booking: on `demo_not_live` the form step shows an info EmptyState ("This is a demo"). Website head adds `noindex` for demos; the expired page sets its own noindex. Screenshots 375/1440 checked on DEV (live, blocked, expired).

## i18n
`common` → `demo.*`, `admin.businesses.demo`.

## Known limits / TODO
- Claim sends only the password-reset email (no "you were added" email: skipped as stale). The founder should tell the owner to look for it.
- Claim needs a NEW email; an existing Wapee account is refused (hand over manually via add-member if ever needed).
- On DEV the reset email can hit the built-in mailer rate limit (warning printed); prod uses Resend.
- Banner/expired copy is English only (like the rest of the public pages).

## Changelog
- 2026-12-24: booking chat on for demos.
- 2026-11-30: built (migration, 3 Edge Functions, public banner/expired/blocked UI, CLI, smoke step 8b, suite 56).
- 2026-12-01: premium demo website: hero photo (`hero_image` or `demos/assets/hero/<category>.jpg`, sharp → 1920 px JPEG q80, teal overlay: gradient ≥768, even 0.7 on mobile), `tagline` (hero subheadline), `highlights` (≤4 hero chips, migration `20261201100000`), `about` paragraphs split on blank line. Order hero → about → services → contact. Default hero photos not added yet (source folder missing).
- 2026-12-02: highlights now shown: `get_website` Edge Function passes hero `highlights` (was dropped by its allow-list; deployed dev+prod); chips moved to their own strip between hero and about.
