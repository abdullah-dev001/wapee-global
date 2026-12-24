-- Booking chat step 3B: tell the team when a customer leaves a message.
--
-- `chat_message` (email) and `staff_chat_message` (push) go to every active member holding
-- settings.booking, queued in the transaction that stores the message. The payload holds personal
-- data and is emptied as soon as the row is final. Chat emails have their own cap (20 per business
-- per UTC day) and neither count against nor are blocked by the per-recipient cap.

alter table public.booking_chat_settings add column email_messages boolean not null default true;
alter table public.push_preferences add column chat_message boolean not null default true;

insert into public.messaging_limits (key, value, note) values
  ('daily_chat_email', 20, 'Max chat-message alert emails per business per UTC day');

alter table public.message_outbox drop constraint message_outbox_event_check;
alter table public.message_outbox add constraint message_outbox_event_check check (event in (
  'booking_confirmed', 'pending_received', 'reminder', 'rescheduled', 'cancelled',
  'manage_link', 'review_request',
  'staff_new_booking', 'staff_pending_approval', 'staff_cancelled', 'staff_reminder',
  'report_summary', 'staff_low_stock', 'low_stock', 'form_request', 'portal_login',
  'member_added', 'chat_message', 'staff_chat_message'));

alter table public.message_outbox drop constraint message_outbox_push_shape;
alter table public.message_outbox add constraint message_outbox_push_shape check (
  (event in ('report_summary', 'low_stock', 'chat_message') and channel = 'email' and user_id is not null
     and client_id is null and appointment_id is null)
  or (event = 'member_added' and channel = 'email' and user_id is null and client_id is null
      and appointment_id is null)
  or (event not in ('report_summary', 'low_stock', 'member_added', 'chat_message')
      and (channel = 'push') = (user_id is not null)
      and (channel = 'push') = (event like 'staff\_%')
      and (channel <> 'push') = (client_id is not null)));

-- The customer's name, phone and message must not outlive the send (as for report_summary).
create or replace function public.purge_report_payload()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.event in ('report_summary', 'chat_message', 'staff_chat_message')
     and new.status in ('sent', 'dead', 'skipped', 'cancelled') then
    new.payload := '{}'::jsonb;
  end if;
  return new;
end $$;
revoke all on function public.purge_report_payload() from public, anon, authenticated;
alter table public.message_outbox drop constraint message_outbox_report_payload_only_while_open;
alter table public.message_outbox add constraint message_outbox_report_payload_only_while_open check (
  event not in ('report_summary', 'chat_message', 'staff_chat_message')
  or status in ('pending', 'sending', 'retry') or payload = '{}'::jsonb);

