# Booking chat: production release

Prod ref `bvnurpuqrcwfqguxniio`. Checked 2026-12-24: prod is missing 5 migrations and the two chat functions, has all
other secrets, has no AI secret; `dev` merges into `main` without conflicts. Run from the repo root on `dev`, in order.

## Steps
0. Pre-check: `git checkout dev && git pull origin dev && npm run check:migrations` (needs Docker). Note the old web
   commit for rollback: `git fetch && git rev-parse origin/main`.
1. Backup: `npm run backup:prod` (stop if it does not print a file name and size).
   Fallback without the database password (used for this release): the linked CLI. Needs Docker (`colima start`).
   Run from a folder linked to prod; `cat supabase/.temp/project-ref` must print `bvnurpuqrcwfqguxniio`.
   ```sh
   umask 077; P=~/wapee-backups/$(date +%F)-pre-release   # never overwrite an earlier backup
   supabase db dump --linked --role-only -f $P-roles.sql
   supabase db dump --linked -f $P-schema.sql
   supabase db dump --linked --data-only --use-copy -f $P-data.sql
   ```
   Check before going on: the three files are not empty; roles and data end with `RESET ALL;`; every `COPY` block ends
   with `\.`; the data file has `auth.users` and `auth.identities` (if not, add `--schema auth -f $P-auth-data.sql`);
   row counts per table equal a read-only count on prod (`supabase db query --linked`). Then
   `chmod 600 $P-*.sql && gzip $P-*.sql`. Never commit these files.
2. Database: `cd ~/wapee-prod-cli && supabase db push --linked --dry-run` must list exactly
   `20261224090000_booking_chat`, `…100000_booking_chat_brand_color`, `…110000_booking_chat_ai`,
   `…130000_booking_chat_alerts`, `…140000_booking_chat_release`. Then `supabase db push --linked` (never `--include-seed`).
3. Functions (from the repo root):
   `supabase functions deploy booking_chat booking_chat_ai send_outbox --use-api --project-ref bvnurpuqrcwfqguxniio`
4. Secrets: set nothing. AI stays off: `supabase secrets list --project-ref bvnurpuqrcwfqguxniio | grep BOOKING_CHAT`
   must print nothing.
5. Web: `git checkout main && git pull origin main && git merge --no-ff dev -m "merge: dev into main (booking chat)"
   && git push origin main && git checkout dev`. Wait for the Vercel deployment to be green.
6. Polar (live mode): two recurring products in USD, not per seat: "Booking chat" $15 / month and $150 / year.
   Then in the prod SQL editor, with the two product ids:
   `insert into public.billing_products (polar_product_id, kind, key, interval) values
   ('<MONTHLY_ID>','addon','booking_chat','month'), ('<YEARLY_ID>','addon','booking_chat','year');`
7. Sell it (prod SQL editor): `update public.addons set active = true where key = 'booking_chat';`
   (DEV was switched on with this same statement on 2026-12-24.)
8. Smoke: `npm run smoke:prod`. Step 8a is the chat, 8b the demo chat. Then by hand: Settings > Booking chat on, open the public page on a phone.
   Existing demo pages get the chat with `npm run demo:create -- --file demos/<slug>.json --env=prod --force`.

## Between step 2 and the web deployment (old app still open)
- Nothing visible changes. The migrations only add tables, functions and a cron job; the add-on is inactive.
- The old app keeps working: it ignores the new `booking_chat` feature key, saves notification switches as before,
  and a client export simply carries one more (empty) list. Its super admin screens show a "Booking chat" row: do not
  switch it on for a business yet.
- No chat message can arrive: the chat is off for every business until an owner turns it on in the new app.
- A tab left open after step 5 keeps the old app until it is reloaded.

## Rollback, per step
- 1 Backup: nothing to undo. A restore is the last resort: it loses everything written since the backup.
- 2 Database: leave it (additive and unused while off). To silence it: `update public.addons set active = false
  where key = 'booking_chat'; update public.booking_chat_settings set enabled = false;` and, if the clean-up job
  misbehaves, `select cron.unschedule('booking-chat-cleanup');`. Any schema fix is a new migration, never a down edit.
- 3 Functions: `supabase functions delete booking_chat --project-ref bvnurpuqrcwfqguxniio` (same for
  `booking_chat_ai`). `send_outbox`: `git worktree add /private/tmp/wapee-prev <old commit>`, then in that folder
  `supabase functions deploy send_outbox --use-api --project-ref bvnurpuqrcwfqguxniio`.
- 4 Secrets: none. To turn AI off later: `supabase secrets unset BOOKING_CHAT_AI_PROVIDER --project-ref <ref>`.
- 5 Web: Vercel > Deployments > previous > "Promote to Production"; then `git revert -m 1 <merge commit>` on `main`.
- 6 Polar: `update public.billing_products set active = false where key = 'booking_chat';` and archive the products.
  Cancel and refund any subscription already sold in Polar.
- 7 Selling: `update public.addons set active = false where key = 'booking_chat';` (buyers keep what they bought).
- 8 Smoke left test data: `npm run smoke:prod -- --cleanup-only`.

## Before turning AI on (later)
Name the AI provider in the privacy page's processor table, check its data-use terms (a free tier may train on
input), then set `BOOKING_CHAT_AI_PROVIDER` and its key as function secrets.
