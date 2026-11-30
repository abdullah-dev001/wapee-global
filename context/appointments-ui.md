# Dashboard appointments — UI
Status: done (Phase 4 part B1, fixed in B2; reschedule + answers 2026-10-16; WhatsApp click-to-send 2026-11-30) · Phase: 4 · Last updated: 2026-11-30

The Today screen (`context/today.md`) reuses this file's hooks/components
directly: `useCalendarAppointments`, `useLiveRefetchInterval`,
`AppointmentDetailDrawer`, `StatusBadge`, `Avatar`. The one addition made
FOR Today, `calendarAppointmentToRow()` (exported from `useAppointments.ts`),
is also now used by `DayView` instead of its own private copy.

## What it does
The Calendar screen (Day/Week/List) and the appointment create/detail
drawers — everything the dashboard's RPC surface (`context/appointments.md`)
is called from. Reads/writes go through that RPC surface only; this file
documents the UI layer on top of it.

## Business rules
- **No drag-and-drop** (doc §6.3 — deliberate, do not add).
- **UI hiding is never the boundary** (CLAUDE.md §7): every action button is
  filtered by `usePermission()` AND the RPC re-checks itself. **`reopen`'s
  button calls `is_owner_or_manager(business_id, branch_id)` directly**
  (fixed 2026-10-05 — a new tiny RPC, the SAME function `reopen_appointment`
  now calls internally instead of its own inline role query, so the two can
  never drift apart; see `context/appointments.md`). The previous
  `usePermission('staff.manage')` stand-in was correct only by coincidence
  (that permission happens to be held by exactly Owner+Manager) and is gone.
- **Day/Week shading uses per-staff working hours, breaks and time off**
  (fixed 2026-10-05, `useDayShading` + the pure `buildDayShading` —
  `src/features/appointments/dayShading.ts`, 9 tests), falling back to
  branch hours only for a staff member with no individual hours configured
  for that weekday. Previously every column showed identical branch-only
  shading regardless of who was actually available.
- **Own-scope staff see one locked column, no switcher.** Decided by
  `calendar.view_all_staff`: holders get the staff switcher (mobile) /
  every column (tablet/desktop); non-holders (Staff) are locked to their own
  column via `useMyStaffProfile` (mirrors `my_staff_profile_id()`, the same
  RPC the backend uses to FORCE their `staff_id` — this is UI-only, the RPC
  enforces the real rule either way).
- **Week view is a 7-day strip + the Day grid**, not a full staff×day
  matrix (asked the user, 2026-10-05: much simpler, still literally "one
  column per staff" per doc §6.3, far less horizontal-scroll burden on
  mobile).
- **Closing a dirty create form confirms first**, on the close button, the
  scrim tap AND Android hardware back (`Drawer`'s existing
  `useOverlayDismiss` routes all three through one `onClose` callback — no
  new back-handling needed, just a dirty check before deciding what
  `onClose` does).
