-- Booking chat step 5A: ready for launch.
--   1. Retention: chat sessions (with their turns) 90 days after the last message, left messages
--      12 months after creation. Daily cron, in batches, safe to run again.
--   2. GDPR client export / erase include the messages left from the client's phone number.
--   3. Chat pushes have their own cap (50 per business per UTC day) outside the shared push cap.
-- The add-on row is NOT activated here: see docs/booking-chat-release.md.

-- ---------------------------------------------------------------------------
-- 1. Retention
-- ---------------------------------------------------------------------------
create index booking_chat_sessions_last_at_idx on public.booking_chat_sessions (last_at);
create index booking_chat_messages_created_idx on public.booking_chat_messages (created_at);

create or replace function public.cleanup_booking_chat(p_batch integer default 1000)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_batch integer := greatest(coalesce(p_batch, 1000), 1);
  v_n integer;
  v_sessions integer := 0;
  v_messages integer := 0;
begin
  loop
    delete from public.booking_chat_sessions s
    where s.id in (select x.id from public.booking_chat_sessions x
                   where x.last_at < now() - interval '90 days' limit v_batch);
    get diagnostics v_n = row_count;
    v_sessions := v_sessions + v_n;
    exit when v_n < v_batch;
  end loop;
  loop
    delete from public.booking_chat_messages m
    where m.id in (select x.id from public.booking_chat_messages x
                   where x.created_at < now() - interval '12 months' limit v_batch);
    get diagnostics v_n = row_count;
    v_messages := v_messages + v_n;
    exit when v_n < v_batch;
  end loop;
  return jsonb_build_object('sessions', v_sessions, 'messages', v_messages);
end $$;
revoke all on function public.cleanup_booking_chat(integer) from public, anon, authenticated;
grant execute on function public.cleanup_booking_chat(integer) to service_role;

-- cron.schedule with a name replaces the job of that name.
select cron.schedule('booking-chat-cleanup', '37 3 * * *', $$select public.cleanup_booking_chat()$$);

