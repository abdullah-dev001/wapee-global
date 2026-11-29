-- Operations alerts (B-013 follow-up, 2026-11-29): an email to the operator when billing breaks.
--
-- Incident 2026-11-28: the production Polar token was rejected (401) for days and the only trace
-- was a nightly job that still showed "succeeded". Now billing_reconcile and polar_webhook raise
-- an alert on a Polar failure (401/403, 429, 5xx, network), a webhook signature failure, a
-- missing configuration or a failed follow-up; send_outbox emails it (recipient: the
-- OPS_ALERT_EMAIL Edge secret, default the support address).
--
--   * ops_alerts          one row per (kind, UTC day): the unique key IS the "max one email per
--                         error type per day" rule; later raises the same day change nothing.
--   * ops_alert_raise     service_role; insert-or-nothing, returns true only for a new row.
--   * ops_alert_claim /
--     ops_alert_finish    service_role; the worker side, same shape as admin_alert_claim/finish.
--   * invoke_outbox_worker  the per-minute cron call also fires for a due ops alert.
--
-- Not tenant data (no business_id): an alert is about the platform. No secrets or response
-- bodies are stored, only a short kind and a short detail line built by our own code.

create table public.ops_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind ~ '^[a-z0-9_.:-]{1,80}$'),
  alert_day date not null default ((now() at time zone 'utc')::date),
  detail text check (detail is null or char_length(detail) <= 300),
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  locked_until timestamptz,
  sent_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ops_alerts_one_per_day unique (kind, alert_day)
);
comment on table public.ops_alerts is
  'Operator alert emails (billing failures). One row per kind per UTC day; service_role only.';
create index ops_alerts_due_idx on public.ops_alerts (created_at)
  where status in ('pending', 'sending');
alter table public.ops_alerts enable row level security;
revoke all on table public.ops_alerts from public, anon, authenticated;
grant select, insert, update, delete on table public.ops_alerts to service_role;

create trigger ops_alerts_set_updated_at
  before update on public.ops_alerts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Raise: true = a new alert was queued, false = already raised today (or bad input).
-- Never raises an exception: a broken alert must not break the caller's real work.
-- ---------------------------------------------------------------------------
create or replace function public.ops_alert_raise(p_kind text, p_detail text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_kind is null or p_kind !~ '^[a-z0-9_.:-]{1,80}$' then return false; end if;
  insert into public.ops_alerts (kind, detail)
  values (p_kind, nullif(left(btrim(coalesce(p_detail, '')), 300), ''))
  on conflict (kind, alert_day) do nothing
  returning id into v_id;
  return v_id is not null;
end $$;
revoke all on function public.ops_alert_raise(text, text) from public, anon, authenticated;
grant execute on function public.ops_alert_raise(text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Worker side.
-- ---------------------------------------------------------------------------
create or replace function public.ops_alert_claim(p_limit integer default 10)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_rows jsonb;
begin
  -- Older than a day: tomorrow's raise queues a fresh one if the problem is still there.
  update public.ops_alerts set status = 'failed', last_error = 'expired', locked_until = null
  where status in ('pending', 'sending') and created_at < now() - interval '1 day';

  with c as (
    select a.id from public.ops_alerts a
    where a.status = 'pending' or (a.status = 'sending' and a.locked_until < now())
    order by a.created_at
    limit least(greatest(coalesce(p_limit, 10), 1), 50)
    for update skip locked
  ), u as (
    update public.ops_alerts a
    set status = 'sending', attempts = a.attempts + 1, locked_until = now() + interval '2 minutes'
    from c where a.id = c.id
    returning a.id, a.kind, a.detail, a.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', u.id, 'kind', u.kind, 'detail', u.detail, 'at', u.created_at)
         order by u.created_at), '[]'::jsonb)
    into v_rows
  from u;
  return v_rows;
end $$;
revoke all on function public.ops_alert_claim(integer) from public, anon, authenticated;
grant execute on function public.ops_alert_claim(integer) to service_role;

create or replace function public.ops_alert_finish(p_id uuid, p_ok boolean, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.ops_alerts
  set status = case when p_ok then 'sent' when attempts >= 5 then 'failed' else 'pending' end,
      sent_at = case when p_ok then now() else sent_at end,
      last_error = case when p_ok then null else left(coalesce(p_error, 'error'), 300) end,
      locked_until = null
  where id = p_id and status = 'sending';
end $$;
revoke all on function public.ops_alert_finish(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.ops_alert_finish(uuid, boolean, text) to service_role;

-- The per-minute cron call also fires for a due ops alert (same body as 20261026130000 + ops).
create or replace function public.invoke_outbox_worker()
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_url text := public.internal_secret('outbox_worker_url');
  v_token text := public.internal_secret('outbox_worker_token');
begin
  if v_url is null or v_token is null then return null; end if;
  if not exists (select 1 from public.message_outbox
                 where (status in ('pending', 'retry') and deliver_after <= now())
                    or (status = 'sending' and locked_until < now()))
     and not exists (select 1 from public.admin_signin_alerts
                     where status = 'pending' or (status = 'sending' and locked_until < now()))
     and not exists (select 1 from public.ops_alerts
                     where status = 'pending' or (status = 'sending' and locked_until < now())) then
    return null;
  end if;
  return net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-token', v_token),
    timeout_milliseconds := 20000);
end $$;
revoke all on function public.invoke_outbox_worker() from public, anon, authenticated;
