# Booking chat

Status: step 1 of 5 (backend only, no UI, no AI). **Not yet on DEV or prod** (see Pending).

## Data (migration `20261224090000_booking_chat.sql`)
- Add-on `booking_chat`, 1500 / 15000, `active = false` until step 5. Trial businesses already have the
  feature (every add-on is on during a trial); the chat stays off until `enabled`.
- `booking_chat_settings` (one per business): enabled, greeting (300), handover_phone (E.164), faqs (max 30 `{q,a}`).
- `booking_chat_messages`: name, phone, message, status `new` | `done`.
- RLS: SELECT with `settings.booking` (owner, manager). No direct writes.

## RPCs
- authenticated: `save_booking_chat_settings`, `set_booking_chat_message_status`.
- service_role: `get_booking_chat_public`, `submit_booking_chat_message` (never raises).
- handover_phone falls back to the website contact section's WhatsApp (published or not).

## Edge Function `booking_chat` (verify_jwt = false)
- `config`: `{enabled:false}` for unknown slug / off / no feature; else public data + `demo`.
  Expired demo answers `demo_expired`.
- `leave_message`: honeypot `company_website`; demo refused; never returns ids.
- Limits: `booking_chat` ip 60/min; `booking_chat_message` ip 10/h, business 60/day.
- Booking itself: `get_booking_page` / `get_slots` / `create_booking`, unchanged.

## Client
`booking_chat` in `FEATURE_KEYS` / `ADDON_FEATURE_KEYS`; billing screen lists active add-ons only.

## Tests
`supabase/tests/57_booking_chat.sql` (43). Suites 18, 36, 57 passed on the LOCAL database.

## Pending
- On DEV: `supabase login` (account that owns rfuovquhultjydtswtqf), `supabase db push --linked`
  (also applies any earlier unapplied migrations), `supabase functions deploy booking_chat --no-verify-jwt`,
  `SUITES="18 36 57" scripts/run-sql-suites.sh`, re-check types.
- DEV test data for `e2e-team` (add-on on, enabled, greeting, 3 FAQs) and the two `config` calls.
- Product guide card (when the add-on goes visible).

## Changelog
- 2026-12-24: backend built (migration, function, suite, types).