-- ---------------------------------------------------------------------------
-- 2. GDPR: same bodies as 20261016100000 + the chat messages
-- ---------------------------------------------------------------------------
create or replace function public.gdpr_export_client(p_client_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_c public.clients;
  v_sensitive boolean;
  v_email text;
  v_appts uuid[];
  v_out jsonb;
begin
  if (select auth.uid()) is null then return jsonb_build_object('ok', false, 'code', 'forbidden'); end if;
  select * into v_c from public.clients c where c.id = p_client_id;
  if v_c.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if not ((public.can(v_c.business_id, null, 'clients.export')
           and public.client_access(v_c.business_id, v_c.id, 'clients.export'))
          or public.gdpr_allowed(v_c.business_id, 'clients.export')) then
    -- the same answer for "no such client" and "not yours": no enumeration
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  v_sensitive := public.can(v_c.business_id, null, 'clients.view_sensitive');
  v_email := case when v_c.email is null then null else lower(v_c.email::text) end;
  select coalesce(array_agg(a.id), '{}') into v_appts from public.appointments a where a.client_id = v_c.id;

  v_out := jsonb_build_object(
    'ok', true,
    'format_version', 1,
    'exported_at', now(),
    'business_id', v_c.business_id,
    'client', jsonb_build_object(
      'id', v_c.id, 'full_name', v_c.full_name, 'phone', v_c.phone_e164, 'email', v_c.email::text,
      'notes', v_c.notes, 'source', v_c.source, 'first_branch_id', v_c.first_branch_id,
      'created_at', v_c.created_at, 'archived_at', v_c.deleted_at, 'erased_at', v_c.erased_at),
    'photo_consent', (select to_jsonb(cc) - 'business_id' - 'recorded_by' from public.client_consents cc where cc.client_id = v_c.id),
    'appointments', coalesce((select jsonb_agg(to_jsonb(a) - 'business_id' - 'created_by' order by a.starts_at) from public.appointments a where a.client_id = v_c.id), '[]'::jsonb),
    'appointment_answers', coalesce((
      select jsonb_agg(jsonb_build_object('appointment_id', v.appointment_id, 'custom_field_id', v.custom_field_id,
               'form_version_id', v.form_version_id, 'is_sensitive', v.is_sensitive,
               'value', case when v.is_sensitive and not v_sensitive then null else v.value end,
               'redacted', v.is_sensitive and not v_sensitive, 'created_at', v.created_at))
      from public.appointment_field_values v where v.appointment_id = any (v_appts)), '[]'::jsonb),
    'invoices', coalesce((
      select jsonb_agg((to_jsonb(i) - 'business_id' - 'issued_by' - 'created_by') || jsonb_build_object(
        'items', coalesce((select jsonb_agg(to_jsonb(it) - 'business_id' - 'branch_id' order by it.sort_order) from public.invoice_items it where it.invoice_id = i.id), '[]'::jsonb),
        'payments', coalesce((select jsonb_agg(to_jsonb(p) - 'business_id' - 'branch_id' - 'created_by' order by p.created_at) from public.invoice_payments p where p.invoice_id = i.id), '[]'::jsonb),
        'credit_notes', coalesce((select jsonb_agg(to_jsonb(n) - 'business_id' - 'branch_id' - 'created_by' order by n.created_at) from public.credit_notes n where n.invoice_id = i.id), '[]'::jsonb))
        order by i.created_at)
      from public.invoices i where i.client_id = v_c.id), '[]'::jsonb),
    'packages', coalesce((
      select jsonb_agg((to_jsonb(cp) - 'business_id' - 'created_by') || jsonb_build_object(
        'usages', coalesce((select jsonb_agg(to_jsonb(u) - 'business_id' - 'created_by' order by u.created_at) from public.session_usages u where u.client_package_id = cp.id), '[]'::jsonb))
        order by cp.sold_at)
      from public.client_packages cp where cp.client_id = v_c.id), '[]'::jsonb),
    -- Metadata only: the storage path is never exported (the bytes are fetched with a signed URL).
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'category', f.category, 'name', f.original_name,
               'mime_type', f.mime_type, 'size_bytes', f.size_bytes, 'appointment_id', f.appointment_id,
               'created_at', f.created_at, 'deleted_at', f.deleted_at) order by f.created_at)
      from public.files f where f.client_id = v_c.id), '[]'::jsonb),
    'signed_forms', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'template_version_id', s.template_version_id,
               'answers', s.answers, 'signer_name', s.signer_name, 'signature_strokes', s.signature, 'signed_via', s.signed_via,
               'signed_at', s.signed_at, 'appointment_id', s.appointment_id,
               'voided', exists (select 1 from public.signed_consent_voids x where x.signed_consent_id = s.id)) order by s.signed_at)
      from public.signed_consents s where s.client_id = v_c.id), '[]'::jsonb),
    'form_requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'created_at', r.created_at, 'expires_at', r.expires_at,
               'used_at', r.used_at, 'revoked_at', r.revoked_at) order by r.created_at)
      from public.form_requests r where r.client_id = v_c.id), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('id', rv.id, 'appointment_id', rv.appointment_id, 'rating', rv.rating,
               'comment', rv.comment, 'reviewer_first_name', rv.reviewer_first_name, 'owner_reply', rv.owner_reply,
               'status', rv.status, 'created_at', rv.created_at) order by rv.created_at)
      from public.reviews rv where rv.client_id = v_c.id or rv.appointment_id = any (v_appts)), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'channel', m.channel, 'event', m.event, 'status', m.status,
               'recipient', m.recipient_masked, 'appointment_id', m.appointment_id, 'created_at', m.created_at) order by m.created_at)
      from public.messages m where m.appointment_id = any (v_appts)), '[]'::jsonb),
    -- Messages left in the booking chat from this client's number. Chat sessions hold no phone number
    -- (it is masked before a typed message is stored), so they cannot be matched to a person.
    'chat_messages', coalesce((select jsonb_agg(jsonb_build_object('id', bm.id, 'name', bm.name, 'phone', bm.phone,
               'message', bm.message, 'status', bm.status, 'created_at', bm.created_at) order by bm.created_at)
      from public.booking_chat_messages bm
      where bm.business_id = v_c.business_id and v_c.erased_at is null and bm.phone = v_c.phone_e164), '[]'::jsonb),
    'portal', case when v_email is null then jsonb_build_object('email', null, 'sessions', '[]'::jsonb, 'sign_in_links', '[]'::jsonb, 'requests', '[]'::jsonb)
      else jsonb_build_object(
        'email', v_email,
        'sessions', coalesce((select jsonb_agg(jsonb_build_object('created_at', s.created_at, 'last_seen_at', s.last_seen_at, 'expires_at', s.expires_at, 'revoked_at', s.revoked_at) order by s.created_at)
                              from public.portal_sessions s where s.business_id = v_c.business_id and s.email = v_email), '[]'::jsonb),
        'sign_in_links', coalesce((select jsonb_agg(jsonb_build_object('created_at', t.created_at, 'expires_at', t.expires_at, 'used_at', t.used_at, 'revoked_at', t.revoked_at) order by t.created_at)
                                   from public.portal_login_tokens t where t.business_id = v_c.business_id and t.email = v_email), '[]'::jsonb),
        'requests', coalesce((select jsonb_agg(jsonb_build_object('kind', d.kind, 'status', d.status, 'created_at', d.created_at, 'resolved_at', d.resolved_at) order by d.created_at)
                              from public.data_requests d where d.business_id = v_c.business_id and d.requester_email = v_email), '[]'::jsonb))
      end);

  perform public.write_audit_log(v_c.business_id, 'client.exported', 'client', v_c.id::text, null,
    jsonb_build_object('appointments', cardinality(v_appts), 'sensitive_included', v_sensitive));
  return v_out;