- **Reschedule (2026-10-16)** = drawer button -> `RescheduleForm` inside the same drawer (close / scrim / Escape / Android back leave the form first, then the drawer). Shown only for `pending`/`confirmed` and `rescheduleScope()`: Branch/All scope of `appointments.edit` at that branch = any appointment + staff picker (`eligibleStaff`: active, at the branch, does the service, as `update_appointment` requires); Own scope = only the caller's own appointment, no staff picker. Values are branch-timezone date + minute (`initialRescheduleValues`); only changed fields are sent (`rescheduleInput`, Save disabled when nothing changed). The RPC owns every rule (collision with its own row excluded, buffer, scope, `not_editable`). On success the drawer closes (its row prop holds the old time). The customer gets the existing "rescheduled" email from the appointments trigger when the TIME changes; a staff-only move sends the customer nothing (owner decision 2026-10-16).
- **Booking-form answers (2026-10-16)** show in the drawer (`AppointmentAnswersSection`) and on the client profile (`clients.md`). Labels / type / order come from the answer row's OWN `form_version_id` snapshot, never live `custom_fields`. Visibility is RLS only: Own/Branch/All like the appointment, sensitive only with `clients.view_sensitive` (suite 43, proven live).
- **Errors never show raw server text**: every read/write error goes through `appointmentErrorKey()` (RPC `{ok:false,code}` -> `appointments.errors.<code>`, SQLSTATE 42501 -> forbidden, 23P01 -> slot_unavailable, else unknown). The api layer rethrows the original Postgrest error (keeps `.code`) instead of `new Error(message)`.
- **WhatsApp click-to-send (2026-11-30, closes KG-02)**: drawer button "Send WhatsApp message" opens 3 options (confirmation / reminder / manage link), each = open `https://wa.me/<digits>?text=...` or copy the same text. No WhatsApp API. Hidden without `clients.view_contact` and for cancelled / completed / no-show; "confirmation" only for `confirmed` (not `pending`). Number = client phone through `normaliseWhatsappNumber` (digits only; no country code -> the appointment's BRANCH dial code, trunk 0 dropped). No phone -> options disabled with "Add a phone number to this client". Text: English, date/time in the branch timezone (`formatMessageDateTime`, "Wed 3 Dec, 5:00 PM"), no "with <staff>" when unassigned. The manage link comes from the existing `resend_manage_link` Edge Function (server checks `appointments.edit`, audits `appointment.manage_link_resent`), made ONCE when the options open (so later wa.me/clipboard calls stay inside the click; browsers block them after an await). **Making it revokes the previous link** (the one in the confirmation email). Without `appointments.edit` the manage-link option is hidden and the other two have no link; if making it fails, a toast shows and the other two send without the link. No extra activity log (the RPC's audit row covers it).
- **Out-of-hours is a warning, never a block** (doc §6.2: staff can book
  outside hours in the dashboard) — shown in the create form by comparing
  the chosen slot to `useStaffSchedule`/`useBranchSchedule`, purely
  advisory; the RPC enforces nothing based on it.

