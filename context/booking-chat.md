# Booking chat

Status: step 2A-2 (backend, chat bubble, info cards, booking inside the chat; no AI or text box). **On DEV, not on prod.**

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

`src/features/booking-chat/`: `<BookingChat slug>` on the website page and `/<slug>/book` (not with `?embed=`).
- `api/useBookingChat.ts` (config query, leave-message mutation), `mapChatConfig.ts`, `schemas/message.schema.ts`.
- `chatState.ts`: pure log reducer. New kinds (2B AI text): add to `ChatEntry`, render in `ChatItemView`.
- Renders nothing while loading, on error or when off. Panel 380x600 (full screen below 768), stays mounted when
  closed; conversation is per page. Brand colour via `resolveWebsiteTheme` (`brand_color` in `config`,
  migration `20261224100000`).
- "Book an appointment" books inside the chat (client only, same Edge Functions as `/book`).
  - The log holds answered questions; the current step is derived from `state.booking` and drawn by
    `components/booking/BookingSteps.tsx`. Each answer keeps a snapshot for "Back".
  - Reuses booking-public steps, `useBookingPage` (only once booking starts), `useSlots` (7 days per page,
    `bookingDays.ts`, branch time zone), `useCreateBooking`.
  - `useBookingSubmit.ts`: double-tap guard, one retry for `too_fast`, one resubmit with a fresh
    start_token on `bad_request`; slot gone goes back to the day step and refills the typed form
    (`FormStep initialValues`).
- Escape (`components/ui/overlayStack.ts`): closes the newest overlay only. `useOverlayDismiss(..,
  {lockScroll:false})` for the floating panel. `PhoneCountryPicker` is registered too.

- Form errors: Confirm, Send and server field errors scroll to and focus the first invalid field
  (`hooks/useRevealField`). On native only text inputs are reached (not the dropdown).
- Brand colour in booking: `<AccentProvider value={site}>` around `BookingSteps` and the confirmation.
- Staff step: nothing is selected until the customer picks.
- Escape listens in the capture phase (works from a focused input) and swallows the matching keyup.

## Tests
`supabase/tests/57_booking_chat.sql` (44), `chatState.test.ts`, `bookingDays.test.ts`, `components/ui/overlayStack.test.ts`.

## Pending
- Steps 2B to 5 (AI, owner settings UI etc.). The add-on stays `active = false` until step 5.
- Prod: nothing applied or deployed.
- Product guide card (when the add-on goes visible).
- DEV test data: `e2e-team` has the add-on on, chat enabled, greeting, 3 FAQs, website published with
  brand colour `#7C3AED` (not committed).

## Changelog
- 2026-12-24: fixes: form errors come into view, Escape from inputs, brand colour, no preselected staff, website hours like the chat (12h in English).
- 2026-12-24: booking inside the chat (2A-2); Escape closes only the newest overlay.
- 2026-12-24: chat bubble and info cards (2A-1); `brand_color` in `config`; function redeployed to DEV.
- 2026-12-24: backend built (migration, function, suite, types).
- 2026-12-24: migration and function on DEV; suites and `config` calls verified.
