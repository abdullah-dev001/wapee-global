# Booking chat

Status: step 5A (ready for launch). **Live on prod, add-on on sale since 2026-12-26** (AI off). Release record: `docs/booking-chat-release.md`.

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

## AI answers (step 2B-1, migration `20261224110000_booking_chat_ai.sql`)
One model call per customer message, fixed JSON back; no tool loop, no slots, never books.
- Tables `booking_chat_sessions` (hashed token, `ai_messages`) and `booking_chat_turns` (`customer` | `bot`,
  max 1000). SELECT with `settings.booking`; no direct writes.
- service_role RPCs: `booking_chat_ai_begin` (enabled + feature; 300 new sessions per UTC month, 50 on trial;
  20 messages per session; advisory lock per business; never raises), `booking_chat_ai_save`.
- Limits `booking_chat_ai`: ip 15/min and 120/h, business 1500/day.
- `_shared/chatAi/`: `provider.ts` (secret `BOOKING_CHAT_AI_PROVIDER` = `gemini` | `anthropic` with
  `GEMINI_API_KEY` / `ANTHROPIC_API_KEY`, else AI off; `gemini-3.5-flash-lite` via `generateContent` /
  `claude-haiku-5-5` with thinking off and no temperature; 400 tokens, 10 s, one retry on 429/5xx),
  `prompt.ts` (codes `s1`/`t1`, schema), `guard.ts` (codes to ids, date window, 600 chars, unknown price or
  "booking confirmed" gives a neutral English line, masks phones and emails).
- Edge Function `booking_chat_ai`: `{slug, branch_id?, session_token, message, history?, booking?}` ->
  `{reply, card, service_id, staff_id, date, part, time}`; model failure = `reply: null, card: 'contact'`.
  Codes `ai_off`, `monthly_limit`, `session_limit`, `rate_limited`, `not_bookable`, `demo_expired`,
  `bad_request`, `server_error`.
- `booking` = `{service_id, staff_id, date, time}` (nullable), only while a booking is open. The prompt then
  says "NOT booked yet" and treats "change it to 4pm" as a change of these choices, never the link answer.
- Guard: a claim that a time is free or taken (EN, ES, Roman Urdu) is replaced by a fixed line in that
  language with card `book`; the details are kept. Opening hours are not claims. Prompt: hours and
  reply times are 12h; missing data is said plainly.
- Several locations and no `branch_id`: no services or staff.
- `booking_chat` `config` also returns `ai`; true shows the text box.
- Eval: `node --env-file=.env.remote-backup scripts/chat-eval.mjs` (19 questions, some with `history`
  and `booking`; DEV only, spends credit).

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