-- Who is told: the members who can read the messages.
create or replace function public.chat_alert_recipients(p_business_id uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct m.user_id
  from public.business_members m
  join public.member_role_assignments a on a.member_id = m.id
  join public.role_permissions rp on rp.role_id = a.role_id
  where m.business_id = p_business_id and m.status = 'active' and m.deleted_at is null
    and m.user_id is not null and rp.permission = 'settings.booking'
$$;
revoke all on function public.chat_alert_recipients(uuid) from public, anon, authenticated;

create or replace function public.enqueue_chat_alerts(p_message_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_m public.booking_chat_messages;
  v_branch uuid;
  v_email boolean;
  v_u uuid;
  v_payload jsonb;
begin
  select * into v_m from public.booking_chat_messages where id = p_message_id;
  -- A message belongs to no branch; the outbox needs one.
  select b.id into v_branch from public.branches b
  where b.business_id = v_m.business_id and b.deleted_at is null
  order by b.is_primary desc, b.created_at, b.id limit 1;
  if v_branch is null then return; end if;
  select s.email_messages into v_email from public.booking_chat_settings s where s.business_id = v_m.business_id;
  v_payload := jsonb_build_object('message_id', v_m.id, 'name', v_m.name, 'phone', v_m.phone, 'message', v_m.message);

  for v_u in select public.chat_alert_recipients(v_m.business_id) loop
    if v_email then
      insert into public.message_outbox
        (business_id, branch_id, user_id, channel, event, idempotency_key, deliver_after, payload, max_attempts)
      values
        (v_m.business_id, v_branch, v_u, 'email', 'chat_message',
         'chat_message:' || v_m.id || ':' || v_u, now(), v_payload,
         coalesce((select value from public.messaging_limits where key = 'max_attempts'), 5))
      on conflict (idempotency_key) do nothing;
    end if;
    perform public.outbox_enqueue(v_m.business_id, v_branch, 'staff_chat_message',
      'staff_chat_message:' || v_m.id || ':' || v_u, null, null, v_u, null, null, v_payload);
  end loop;
end $$;
revoke all on function public.enqueue_chat_alerts(uuid) from public, anon, authenticated;

-- Same body as 20261026100000 + chat_message.
CREATE OR REPLACE FUNCTION public.outbox_recipient(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  o record;
  v_addr text;
begin
  select ob.channel, ob.client_id, ob.business_id, ob.user_id, ob.event, ob.payload into o
  from public.message_outbox ob where ob.id = p_id;
  if o.channel is null or o.channel = 'push' then
    return jsonb_build_object('address', null, 'hash', null, 'masked', case when o.channel = 'push' then 'push' else null end);
  end if;
  if o.event in ('report_summary', 'low_stock', 'chat_message') then
    select p.email::text into v_addr
    from public.profiles p
    join public.business_members m on m.user_id = p.id and m.business_id = o.business_id
         and m.status = 'active' and m.deleted_at is null
    where p.id = o.user_id limit 1;
  elsif o.event = 'member_added' then
    select m.invited_email::text into v_addr
    from public.business_members m
    where m.id = nullif(o.payload ->> 'member_id', '')::uuid and m.business_id = o.business_id
      and m.status = 'invited' and m.deleted_at is null;
  else
    select case when o.channel = 'email' then c.email::text else c.phone_e164 end into v_addr
    from public.clients c where c.id = o.client_id and c.business_id = o.business_id and c.deleted_at is null;
  end if;
  if v_addr is null then
    return jsonb_build_object('address', null, 'hash', null, 'masked', null);
  end if;
  return jsonb_build_object(
    'address', v_addr,
    'hash', public.message_recipient_hash(v_addr),
    'masked', case when o.channel = 'email' then public.mask_email(v_addr) else public.mask_phone(v_addr) end);
end $fn$;
revoke all on function public.outbox_recipient(uuid) from public, anon, authenticated;

-- Same body as 20261026100000 + the chat staleness check and the chat email cap.
CREATE OR REPLACE FUNCTION public.outbox_guard(p_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  o public.message_outbox;
  a record;
  rr record;
  v_r jsonb;
  v_sms_on boolean;
  v_cap integer;
  v_used integer;
begin
  select * into o from public.message_outbox where id = p_id;

  if not public.business_is_active(o.business_id) then return 'business_inactive'; end if;

  -- report_summary: the recipient must STILL be an active member holding
  -- reports.view_advanced at all scope, and the plan must still have the feature.
  if o.event = 'report_summary' then
    if not public.business_has_feature(o.business_id, 'advanced_reports')
       or not public.user_holds_all_scope(o.business_id, o.user_id, 'reports.view_advanced') then
      return 'stale';
    end if;
  end if;

  -- low stock: the recipient must STILL hold inventory.adjust for the branch, the add-on must still
  -- be on and the product must still be low (a restock between queueing and sending cancels it).
  if o.event in ('low_stock', 'staff_low_stock') then
    if not public.business_has_feature(o.business_id, 'inventory')
       or not exists (select 1 from public.low_stock_recipients(o.business_id, o.branch_id) r(user_id) where r.user_id = o.user_id)
       or not exists (select 1 from public.products p
                      where p.id = nullif(o.payload ->> 'product_id', '')::uuid and p.deleted_at is null and p.is_active
                        and p.low_stock_threshold is not null and p.stock_qty <= p.low_stock_threshold) then
      return 'stale';
    end if;
  end if;

  -- form_request: the signing link must still be usable, the add-on on and the client still reachable.
  if o.event = 'form_request' then
    if not public.business_has_feature(o.business_id, 'forms_consent')
       or not exists (select 1 from public.form_requests fr
                      where fr.id = nullif(o.payload ->> 'request_id', '')::uuid
                        and fr.used_at is null and fr.revoked_at is null and fr.expires_at > now()) then
      return 'stale';
    end if;
  end if;

  -- portal_login: the link must still be usable and the portal add-on on (a sign-in email that can no
  -- longer work is never sent).
  if o.event = 'portal_login' then
    if not public.business_has_feature(o.business_id, 'client_portal')
       or not exists (select 1 from public.portal_login_tokens pt
                      where pt.id = nullif(o.payload ->> 'token_id', '')::uuid
                        and pt.used_at is null and pt.revoked_at is null and pt.expires_at > now()) then
      return 'stale';
    end if;
  end if;

  -- member_added: only while the add is still pending (not joined, cancelled or expired).
  if o.event = 'member_added' then
    if not exists (select 1 from public.business_members m
                   where m.id = nullif(o.payload ->> 'member_id', '')::uuid and m.business_id = o.business_id
                     and m.status = 'invited' and m.deleted_at is null
                     and (m.invite_expires_at is null or m.invite_expires_at > now())) then
      return 'stale';
    end if;
  end if;

  -- chat alerts: feature and chat still on (email: the toggle too), the member still allowed, and
  -- nobody has handled the message yet.
  if o.event in ('chat_message', 'staff_chat_message') then
    if not public.business_has_feature(o.business_id, 'booking_chat')
       or not exists (select 1 from public.booking_chat_settings s
                      where s.business_id = o.business_id and s.enabled
                        and (o.event = 'staff_chat_message' or s.email_messages))
       or not exists (select 1 from public.chat_alert_recipients(o.business_id) r(user_id) where r.user_id = o.user_id)
       or not exists (select 1 from public.booking_chat_messages bm
                      where bm.id = nullif(o.payload ->> 'message_id', '')::uuid
                        and bm.business_id = o.business_id and bm.status = 'new') then
      return 'stale';
    end if;
  end if;

  if o.appointment_id is not null then
    select ap.status, ap.starts_at, ap.deleted_at into a from public.appointments ap where ap.id = o.appointment_id;
    if a.status is null or a.deleted_at is not null then return 'stale'; end if;
    if o.event in ('reminder', 'staff_reminder') and (a.status <> 'confirmed' or a.starts_at <= now()) then
      return 'stale';
    end if;
    if o.event in ('booking_confirmed', 'pending_received', 'rescheduled') and a.status = 'cancelled' then
      return 'stale';
    end if;
  end if;

  if o.event = 'review_request' then
    select r.used_at, r.expires_at, r.deleted_at into rr from public.review_requests r where r.id = o.review_request_id;
    if rr.expires_at is null or rr.used_at is not null or rr.deleted_at is not null or rr.expires_at <= now() then
      return 'stale';
    end if;
  end if;

  if o.channel = 'push' then
    if not exists (select 1 from public.push_tokens t where t.user_id = o.user_id) then return 'no_token'; end if;
  else
    v_r := public.outbox_recipient(p_id);
    if v_r->>'address' is null then return 'no_recipient'; end if;
    if o.channel = 'sms' then
      select ns.sms_enabled into v_sms_on from public.notification_settings ns where ns.branch_id = o.branch_id;
      if not coalesce(v_sms_on, false) then return 'sms_disabled'; end if;
    end if;
    -- Opt-out applies to the optional events only. Transactional ones always go.
    if o.event in ('reminder', 'review_request')
       and exists (select 1 from public.message_suppressions s
                   where s.business_id = o.business_id and s.channel = o.channel
                     and s.recipient_hash = v_r->>'hash') then
      return 'suppressed';
    end if;
    if o.event = 'chat_message' then
      -- Chat alerts have their own cap per business per UTC day, not the per-recipient one.
      select value into v_cap from public.messaging_limits where key = 'daily_chat_email';
      select count(*) into v_used from public.message_outbox x
      where x.business_id = o.business_id and x.event = 'chat_message' and x.id <> o.id
        and x.status in ('sending', 'sent')
        and x.claimed_at >= (date_trunc('day', now() at time zone 'UTC') at time zone 'UTC');
      if v_used >= coalesce(v_cap, 20) then return 'daily_cap'; end if;
    else
      -- Per-recipient cap across all businesses. Chat alerts never use it up.
      select value into v_cap from public.messaging_limits where key = 'recipient_daily';
      select count(*) into v_used from public.messages m
      where m.recipient_hash = v_r->>'hash' and m.status = 'sent' and m.event <> 'chat_message'
        and m.created_at > now() - interval '24 hours';
      if v_used >= coalesce(v_cap, 5) then return 'recipient_cap'; end if;
    end if;
  end if;

  -- Per-business daily cap (UTC day), counting rows already claimed or sent today.
  select value into v_cap from public.messaging_limits where key = 'daily_' || o.channel;
  select count(*) into v_used from public.message_outbox x
  where x.business_id = o.business_id and x.channel = o.channel and x.id <> o.id
    and x.status in ('sending', 'sent')
    and x.claimed_at >= (date_trunc('day', now() at time zone 'UTC') at time zone 'UTC');
  if v_used >= coalesce(v_cap, 500) then return 'daily_cap'; end if;

  return null;
end $fn$;
revoke all on function public.outbox_guard(uuid) from public, anon, authenticated;

-- Same body as 20261009110000 + the chat_message switch.
create or replace function public.outbox_enqueue(
  p_business uuid, p_branch uuid, p_event text, p_key text,
  p_appointment uuid default null, p_client uuid default null, p_user uuid default null,
  p_review_request uuid default null, p_deliver_after timestamptz default null,
  p_payload jsonb default '{}'::jsonb, p_token text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_channel text;
  v_email text;
  v_phone text;
  v_ns record;
  v_start timestamptz;
  v_when timestamptz := coalesce(p_deliver_after, now());
  v_id uuid;
begin
  -- The business may be mid-delete (cascade): never write a row for it.
  if not exists (select 1 from public.businesses b where b.id = p_business and b.deleted_at is null) then
    return null;
  end if;

  select ns.reminders_enabled, ns.sms_enabled, ns.review_requests_enabled into v_ns
  from public.notification_settings ns where ns.branch_id = p_branch and ns.business_id = p_business;
  if v_ns.sms_enabled is null then return null; end if;

  if p_event in ('reminder', 'staff_reminder') and not v_ns.reminders_enabled then return null; end if;
  if p_event = 'review_request' and not v_ns.review_requests_enabled then return null; end if;

  if p_user is not null then
    v_channel := 'push';
    -- The user's own per-event switch (no row = everything on).
    if exists (select 1 from public.push_preferences pp
               where pp.user_id = p_user and pp.business_id = p_business
                 and not case p_event
                   when 'staff_new_booking' then pp.new_booking
                   when 'staff_pending_approval' then pp.pending_approval
                   when 'staff_cancelled' then pp.cancelled
                   when 'staff_reminder' then pp.reminder
                   when 'staff_chat_message' then pp.chat_message
                   else true end) then
      return null;
    end if;
  else
    select c.email::text, c.phone_e164 into v_email, v_phone
    from public.clients c where c.id = p_client and c.business_id = p_business and c.deleted_at is null;
    if not found then return null; end if;
    if v_email is not null and btrim(v_email) <> '' then v_channel := 'email';
    elsif v_ns.sms_enabled and v_phone is not null then v_channel := 'sms';
    else return null;
    end if;
  end if;

  -- Quiet hours: SMS reminders and review requests only.
  if v_channel = 'sms' and p_event in ('reminder', 'review_request') then
    if p_event = 'reminder' then
      select a.starts_at into v_start from public.appointments a where a.id = p_appointment;
    end if;
    v_when := public.notification_next_allowed(p_branch, v_when, v_start);
  end if;

  insert into public.message_outbox
    (business_id, branch_id, appointment_id, client_id, user_id, review_request_id,
     channel, event, idempotency_key, deliver_after, payload, sealed,
     max_attempts)
  values
    (p_business, p_branch, p_appointment, p_client, p_user, p_review_request,
     v_channel, p_event, p_key, v_when, coalesce(p_payload, '{}'::jsonb),
     case when p_token is null then null else public.outbox_seal(p_token) end,
     coalesce((select value from public.messaging_limits where key = 'max_attempts'), 5))
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  return v_id;
end $$;
revoke all on function public.outbox_enqueue(uuid, uuid, text, text, uuid, uuid, uuid, uuid, timestamptz, jsonb, text) from public, anon, authenticated;

create or replace function public.save_push_preferences(p_business uuid, p_prefs jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  k text;
begin
  if v_user is null then return jsonb_build_object('ok', false, 'code', 'not_signed_in'); end if;
  if not public.is_member(p_business) then return jsonb_build_object('ok', false, 'code', 'forbidden'); end if;
  if p_prefs is null or jsonb_typeof(p_prefs) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  for k in select jsonb_object_keys(p_prefs) loop
    if k not in ('new_booking', 'pending_approval', 'cancelled', 'reminder', 'chat_message')
       or jsonb_typeof(p_prefs -> k) <> 'boolean' then
      return jsonb_build_object('ok', false, 'code', 'invalid');
    end if;
  end loop;

  insert into public.push_preferences (user_id, business_id, new_booking, pending_approval, cancelled, reminder, chat_message)
  values (v_user, p_business,
          coalesce((p_prefs ->> 'new_booking')::boolean, true),
          coalesce((p_prefs ->> 'pending_approval')::boolean, true),
          coalesce((p_prefs ->> 'cancelled')::boolean, true),
          coalesce((p_prefs ->> 'reminder')::boolean, true),
          coalesce((p_prefs ->> 'chat_message')::boolean, true))
  on conflict (user_id, business_id) do update set
    new_booking = coalesce((p_prefs ->> 'new_booking')::boolean, push_preferences.new_booking),
    pending_approval = coalesce((p_prefs ->> 'pending_approval')::boolean, push_preferences.pending_approval),
    cancelled = coalesce((p_prefs ->> 'cancelled')::boolean, push_preferences.cancelled),
    reminder = coalesce((p_prefs ->> 'reminder')::boolean, push_preferences.reminder),
    chat_message = coalesce((p_prefs ->> 'chat_message')::boolean, push_preferences.chat_message),
    updated_at = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.save_push_preferences(uuid, jsonb) from public, anon;
grant execute on function public.save_push_preferences(uuid, jsonb) to authenticated;

-- A new argument is a new signature: drop the old one so a call with five arguments is not ambiguous.
drop function public.save_booking_chat_settings(uuid, boolean, text, text, jsonb);
create or replace function public.save_booking_chat_settings(
  p_business_id uuid,
  p_enabled boolean,
  p_greeting text,
  p_handover_phone text,
  p_faqs jsonb,
  -- Null (an app version without the toggle) keeps the stored value.
  p_email_messages boolean default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_gate jsonb;
  v_greeting text := nullif(btrim(coalesce(p_greeting, '')), '');
  v_phone text := nullif(btrim(coalesce(p_handover_phone, '')), '');
  v_faqs jsonb := coalesce(p_faqs, '[]'::jsonb);
begin
  if p_business_id is null or not public.can(p_business_id, null, 'settings.booking') then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  v_gate := public.feature_gate_error(p_business_id, 'booking_chat');
  if v_gate is not null then return v_gate; end if;

  if p_enabled is null then return jsonb_build_object('ok', false, 'code', 'invalid_input'); end if;
  if char_length(v_greeting) > 300 then
    return jsonb_build_object('ok', false, 'code', 'invalid_greeting');
  end if;
  if v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_phone');
  end if;
  if not public.booking_chat_faqs_ok(v_faqs) then
    return jsonb_build_object('ok', false, 'code', 'invalid_faqs');
  end if;

  insert into public.booking_chat_settings as s
    (business_id, enabled, greeting, handover_phone, faqs, email_messages)
  values (p_business_id, p_enabled, v_greeting, v_phone, v_faqs, coalesce(p_email_messages, true))
  on conflict (business_id) do update
    set enabled = excluded.enabled,
        greeting = excluded.greeting,
        handover_phone = excluded.handover_phone,
        faqs = excluded.faqs,
        email_messages = coalesce(p_email_messages, s.email_messages);

  return jsonb_build_object('ok', true, 'code', 'saved');
end $$;
revoke all on function public.save_booking_chat_settings(uuid, boolean, text, text, jsonb, boolean) from public, anon;
grant execute on function public.save_booking_chat_settings(uuid, boolean, text, text, jsonb, boolean) to authenticated;

-- Same body as 20261224090000 + queueing the alerts.
create or replace function public.submit_booking_chat_message(
  p_business_id uuid,
  p_name text,
  p_phone text,
  p_message text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_message text := btrim(coalesce(p_message, ''));
  v_phone text := public.normalise_phone_e164(p_phone);
  v_id uuid;
begin
  if not exists (select 1 from public.booking_chat_settings s
                 where s.business_id = p_business_id and s.enabled)
     or not public.business_has_feature(p_business_id, 'booking_chat') then
    return jsonb_build_object('ok', false, 'code', 'unavailable');
  end if;
  if char_length(v_name) not between 1 and 160 then
    return jsonb_build_object('ok', false, 'code', 'invalid_name');
  end if;
  if v_phone is null or v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_phone');
  end if;
  if char_length(v_message) not between 1 and 2000 then
    return jsonb_build_object('ok', false, 'code', 'invalid_message');
  end if;

  insert into public.booking_chat_messages (business_id, name, phone, message)
  values (p_business_id, v_name, v_phone, v_message)
  returning id into v_id;

  -- Its own sub-transaction: an alert that cannot be queued never loses the message.
  begin
    perform public.enqueue_chat_alerts(v_id);
  exception when others then
    -- The state only: the error text could carry what the customer wrote.
    raise warning 'chat alert not queued: %', sqlstate;
  end;
  return jsonb_build_object('ok', true, 'code', 'sent');
end $$;
