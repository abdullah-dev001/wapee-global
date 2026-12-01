-- Website hero: optional `highlights` (up to 4 short selling points shown as chips under the hero).
-- Additive: only website_section_content_error changes (same signature, same grants). No table change.

create or replace function public.website_section_content_error(p_type text, p_content jsonb)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v_allowed text[];
  v_key text;
  v_err text;
  v_item jsonb;
  v_arr jsonb;
begin
  if p_content is null or jsonb_typeof(p_content) <> 'object' then
    return 'content_not_object';
  end if;
  if char_length(p_content::text) > 20000 then return 'content_too_large'; end if;

  v_allowed := case p_type
    when 'hero' then array['headline', 'subheadline', 'cta_label', 'highlights']
    when 'about' then array['title', 'body']
    when 'services' then array['title', 'intro']
    when 'gallery' then array['title', 'images']
    when 'testimonials' then array['title']
    when 'faqs' then array['title', 'items']
    when 'contact' then array['title', 'whatsapp', 'map_url', 'social']
    else null end;
  if v_allowed is null then return 'unknown_type'; end if;

  for v_key in select jsonb_object_keys(p_content) loop
    if not (v_key = any (v_allowed)) then return 'unknown_key:' || v_key; end if;
  end loop;

  -- Every type may carry a title.
  v_err := public.website_str_err(p_content, 'title', 120);
  if v_err is not null then return v_err; end if;

  if p_type = 'hero' then
    v_err := coalesce(public.website_str_err(p_content, 'headline', 120),
                      public.website_str_err(p_content, 'subheadline', 300),
                      public.website_str_err(p_content, 'cta_label', 40));
    if v_err is not null then return v_err; end if;
    if p_content ? 'highlights' and jsonb_typeof(p_content -> 'highlights') <> 'null' then
      v_arr := p_content -> 'highlights';
      if jsonb_typeof(v_arr) <> 'array' then return 'bad_type:highlights'; end if;
      if jsonb_array_length(v_arr) > 4 then return 'too_many:highlights'; end if;
      for v_item in select * from jsonb_array_elements(v_arr) loop
        if jsonb_typeof(v_item) <> 'string'
           or char_length(btrim(v_item #>> '{}')) not between 1 and 80 then
          return 'bad_value:highlight';
        end if;
      end loop;
    end if;
    return null;
  elsif p_type = 'about' then
    return public.website_str_err(p_content, 'body', 4000);
  elsif p_type = 'services' then
    return public.website_str_err(p_content, 'intro', 500);
  elsif p_type = 'gallery' then
    if p_content ? 'images' then
      v_arr := p_content -> 'images';
      if jsonb_typeof(v_arr) <> 'array' then return 'bad_type:images'; end if;
      if jsonb_array_length(v_arr) > 12 then return 'too_many:images'; end if;
      for v_item in select * from jsonb_array_elements(v_arr) loop
        if jsonb_typeof(v_item) <> 'object' then return 'bad_type:image'; end if;
        for v_key in select jsonb_object_keys(v_item) loop
          if v_key not in ('path', 'alt') then return 'unknown_key:image.' || v_key; end if;
        end loop;
        if jsonb_typeof(v_item -> 'path') is distinct from 'string'
           or not public.website_asset_path_ok(v_item ->> 'path') then
          return 'bad_path:image';
        end if;
        v_err := public.website_str_err(v_item, 'alt', 150);
        if v_err is not null then return v_err; end if;
      end loop;
    end if;
    return null;
  elsif p_type = 'faqs' then
    if p_content ? 'items' then
      v_arr := p_content -> 'items';
      if jsonb_typeof(v_arr) <> 'array' then return 'bad_type:items'; end if;
      if jsonb_array_length(v_arr) > 20 then return 'too_many:items'; end if;
      for v_item in select * from jsonb_array_elements(v_arr) loop
        if jsonb_typeof(v_item) <> 'object' then return 'bad_type:item'; end if;
        for v_key in select jsonb_object_keys(v_item) loop
          if v_key not in ('q', 'a') then return 'unknown_key:item.' || v_key; end if;
        end loop;
        if jsonb_typeof(v_item -> 'q') is distinct from 'string'
           or char_length(btrim(v_item ->> 'q')) not between 1 and 200 then
          return 'bad_value:item.q';
        end if;
        if jsonb_typeof(v_item -> 'a') is distinct from 'string'
           or char_length(btrim(v_item ->> 'a')) not between 1 and 1500 then
          return 'bad_value:item.a';
        end if;
      end loop;
    end if;
    return null;
  elsif p_type = 'contact' then
    if p_content ? 'whatsapp' and jsonb_typeof(p_content -> 'whatsapp') <> 'null' then
      if jsonb_typeof(p_content -> 'whatsapp') <> 'string'
         or (p_content ->> 'whatsapp') !~ '^\+[1-9][0-9]{6,14}$' then
        return 'bad_value:whatsapp';
      end if;
    end if;
    v_err := public.website_url_err(p_content, 'map_url');
    if v_err is not null then return v_err; end if;
    if p_content ? 'social' and jsonb_typeof(p_content -> 'social') <> 'null' then
      if jsonb_typeof(p_content -> 'social') <> 'object' then return 'bad_type:social'; end if;
      for v_key in select jsonb_object_keys(p_content -> 'social') loop
        if v_key not in ('instagram', 'facebook', 'tiktok', 'x', 'youtube', 'linkedin') then
          return 'unknown_key:social.' || v_key;
        end if;
        v_err := public.website_url_err(p_content -> 'social', v_key);
        if v_err is not null then return v_err; end if;
      end loop;
    end if;
    return null;
  end if;
  return null;  -- testimonials: title only
end $$;


revoke all on function public.website_section_content_error(text, jsonb) from public, anon, authenticated;