## Files
| Path | Purpose |
|---|---|
| app/(app)/calendar.tsx | route: `RouteGuard` + `CalendarScreen` |
| src/features/appointments/api/useAppointments.ts | all 8 RPCs wrapped: `list_appointments` (`useInfiniteQuery`, keyset), `get_calendar_appointments`, create/update/cancel/no_show/complete/approve/reopen mutations, `appointmentKeys` |
| src/lib/query/useLiveRefetchInterval.ts | 30 s refetch interval while the screen is focused (replaces the removed Realtime hook) |
| src/features/appointments/api/useMyStaffProfile.ts | wraps `my_staff_profile_id()` for the UI's own-column lock |
| src/features/appointments/api/useClientSearch.ts | minimal client search (name/phone) for the create form — gated the same as `clients_select` RLS, not a Clients feature |
| src/features/appointments/api/usePendingApprovalCount.ts | count of `status='pending'` rows for the approval badge |
| src/features/appointments/api/useIsOwnerOrManager.ts | (2026-10-05) wraps `is_owner_or_manager()` — the Reopen button's real check, not a permission stand-in |
| src/features/appointments/api/useDayShading.ts | (2026-10-05) per-staff working hours/breaks/time off for the Day/Week grid — one round trip for every staff member at the branch |
| src/features/appointments/dayShading.ts | (2026-10-05) pure `buildDayShading` the hook above calls — time-off instant-range clamping, 9 tests |
| src/features/appointments/types.ts | `AppointmentRow`, `AppointmentRpcError`, error codes |
| src/features/appointments/statusActions.ts | pure status→action mapping mirroring `appointment_status_transitions` (21 tests) |
| src/features/appointments/timeGrid.ts | pure time-grid maths: minute↔px, overlap column layout (sweep line), now-line minute (15 tests) |
| src/features/appointments/schemas/createAppointment.schemas.ts | zod schema for the create/walk-in form |
| src/features/appointments/components/CalendarScreen.tsx | Day/Week/List tabs (+ list filters) in URL params; create Drawer with unsaved-changes confirm; detail Drawer |
| src/features/appointments/components/DayView.tsx | one `StaffColumnsGrid` for one date |
| src/features/appointments/components/WeekView.tsx | 7-day strip + `DayView` |
| src/features/appointments/components/CreateAppointmentForm.tsx | client search/new, service, staff, date/time, notes, walk-in toggle, out-of-hours warning |
| src/features/appointments/components/AppointmentDetailDrawer.tsx | fields, `StatusBadge`, status+permission-filtered actions, confirm dialogs, Reschedule button, booking answers |
| src/features/appointments/components/RescheduleForm.tsx | (2026-10-16) move time and/or staff via `useUpdateAppointment` |
| src/features/appointments/reschedule.ts | (2026-10-16) pure: `rescheduleScope`, `canShowReschedule`, `initialRescheduleValues`, `rescheduleInput`, `eligibleStaff` (tests incl. DST) |
| src/features/appointments/useOutOfHoursWarning.ts | (2026-10-16) advisory out-of-hours check, shared by the create and reschedule forms (moved out of `CreateAppointmentForm`) |
| src/features/appointments/appointmentErrorKey.ts | (2026-10-16) error -> i18n key mapper |
| src/features/appointments/answers.ts | (2026-10-16) pure: join answers to their own form-version snapshot, order, yes/no |
| src/features/appointments/api/useAppointmentAnswers.ts | (2026-10-16) `useAppointmentAnswers` (one appointment) + `useClientAnswers` (client profile, 20 visits/page, keyset on `starts_at desc, id desc`, `!inner` join) |
| src/features/appointments/components/AppointmentAnswersSection.tsx, BookingAnswersList.tsx | (2026-10-16) drawer section + shared question/answer list (lock + "Sensitive") |
| src/features/appointments/whatsapp.ts | (2026-11-30) pure: `normaliseWhatsappNumber`, `whatsappSendUrl`, `whatsappKindsFor`, `buildWhatsappMessage` (tests: UAE/PK/+/00/brackets/invalid, Dubai vs London time, unassigned staff, several services) |
| src/features/appointments/components/AppointmentWhatsappAction.tsx | (2026-11-30) the drawer's WhatsApp options |
| src/features/appointments/api/useResendManageLink.ts | (2026-11-30) mutation calling the `resend_manage_link` Edge Function |
| src/features/appointments/components/DetailRow.tsx, src/features/appointments/actionKeys.ts | (2026-10-16) split out of the drawer to keep it under 300 lines |
| src/features/appointments/components/AppointmentListView.tsx | `FlatList` + keyset `onEndReached`, pull-to-refresh |
| src/features/appointments/components/AppointmentListFilterBar.tsx | status/staff/service `Select`s + `SearchInput` |
| src/features/appointments/components/DateNavButton.tsx | icon-only prev/next button — see Known limits |
| src/components/shared/scheduler/StaffDayColumn.tsx, HourRuler.tsx, StaffColumnsGrid.tsx | new shared scheduler: hour ruler + N staff columns, shaded hours, current-time line, blocks laid out by `timeGrid.ts` |
| src/components/shared/StatusBadge.tsx, Avatar.tsx | new shared composites |
| src/lib/time/index.ts | **implemented** this session (was skeleton): `zonedToUtc`/`utcToZoned`/`dayRangeUtc` (DST-safe, date-fns-tz), `formatDate`/`formatTime`/`formatDateTime`, `formatRelative`, `nowUtc`, `addMinutesUtc`, `getDeviceTimeZone`, `isValidTimeZone` |

## Data & caching
`appointmentKeys` (`createQueryKeys('appointments')`), scoped by business +
branch. `list_appointments`/`get_calendar_appointments` use
`staleTimes.live`/`liveShort`. No Realtime (removed 2026-10-09): Today, the Day/Week grid and the list tab pass `{ live: true }` and refetch every 30 s while focused and visible (`useLiveRefetchInterval`); the Calendar header has a Refresh button. `usePendingApprovalCount`
has its own key, `liveShort`. `useDayShading` (per-staff hours/breaks/time
off, see Business rules) is `staleTimes.static`. Mutations invalidate the
whole appointments scope (no precise per-row `setQueryData` — acceptable
since refetching keeps the data fresh).

On sign-out and business switch `queryClient.clear()` empties the cache, so nothing from the previous business can show. There are no subscriptions to tear down.

## Permissions & gating
`appointments.view`/`.create`/`.edit`/`.cancel`/`.approve` via
`usePermission()`. `calendar.view_all_staff` gates the staff switcher/extra
columns. **`reopen`'s button uses `is_owner_or_manager()` directly** (fixed
2026-10-05 — see Business rules), the SAME function `reopen_appointment`
calls internally, not a permission stand-in. Pending-approval badge:
`appointments.approve` only.

## UI
`/calendar`: Day / Week / List tabs, state in URL params on web
(`useLocalSearchParams`/`setParams`). "+ New appointment" (gated on
`appointments.create`) and tap-an-empty-slot both open the create `Drawer`,
pre-filled when opened from a slot. Tap an appointment opens
`AppointmentDetailDrawer`. Pending-approval count shows as a tab badge
(mobile, `BottomTabBar`) and a header chip (tablet/desktop, `Header`) — both
built this session, see `_foundation.md`.

