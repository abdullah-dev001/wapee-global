-- Booking chat: get_booking_chat_public also returns the website's brand colour (null if none), so
-- the chat panel can use it. Same body and grants otherwise.
create or replace function public.get_booking_chat_public(p_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_settings public.booking_chat_settings%rowtype;
  v_name text;
  v_whatsapp text;
  v_brand text;
  v_locations jsonb;
begin
  select * into v_settings from public.booking_chat_settings s
  where s.business_id = p_business_id and s.enabled;
  if v_settings.business_id is null
     or not public.business_has_feature(p_business_id, 'booking_chat') then
    return null;
  end if;

  select b.name into v_name from public.businesses b
  where b.id = p_business_id and b.deleted_at is null;
  if v_name is null then return null; end if;

  select sec.content ->> 'whatsapp' into v_whatsapp
  from public.websites w
  join public.website_sections sec
    on sec.website_id = w.id and sec.section_type = 'contact' and sec.deleted_at is null
  where w.business_id = p_business_id and w.deleted_at is null;

  select w.brand_color into v_brand
  from public.websites w
  where w.business_id = p_business_id and w.deleted_at is null;

  select coalesce(jsonb_agg(jsonb_build_object(
           'name', br.name, 'address', br.address, 'phone', br.phone, 'timezone', br.timezone,
           'hours', (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'day_of_week', h.day_of_week, 'start_minute', h.start_minute,
                      'end_minute', h.end_minute)
                      order by h.day_of_week, h.start_minute), '[]'::jsonb)
             from public.branch_hours h where h.branch_id = br.id))
           order by l.ord), '[]'::jsonb)
  into v_locations
  from jsonb_array_elements(public.get_bookable_branches(p_business_id))
         with ordinality as l(item, ord)
  join public.branches br on br.id = (l.item ->> 'id')::uuid;

  return jsonb_build_object(
    'business_name', v_name,
    'brand_color', v_brand,
    'greeting', v_settings.greeting,
    'faqs', v_settings.faqs,
    'handover_phone', coalesce(v_settings.handover_phone, v_whatsapp),
    'locations', v_locations);
end $$;

revoke all on function public.get_booking_chat_public(uuid) from public, anon, authenticated;
grant execute on function public.get_booking_chat_public(uuid) to service_role;