end;
$$;
revoke all on function public.gdpr_export_client(uuid) from public, anon;
grant execute on function public.gdpr_export_client(uuid) to authenticated;

create or replace function public.gdpr_erase_client(p_client_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_c public.clients;
  v_email text;
  v_first boolean;
  v_appts uuid[];
  v_n_appt int := 0; v_n_ans int := 0; v_n_inv int := 0; v_n_sig int := 0; v_n_rev int := 0;
  v_n_msg int := 0; v_n_out int := 0; v_n_portal int := 0; v_n_files int := 0; v_n_req int := 0;
  v_n_chat int := 0;
  v_n int;
  v_pending jsonb;
begin
  -- 1. validate everything first (CLAUDE.md section 5: a RETURN does not roll anything back)
  if (select auth.uid()) is null then return jsonb_build_object('ok', false, 'code', 'forbidden'); end if;
  select * into v_c from public.clients c where c.id = p_client_id;
  if v_c.id is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if not public.gdpr_allowed(v_c.business_id, 'clients.erase') then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  v_first := v_c.erased_at is null;
  if v_first then
    if exists (select 1 from public.appointments a where a.client_id = v_c.id and a.deleted_at is null
               and a.status in ('pending', 'confirmed') and a.ends_at > now()) then
      return jsonb_build_object('ok', false, 'code', 'has_future_appointment');
    end if;
    if exists (select 1 from public.invoices i where i.client_id = v_c.id and i.status = 'draft' and i.deleted_at is null) then
      return jsonb_build_object('ok', false, 'code', 'has_draft_invoice');
    end if;
  end if;

  -- 2. mutate (one transaction: an exception anywhere undoes all of it)
  perform set_config('wapee.gdpr_erase', 'on', true);
  v_email := case when v_c.email is null then null else lower(v_c.email::text) end;
  select coalesce(array_agg(a.id), '{}') into v_appts from public.appointments a where a.client_id = v_c.id;

  update public.appointments set client_notes = null, internal_notes = null, cancellation_reason = null
   where client_id = v_c.id and (client_notes is not null or internal_notes is not null or cancellation_reason is not null);
  get diagnostics v_n_appt = row_count;

  update public.appointment_field_values set value = null where appointment_id = any (v_appts) and value is not null;
  get diagnostics v_n_ans = row_count;

  update public.invoices set bill_to_name = 'Erased client', notes = null
   where client_id = v_c.id and (bill_to_name is distinct from 'Erased client' or notes is not null);
  get diagnostics v_n_inv = row_count;

  update public.signed_consents set answers = '{}'::jsonb, signer_name = 'Erased', signature = null, ip_hash = null
   where client_id = v_c.id and (answers <> '{}'::jsonb or signer_name <> 'Erased' or signature is not null or ip_hash is not null);
  get diagnostics v_n_sig = row_count;

  update public.reviews set comment = null, reviewer_first_name = 'Erased', owner_reply = null,
         featured_on_website = false, featured_at = null
   where (client_id = v_c.id or appointment_id = any (v_appts))
     and (comment is not null or reviewer_first_name <> 'Erased' or owner_reply is not null or featured_on_website);
  get diagnostics v_n_rev = row_count;

  update public.review_requests set deleted_at = coalesce(deleted_at, now()) where client_id = v_c.id and deleted_at is null;
  update public.form_requests set revoked_at = now() where client_id = v_c.id and used_at is null and revoked_at is null;
  update public.booking_manage_tokens set revoked_at = now() where appointment_id = any (v_appts) and revoked_at is null;

  update public.messages set recipient_masked = null, recipient_hash = null, error = null
   where appointment_id = any (v_appts) and (recipient_masked is not null or recipient_hash is not null or error is not null);
  get diagnostics v_n_msg = row_count;

  delete from public.message_outbox where client_id = v_c.id;
  get diagnostics v_n_out = row_count;

  -- Booking chat messages left from this number, and any alert still waiting to be sent for them.
  -- v_first: an erased client's number is a shared placeholder.
  if v_first then
    delete from public.message_outbox o
     where o.business_id = v_c.business_id and o.event in ('chat_message', 'staff_chat_message')
       and o.payload ->> 'message_id' in (
         select bm.id::text from public.booking_chat_messages bm
         where bm.business_id = v_c.business_id and bm.phone = v_c.phone_e164);
    delete from public.booking_chat_messages bm
     where bm.business_id = v_c.business_id and bm.phone = v_c.phone_e164;
    get diagnostics v_n_chat = row_count;
  end if;

  if v_email is not null then
    delete from public.portal_sessions where business_id = v_c.business_id and email = v_email;
    get diagnostics v_n_portal = row_count;
    delete from public.portal_login_tokens where business_id = v_c.business_id and email = v_email;
    get diagnostics v_n = row_count;
    v_n_portal := v_n_portal + v_n;
    update public.data_requests set status = 'done', resolved_at = now(), resolved_by = (select auth.uid()), requester_email = null
     where business_id = v_c.business_id and requester_email = v_email;
    get diagnostics v_n_req = row_count;
  end if;

  insert into public.storage_cleanup_queue (business_id, client_id, bucket, path)
  select f.business_id, f.client_id, 'client-files', f.storage_path from public.files f where f.client_id = v_c.id
  on conflict (bucket, path) do nothing;
  update public.files set original_name = 'erased', deleted_at = coalesce(deleted_at, now())
   where client_id = v_c.id and (original_name <> 'erased' or deleted_at is null);
  get diagnostics v_n_files = row_count;

  update public.clients
     set full_name = 'Erased client', phone_e164 = '+10000000000', email = null, notes = null,
         deleted_at = coalesce(deleted_at, now()), erased_at = coalesce(erased_at, now())
   where id = v_c.id;

  perform set_config('wapee.gdpr_erase', 'off', true);

  if v_first then
    perform public.write_audit_log(v_c.business_id, 'client.erased', 'client', v_c.id::text, null,
      jsonb_build_object('appointments', v_n_appt, 'answers', v_n_ans, 'invoices', v_n_inv, 'signed_forms', v_n_sig,
                         'reviews', v_n_rev, 'messages', v_n_msg, 'outbox', v_n_out, 'portal_rows', v_n_portal,
                         'files', v_n_files, 'requests', v_n_req, 'chat_messages', v_n_chat));
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'bucket', q.bucket, 'path', q.path) order by q.created_at), '[]'::jsonb)
    into v_pending from public.storage_cleanup_queue q where q.client_id = v_c.id and q.done_at is null;
  return jsonb_build_object('ok', true, 'already_erased', not v_first, 'storage_pending', v_pending);