## Typed messages (step 2B-2)
- `ChatComposer` is the `ChatPanel` footer: 500 characters, 1 to 4 lines, Enter sends. `useChatAi` sends
  (`useChatAiMessage`, last 8 text turns, `sessionToken.ts` in sessionStorage, the booking's branch).
- Log: typed bubbles and their cards are flagged `typed`; "Back" never removes them. Actions `typed`,
  `aiReply`, `aiProblem`. Shapes are in `chatTypes.ts`.
- `aiPrefill.ts` (pure): `booking.wanted` holds what was named but not used yet. `useAutoAnswer` answers
  service, staff and day itself (customer bubble only, so "Back" works); `TimeStep` shows the part of the
  day, the free time or the 6 closest. Ids are checked against the booking page. "Back" clears `wanted`.
- New details during a booking rewind only as far as needed (`rewindIndex`); ignored only while the
  booking is being sent. Typed form text is kept (`FormStep onValuesChange`) and comes back with the form.
- `bookingContext` (`aiPrefill.ts`) builds the `booking` sent with a message.
- Inputs in the panel are 16px on mobile web (`MinInputFontProvider`, against iOS zoom). Inside an
  `AccentProvider`, `Input`/`PhoneInput` focus uses the brand colour (also the message form).
- `monthly_limit`, `session_limit`, `ai_off` hide the text box; `rate_limited` asks to wait; anything
  else keeps the message in the box and shows the menu (no menu during a booking).
- Not checked in a browser or on a device (keyboard handling reviewed in code only).

## Owner screens (step 3A, `src/features/booking-chat/admin/`)
- Route `/settings/booking-chat?tab=settings|messages|chats` (`settings.booking` + feature `booking_chat`);
  hub card with the new-message count.
- `logic.ts` (pure: limits, FAQ duplicates, mapping, keyset filter, optimistic list change),
  `settingsForm.schema.ts`, hooks in `api/` (every key holds the business id).
- Settings: one Save; unsaved edits ask before a tab press or leaving (`usePreventRemove`, `beforeunload`);
  the form stays mounted while another tab shows. Usage = sessions since the UTC month start, 50 on trial else 300.
- Messages: keyset 20, New / Done / All, optimistic status with rollback. Chats: keyset 20, transcript in a
  `Drawer` (reuses `ChatBubble`).
- Times use the primary branch's zone. Not checked in a browser or on a device.

## Unsaved settings (3B)
- `admin/draftStore.ts`: one in-memory draft, keyed user:business. `draftGuards.ts` clears it on sign-out and
  business switch and adds "Leave site?" only while a draft exists. Save and discard clear it.
- The settings form is mounted only on the focused screen. Leaving keeps the draft (no dialog); coming back shows
  "Your unsaved changes are back" + Discard. The dialog stays for switching tabs inside the screen.
- Prompt: an FAQ answer comes with card `none`; card `faqs` only when asked what can be asked.

## Owner alerts (3B, migration `20261224130000_booking_chat_alerts.sql`)
- `submit_booking_chat_message` queues `chat_message` (email) and `staff_chat_message` (push) for every active
  member holding `settings.booking`; a queue failure is caught and never loses the message.
- Toggle "Email me new messages" = `booking_chat_settings.email_messages` (default on, business-wide);
  `save_booking_chat_settings` has `p_email_messages` (null keeps it). Push switch: see notifications.md.

## Chat on other websites (step 4)
`<script src="https://wapee.online/chat.js" data-business="SLUG" async></script>`. The old widget
(`widget.js`, `EmbedGate`) is separate, off and unchanged.
- `booking_chat` action `launcher` {slug} -> `{enabled, business_name, brand_color}`, open CORS. chat.js calls
  `?action=launcher` (the preflight cannot see a body; that address answers nothing else). Same `booking_chat` limit.
- `public/chat.js` (no dependencies): shadow DOM button, iframe made on the first click, 400x640 or full screen
  below 768 (scroll lock, safe areas, visual viewport), 15 s fallback link. Takes over links to
  `/<slug>/book` and `[data-wapee-book]`. Optional `data-position="left"`, `data-api` (Supabase URL, testing).
  The app address is the script's own origin.
- The web build writes the Supabase URL into `dist/chat.js` (`scripts/chatScript.mjs`, strips comments and
  indentation; fails without the URL).
- postMessage (`embedMessages.ts`): `{wapee: ready|close}` out, `{wapee: open|startBooking}` in; origin and
  source checked on both sides; the site's origin comes as `?host=`.
- Route `/<slug>/embed` (`EmbeddedChat`): panel fills the page, `?start=book`, no close button outside a frame.
  `AuthGate` and `AdminAccessGate` never redirect it (`isEmbedPath`).
- `vercel.json`: only `/:slug/embed` has `frame-ancestors *` (+ noindex); `chat.js` cached 1 h.
  Any site can therefore frame the chat of any business (by design).
- Owner: Settings > "Add to your website" (`WebsiteCard`); warns while the SAVED switch is off.
- When the launcher opens the chat, the panel itself takes focus (`tabindex -1`), not the close button.
- Test page: `python3 -m http.server 5500 --directory scripts/embed-demo` with the app on 8081 against DEV.
- Not checked in a browser or on a device (chat.js run against a stubbed DOM only).

## Launch (5A, migration `20261224140000_booking_chat_release.sql`)
- Cron `booking-chat-cleanup` (daily): sessions + turns 90 days after `last_at`, messages 12 months after creation.
- GDPR export / erase include left messages by phone (gdpr.md). Chat pushes: own cap 50 per business per UTC day.
- AI off (secret `BOOKING_CHAT_AI_PROVIDER` unset): cards only, no text box; owner screen hides the Chats tab,
  the usage line and the assistant sentence. The default greeting is then "Hi! How can we help?" (`bookingChat.greetingNoAi`); an owner's greeting is unchanged. Flag: `booking_chat` `ai_status` -> `{ai}` (`useChatAiStatus`).
  AI on and monthly limit used up: notice under the usage line. Demo pages: AI off on the server.
- Selling: `addons.active` is switched on by hand (runbook). Without the add-on: hub card + `ChatLockedState`
  (price on web only, Billing button for the Owner) while it is on sale. Billing add-ons show description and
  price (`features/plans/components/AddonInfo`).

## Tests
`aiPrefill.test.ts`, `supabase/tests/57_booking_chat.sql` (108), `58_booking_chat_release.sql` (23), `admin/draftStore.test.ts`, `_shared/outbox/chatMessage.test.ts`, `_shared/chatAi/*.test.ts`, `chatState.test.ts`, `bookingDays.test.ts`, `admin/logic.test.ts`, `components/ui/overlayStack.test.ts`, `embedMessages.test.ts`,
`scripts/vercelHeaders.test.mjs`, `scripts/chatScript.test.mjs`.

## Pending
- Chat alert email on DEV is refused by Resend (`resend_403: validation_error`, a DEV sender setting).
- Native push tap does not open the Messages tab (web does), like the other alerts.
- Check step 4 in real browsers (iOS keyboard, scroll lock, blocked storage, host CSS).
- Check the owner screens (incl. locked state and Billing add-ons) at 375px and desktop.
- The neutral guard line is English only. Customer-typed names are not masked.
- Prod: nothing applied or deployed, no AI secrets.
- DEV test data: `e2e-team` has the add-on on, chat enabled, greeting, 3 FAQs, website published with
  brand colour `#7C3AED` (not committed).

## Changelog
- 2026-12-26: prod: two Polar products mapped in `billing_products`, add-on `active = true`; smoke 2c passes. Landing section on dev.
- 2026-12-24: AI-off default greeting; smoke step 0 matches the USD-only landing page.
- 2026-12-24: add-on `active = true` on DEV (by hand, not in a migration); smoke step 8a passes on DEV; suite 36 sets the flag itself.
- 2026-12-24: step 5A: retention, GDPR, push cap, AI-off behaviour, demo chat, locked state, add-on prices.
- 2026-12-24: chat on other websites (step 4): `launcher`, `chat.js`, `/<slug>/embed`, headers, owner card.
  `booking_chat` deployed to DEV.
- 2026-12-24: owner alerts by email and push (3B); unsaved settings are kept; FAQ answers without the card.
  `send_outbox` and `booking_chat_ai` deployed to DEV.
- 2026-12-24: owner screens (3A); prompt: cancel or change always uses card `contact`, function redeployed to DEV.
- 2026-12-24: AI knows a booking is in progress; typed form text survives changes; availability claims
  replaced; 12h times; brand focus and 16px inputs. Function redeployed to DEV.
- 2026-12-24: text box and smart booking (2B-2); prompt: language first, listed prices, call-back and complaint cards; confirmation time no longer wraps.
- 2026-12-24: AI answers, server only (2B-1); DEV secret `BOOKING_CHAT_AI_PROVIDER=gemini`.
- 2026-12-24: fixes: form errors come into view, Escape from inputs, brand colour, no preselected staff, website hours like the chat (12h in English).
- 2026-12-24: booking inside the chat (2A-2); Escape closes only the newest overlay.
- 2026-12-24: chat bubble and info cards (2A-1); `brand_color` in `config`; function redeployed to DEV.
- 2026-12-24: backend built (migration, function, suite, types).
- 2026-12-24: migration and function on DEV; suites and `config` calls verified.