**Day**: `StaffColumnsGrid` — hour ruler + one `StaffDayColumn` per staff,
shaded closed hours, current-time line (today only), overlap-aware block
layout. Mobile: one column + a staff `Select` (hidden for Own-scope). Tablet/
desktop: every visible column, horizontal scroll if they overflow.

**Week**: a locale-aware 7-day strip above the same Day grid for the
selected day.

**List**: filter bar (status/staff/service/search) above a paginated
`FlatList` (pull-to-refresh, skeleton/empty/error states).

## i18n
Namespace `common`, group `appointments.*` (`appointments.reschedule.*`, `appointments.answers.*` added 2026-10-16).

## Known limits / TODO
- **Click-tested on the iOS simulator (2026-10-05, Phase 4 part B2
  session)**: launched the installed dev build against a fresh Metro
  bundle, signed in as a real Owner. Confirmed by screenshot: Today
  (counts, empty state), Calendar Day view (Day/Week/List tabs, date nav,
  per-staff shaded closed hours visible, "New appointment" button). Found
  and fixed two REAL bugs this surfaced (see Traps in `_handoff.md`): (1)
  `useAppointmentsRealtime` subscribed to a channel named only by
  `businessId`, so Today and Calendar (both always mounted under the Tabs
  navigator) collided on the SAME channel name and the second `.on()` call
  threw, blanking the screen — fixed with a per-mount sequence number in
  the channel name. (2) Could not tap through to a client's profile screen
  — automated taps (AppleScript `click at`, then a compiled CGEvent tap
  tool) did not register on the correct element, the same class of
  simulator-interaction limitation documented in `booking-manage.md` from
  an earlier session. Click through creating/editing an appointment and
  the reschedule/cancel flows yourself.
- **`DateNavButton` is a third private copy** of the icon-only button shape
  `Header.tsx` and `DayHoursRow.tsx` already have. Unifying all three into
  `ui/` is a reasonable follow-up, not done here (would touch existing
  files, out of scope).
- **Mutations invalidate the whole scope**, not precise per-row
  `setQueryData` — fine given Realtime already re-invalidates.

## Changelog

- 2026-12-01: Day view hours follow the location's opening hours for that day (plus staff hours and any booking outside them) via `gridHoursForDay` (timeGrid.ts, unit-tested); default 7-21 only with no hours and no bookings; can run to 24:00. Mobile date heading uses the new `compact` date style ("Wed, Dec 2").