end;
$$;
revoke all on function public.gdpr_erase_client(uuid) from public, anon;
grant execute on function public.gdpr_erase_client(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Chat push cap. Same body as 20261224130000 + the cap.
-- ---------------------------------------------------------------------------
insert into public.messaging_limits (key, value, note) values
  ('daily_chat_push', 50, 'Max chat-message push alerts per business per UTC day');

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

  -- Per-business daily cap (UTC day), counting rows already claimed or sent today. Chat pushes have
  -- their own cap and neither count against nor are blocked by the shared push cap.
  if o.event = 'staff_chat_message' then
    select value into v_cap from public.messaging_limits where key = 'daily_chat_push';
    select count(*) into v_used from public.message_outbox x
    where x.business_id = o.business_id and x.event = 'staff_chat_message' and x.id <> o.id
      and x.status in ('sending', 'sent')
      and x.claimed_at >= (date_trunc('day', now() at time zone 'UTC') at time zone 'UTC');
    if v_used >= coalesce(v_cap, 50) then return 'daily_cap'; end if;
  else
    select value into v_cap from public.messaging_limits where key = 'daily_' || o.channel;
    select count(*) into v_used from public.message_outbox x
    where x.business_id = o.business_id and x.channel = o.channel and x.id <> o.id
      and x.event <> 'staff_chat_message' and x.status in ('sending', 'sent')
      and x.claimed_at >= (date_trunc('day', now() at time zone 'UTC') at time zone 'UTC');
    if v_used >= coalesce(v_cap, 500) then return 'daily_cap'; end if;
  end if;

  return null;
end $fn$;
revoke all on function public.outbox_guard(uuid) from public, anon, authenticated;
