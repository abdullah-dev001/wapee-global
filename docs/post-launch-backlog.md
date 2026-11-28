# Post-launch backlog

Ideas deliberately left out of launch. Not scheduled.

- Consider a separate permission for the Team list (today `staff.view` opens both Staff and Team, so Receptionist and Staff can see all teammates' names and emails).
- Server-side validation of country codes and price decimals (needs a migration). Today only the app enforces them (B-002: ISO 3166-1 country list; B-003: ISO 4217 decimals in `MoneyInput`), so a direct API call could still store a non-ISO `country_code` / `default_country_code` or an amount with more precision than the currency has. Add CHECK constraints or RPC validation against the same ISO tables.
- Kosovo (`XK`, not an ISO 3166-1 code) is not offered as a country since B-002. Add it back as a deliberate exception only if there is demand.
- Alert when a cron Edge Function fails. `billing_reconcile` failed every night with `401 invalid_token` (prod and DEV, at least 25–27 Nov 2026) and nobody was told until a checkout broke (B-013). Watch the cron-invoked functions (`send_outbox`, `billing_reconcile`, report schedules) for non-2xx answers and dead outbox rows, and notify the founder.