- 2026-11-30: WhatsApp click-to-send in the drawer (see Business rules), closes KG-02. No migration. Smoke step 4b (UAE number, all 3 options, re-issued link opens the booking; step 6 then uses that link). Screenshots 375/1440 from the smoke run. Android: reviewed in code, not run.
- 2026-11-28: B-012 fix. (1) `ReviewLinkDialogHost` mounts its Dialog only while a link is shown: on web every RN-Web Modal creates its portal on `document.body` at MOUNT, all at z-index 9999, so the host (mounted at app start) sat under any drawer opened later and the drawer backdrop took the Done click (regression test `reviews/reviewLinkLayering.test.ts`). (2) The drawer shows the status an action produced (`statusAfterAction`, unit-tested) instead of the screen's snapshot row, until it closes. **Rule for new global dialogs: mount them only while open.** Smoke step 7 checks both.
- 2026-10-18: F11 fix (QA run): `actionTimeGate` (statusActions.ts, unit-tested): "Mark no-show" is not offered before the start (drawer and Today quick actions); "Mark completed" before the start shows `appointments.confirm.completeEarlyMessage`. New error key `appointments.errors.not_started`.
- 2026-10-16: Reschedule from the detail drawer (time and/or staff, same service; `update_appointment`), booking-form answers in the drawer, and `appointmentErrorKey` on every Calendar/Today/list/create/drawer error (no raw server text). Live on dev: 17 HTTP checks as real Owner/Staff sessions + a UI save at 375 (out-of-hours warning, toast, stored 20:00 London, one `rescheduled` outbox row); screenshots 375/1440 of drawer, form, client answers. Suite 12 171/171 (+18). Android: reviewed in code, not run.
- 2026-10-20: Appointment popup (Calendar + Today share it) shows the client's phone/email with Call / WhatsApp / Email / Copy and a View client link (`AppointmentClientContact`). Data = `clients_v` via `useClient` (DB blanks it without `clients.view_contact` and returns no row for clients outside the viewer's scope; the calendar query carries no contact data). No access -> name only; allowed but empty -> "No phone/email on file". Link builders + display in `features/clients/contactLinks.ts`.
- 2026-10-20: FIX hour labels drifted up 8px per hour (`marginTop:-8` on 64px rows = 56px pitch), so 12:00 cards sat near the 1 PM label; labels now absolute from `minuteToOffsetPx`. Cards: 96px/hour, min height 28, compact (1 line) / standard / full (service) by height, hour lines drawn, `minuteOfDayFromTime` uses h23. Branch timezone was already used.
- 2026-10-07: Phase 10B: the detail drawer shows Forms (pending / signed per attached template, sign here, send link) and Files and photos for that visit while the add-ons are on.
- 2026-10-07: Phase 10A: the detail drawer has a Package sessions block (`AppointmentPackageSection`: use a session, Undo within 10 min, Reverse with a reason) while the add-on is on; Today and the tablet/desktop header show the `LowStockBadge`.
- 2026-10-07 (Phase 7B): "Mark completed" (Today and the detail drawer) now shows the customer's review link in a dialog (`ReviewLinkDialogHost`); the drawer's completed state offers "Get review link again". See [website-reviews-widget.md](website-reviews-widget.md).
- 2026-10-05 (UI polish): layout fixes, no behaviour change. The dead
  vertical gap under the Day/Week/List tabs came from `PageContainer`'s
  unconditional `flex: 1` splitting the screen with the `flex: 1` body
  beside it (fixed in the shared component — see `_foundation.md`). The day
  grid now fills the phone width (`StaffColumnsGrid` `fillWidth`, and the
  horizontal `ScrollView` is skipped on mobile) instead of stopping at a
  fixed 220px column. `DayView` gained `hideDateNav`: `WeekView` embeds
  `DayView` under its own week strip and was showing two date navigators
  stacked. The full date label now shrinks (`numberOfLines` + `flexShrink`)
  instead of pushing the next/Today buttons off a 320px screen. `DayView`,
  `WeekView` and `AppointmentListFilterBar` use `usePagePadding()` instead
  of a hard-coded 24, so they line up with the title on mobile.
- 2026-10-05 (Phase 4 part B2): Extracted `calendarAppointmentToRow()` out
  of `DayView` (was a private helper) into `useAppointments.ts`, exported,
  so the new Today screen (`context/today.md`) can reuse the SAME
  `CalendarAppointment -> AppointmentRow` padding instead of a second
  inline copy.
- 2026-10-05 (B1 fixes, same day): (1) Reopen button now calls the real
  `is_owner_or_manager()` RPC instead of the `staff.manage` permission
  stand-in — see `context/appointments.md` for the new function and the
  `reopen_appointment` refactor. (2) Day/Week shading now reads per-staff
  working hours, breaks and time off (`useDayShading`/`buildDayShading`),
  not branch hours only. (3) Confirmed, not fixed: the Realtime subscription
  already tears down on logout (via the unmount that follows
  `AuthGate`'s redirect in the same render as `queryClient.clear()`) and on
  branch switch (the effect's own dependency array) — see Data & caching.
  148 SQL assertions (was 141; 7 new for `is_owner_or_manager`), 9 new unit
  tests (250 total).
- 2026-10-05: Built. Calendar screen (Day/Week/List), create and detail
  drawers, the new shared scheduler, `StatusBadge`/`Avatar`, the app's first
  Realtime subscription, pending-approval badges (tab + header), and
  `lib/time`'s DST-sensitive helpers (were skeletons). Pre-check confirmed
  (no fix needed): the dashboard resource_id bug from the earlier closure
  round was specific to the dashboard RPCs and does not affect
  `create_booking`/`reschedule_booking` (public path), which already assert
  the stored column in `08_create_booking.sql`/`11_guest_manage_link.sql`.
  35 new unit tests (241 total).
- 2026-10-06 (Phase 5B): the detail drawer shows `AppointmentInvoiceButton` for COMPLETED appointments (link read via `useAppointmentInvoices`, since the calendar RPC has no `invoice_id`). See [invoices.md](invoices.md).
