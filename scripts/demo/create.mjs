/**
 * `npm run demo:create -- --file demos/<slug>.json --env=dev|prod [--force] [--days 30]`
 *
 * Builds the business the way a real owner would, under the DEMO OWNER's own JWT (RLS applies):
 * create_business_with_owner -> update_branch -> replace_branch_hours -> categories / services /
 * prices -> staff + links + hours -> website (ensure, logo + hero upload, settings, sections, publish) -> booking chat on.
 * Website order: hero (photo + tagline + highlight chips) -> about -> services -> contact.
 * The service key is used only for Auth admin (the confirmed demo owner, no email sent), the
 * lookups, and `demo_mark` (the demo flag + expiry; tenants cannot set it).
 * `--force` re-applies the file to an existing DEMO with the same slug (matched by name, no duplicates).
 */
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

import { CATEGORY_INFO, demoOwnerEmail, validateDemoFile } from './demoFile.mjs';
import { businessBySlug, ensureDemoOwner, fail, fmtDate, must, setup, signIn } from './lib.mjs';

const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const MAX_HERO_SOURCE_BYTES = 25 * 1024 * 1024;
const HERO_WIDTH = 1920;
const HERO_QUALITY = 80;
/** Default hero photo per category: demos/assets/hero/<category>.jpg (repo root). */
const HERO_DEFAULTS_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../demos/assets/hero',
);
const SECTION_TYPES = ['hero', 'about', 'services', 'gallery', 'testimonials', 'faqs', 'contact'];

function loadFile(path) {
  if (!path || path === true) fail('--file demos/<slug>.json is required');
  let raw;
  try {
    raw = JSON.parse(readFileSync(resolve(path), 'utf8'));
  } catch (e) {
    fail(`cannot read ${path}: ${e.message}`);
  }
  const result = validateDemoFile(raw);
  if (!result.ok) {
    fail(`${path} has ${result.errors.length} problem(s):\n  - ${result.errors.join('\n  - ')}`);
  }
  return result.demo;
}

/** jpeg / png / webp from the first bytes (the bucket refuses anything else). */
function sniffImage(bytes) {
  const b = new Uint8Array(bytes.slice(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg' };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
    return { type: 'image/png', ext: 'png' };
  const tag = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (tag(0, 4) === 'RIFF' && tag(8, 12) === 'WEBP') return { type: 'image/webp', ext: 'webp' };
  return null;
}

async function loadLogo(source) {
  if (/^https?:\/\//i.test(source)) {
    const res = await fetch(source, { redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.arrayBuffer();
  }
  const buf = readFileSync(resolve(source));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

/** Upload through the owner's session (storage policy: website.edit on the path's business). */
async function uploadLogo(db, businessId, source, warn) {
  try {
    const bytes = await loadLogo(source);
    if (bytes.byteLength > MAX_LOGO_BYTES) throw new Error('larger than 5 MB');
    const kind = sniffImage(bytes);
    if (!kind) throw new Error('not a JPEG, PNG or WebP image');
    const path = `${businessId}/${randomUUID()}.${kind.ext}`;
    const { error } = await db.storage
      .from('website-assets')
      .upload(path, bytes, { contentType: kind.type, upsert: false });
    if (error) throw new Error(error.message);
    return path;
  } catch (e) {
    warn(`logo skipped (${e.message}); the website uses the name instead`);
    return null;
  }
}

/** The file's hero_image, else the category default if it exists, else null (brand-colour hero). */
function heroSource(demo) {
  if (demo.heroImage) return demo.heroImage;
  const fallback = resolve(HERO_DEFAULTS_DIR, `${demo.category}.jpg`);
  return existsSync(fallback) ? fallback : null;
}

/** Resize to 1920 px wide (never upscaled), JPEG q80, upload under the business prefix. */
async function uploadHero(db, businessId, source, warn) {
  try {
    const bytes = await loadLogo(source);
    if (bytes.byteLength > MAX_HERO_SOURCE_BYTES) throw new Error('larger than 25 MB');
    const jpg = await sharp(Buffer.from(bytes))
      .rotate()
      .resize({ width: HERO_WIDTH, withoutEnlargement: true })
      .jpeg({ quality: HERO_QUALITY, mozjpeg: true })
      .toBuffer();
    const path = `${businessId}/${randomUUID()}.jpg`;
    const { error } = await db.storage
      .from('website-assets')
      .upload(path, jpg, { contentType: 'image/jpeg', upsert: false });
    if (error) throw new Error(error.message);
    return path;
  } catch (e) {
    warn(`hero image skipped (${e.message}); the hero uses the brand colour instead`);
    return null;
  }
}

async function syncCategories(db, biz, demo) {
  const wanted = [...new Set(demo.services.map((s) => s.category).filter(Boolean))];
  const existing = must(
    'categories',
    await db
      .from('service_categories')
      .select('id, name')
      .eq('business_id', biz)
      .is('deleted_at', null),
  );
  const ids = new Map(existing.map((c) => [c.name.toLowerCase(), c.id]));
  for (const [i, name] of wanted.entries()) {
    if (ids.has(name.toLowerCase())) continue;
    const row = must(
      `category ${name}`,
      await db
        .from('service_categories')
        .insert({ business_id: biz, name, sort_order: i + 1 })
        .select('id')
        .single(),
    );
    ids.set(name.toLowerCase(), row.id);
  }
  return ids;
}

async function syncServices(db, biz, branchId, demo) {
  const cats = await syncCategories(db, biz, demo);
  const existing = must(
    'services',
    await db.from('services').select('id, name').eq('business_id', biz).is('deleted_at', null),
  );
  const byName = new Map(existing.map((s) => [s.name.toLowerCase(), s.id]));
  const ids = [];
  for (const [i, s] of demo.services.entries()) {
    const fields = {
      name: s.name,
      duration_minutes: s.duration_min,
      buffer_minutes: 0,
      is_active: true,
      is_bookable_online: true,
      category_id: s.category ? cats.get(s.category.toLowerCase()) : null,
      sort_order: i + 1,
    };
    let id = byName.get(s.name.toLowerCase());
    if (id) {
      must(`update service ${s.name}`, await db.from('services').update(fields).eq('id', id));
      byName.delete(s.name.toLowerCase());
    } else {
      id = must(
        `service ${s.name}`,
        await db
          .from('services')
          .insert({ business_id: biz, ...fields })
          .select('id')
          .single(),
      ).id;
    }
    must(
      `price ${s.name}`,
      await db.from('service_branches').upsert(
        {
          service_id: id,
          branch_id: branchId,
          business_id: biz,
          price_minor: s.price_minor,
          enabled: true,
        },
        { onConflict: 'service_id,branch_id' },
      ),
    );
    ids.push(id);
  }
  // --force: services no longer in the file are deleted the way the app deletes them.
  for (const id of byName.values()) {
    must(
      'remove old service',
      await db.from('services').update({ deleted_at: new Date().toISOString() }).eq('id', id),
    );
  }
  return ids;
}

async function syncStaff(db, biz, branchId, demo, serviceIds) {
  const existing = must(
    'staff',
    await db
      .from('staff_profiles')
      .select('id, display_name')
      .eq('business_id', biz)
      .is('deleted_at', null),
  );
  const byName = new Map(existing.map((s) => [s.display_name.toLowerCase(), s.id]));
  for (const [i, person] of demo.staff.entries()) {
    let id = byName.get(person.name.toLowerCase());
    if (id) {
      byName.delete(person.name.toLowerCase());
      must(
        `update staff ${person.name}`,
        await db
          .from('staff_profiles')
          .update({ is_active: true, is_bookable_online: true, sort_order: i + 1 })
          .eq('id', id),
      );
    } else {
      id = must(
        `staff ${person.name}`,
        await db
          .from('staff_profiles')
          .insert({
            business_id: biz,
            display_name: person.name,
            is_active: true,
            is_bookable_online: true,
            sort_order: i + 1,
          })
          .select('id')
          .single(),
      ).id;
      must(
        `staff branch ${person.name}`,
        await db
          .from('staff_branches')
          .insert({ staff_id: id, branch_id: branchId, business_id: biz }),
      );
    }
    // Same writes as useSaveStaff: the link table has no UPDATE grant, so replace.
    must(
      `clear services ${person.name}`,
      await db.from('service_staff').delete().eq('staff_id', id),
    );
    must(
      `services ${person.name}`,
      await db
        .from('service_staff')
        .insert(serviceIds.map((sid) => ({ staff_id: id, service_id: sid, business_id: biz }))),
    );
    must(
      `hours ${person.name}`,
      await db.rpc('replace_staff_working_hours', {
        p_staff_id: id,
        p_branch_id: branchId,
        p_intervals: demo.hours,
      }),
    );
  }
  for (const id of byName.values())
    must('archive old staff', await db.rpc('archive_staff', { p_staff_id: id }));
}

async function buildWebsite(db, biz, demo, logoPath, heroPath) {
  must('ensure_website', await db.rpc('ensure_website', { p_business_id: biz }));
  const noun = CATEGORY_INFO[demo.category].noun;
  const settings = {
    brand_color: demo.brandColor,
    seo_title: `${demo.name} — ${demo.city}`.slice(0, 70),
    seo_description: demo.about.replace(/\s+/g, ' ').slice(0, 200),
    ...(logoPath ? { logo_path: logoPath } : {}),
    ...(heroPath ? { hero_image_path: heroPath } : {}),
  };
  must(
    'save_website_settings',
    await db.rpc('save_website_settings', { p_business_id: biz, p_settings: settings }),
  );

  const contact = { title: 'Visit us' };
  if (demo.whatsapp) contact.whatsapp = demo.whatsapp;
  if (demo.mapsUrl) contact.map_url = demo.mapsUrl;
  if (demo.instagram) contact.social = { instagram: demo.instagram };
  const content = {
    hero: {
      headline: demo.name.slice(0, 120),
      subheadline: demo.tagline ?? `${noun[0].toUpperCase()}${noun.slice(1)} in ${demo.city}`,
      cta_label: 'Book now',
      ...(demo.highlights.length > 0 ? { highlights: demo.highlights } : {}),
    },
    about: { title: 'About us', body: demo.about },
    services: { title: 'Our services' },
    contact,
  };
  for (const type of SECTION_TYPES) {
    must(
      `section ${type}`,
      await db.rpc('save_website_section', {
        p_business_id: biz,
        p_section_type: type,
        p_is_visible: type in content,
        ...(content[type] ? { p_content: content[type] } : {}),
      }),
    );
  }
  must('publish', await db.rpc('set_website_published', { p_business_id: biz, p_published: true }));
}

/**
 * The booking chat, on. A demo takes no messages and gets no typed answers (the server's rule).
 * A trial has every add-on, so no add-on row is needed; the settings stay when the demo is claimed.
 */
async function enableChat(db, biz, demo) {
  const saved = must(
    'save_booking_chat_settings',
    await db.rpc('save_booking_chat_settings', {
      p_business_id: biz,
      p_enabled: true,
      p_greeting: demo.chatGreeting,
      p_handover_phone: null,
      p_faqs: demo.chatFaqs,
    }),
  );
  if (!saved.ok) throw new Error(`booking chat settings: ${saved.code}`);
}

export async function createDemo(args) {
  const demo = loadFile(args.file);
  const days = args.days === undefined ? 30 : Number(args.days);
  if (!Number.isInteger(days) || days < 1 || days > 365)
    fail('--days must be a whole number from 1 to 365');
  const { env, admin } = setup(args);
  const r = await buildDemo({
    env,
    admin,
    demo,
    days,
    force: args.force === true,
    warn: (m) => console.warn(`warning: ${m}`),
  });

  console.log(
    `\n${r.updated ? 'Updated' : 'Created'} demo "${demo.name}" on ${env.name.toUpperCase()}`,
  );
  console.log(`  Website:      ${env.siteUrl}/${demo.slug}`);
  console.log(`  Booking page: ${env.siteUrl}/${demo.slug}/book`);
  console.log(`  Expires:      ${fmtDate(r.expiresAt)} (${days} days)`);
  console.log(`  Demo owner:   ${r.ownerEmail} (password in ~/.wapee-e2e/demos.log)`);
  if (r.warnings.length) console.log(`  Warnings:     ${r.warnings.length} (see above)`);
}

/**
 * Creates (or with `force` updates) the demo described by a VALIDATED plan. Used by the CLI and
 * by the smoke test's demo step. Returns { businessId, branchId, expiresAt, ownerEmail, updated, warnings }.
 */
export async function buildDemo({ env, admin, demo, days = 30, force = false, warn = () => {} }) {
  const warnings = [];
  const note = (m) => {
    warnings.push(m);
    warn(m);
  };

  const existing = await businessBySlug(admin, demo.slug);
  if (existing && !existing.is_demo)
    fail(`"${demo.slug}" belongs to a real (non-demo) business. Pick another slug.`);
  if (existing && !force)
    fail(`A demo "${demo.slug}" already exists. Re-run with --force to update it.`);
  if (!existing) {
    const { data: free } = await admin.rpc('is_slug_available', { p_slug: demo.slug });
    if (free === false)
      fail(`"${demo.slug}" is reserved or taken. Set another "slug" in the file.`);
  }

  const owner = await ensureDemoOwner(admin, {
    email: demoOwnerEmail(demo.slug),
    fullName: `${demo.name} (demo)`,
    envName: env.name,
    slug: demo.slug,
  });
  const db = await signIn(env, owner.email, owner.password);

  let biz = existing?.id;
  if (!biz) {
    biz = must(
      'create_business_with_owner',
      await db.rpc('create_business_with_owner', {
        p_name: demo.name,
        p_slug: demo.slug,
        p_industry: demo.industry,
        p_branch_name: demo.city,
        p_country_code: demo.country,
        p_currency: demo.currency,
        p_timezone: demo.timezone,
        p_language: 'en',
      }),
    );
  } else {
    must(
      'update business',
      await db
        .from('businesses')
        .update({ name: demo.name, industry: demo.industry })
        .eq('id', biz),
    );
  }
  // Flag it straight away, so a later failure never leaves a live non-demo business behind.
  const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
  must('demo_mark', await admin.rpc('demo_mark', { p_business_id: biz, p_expires_at: expiresAt }));

  const branch = must(
    'branch',
    await db.from('branches').select('id').eq('business_id', biz).eq('is_primary', true).single(),
  );
  const patch = {
    address: demo.address ?? '',
    phone: demo.phone ?? '',
    tax_rate_bp: demo.taxRateBp,
  };
  if (existing)
    Object.assign(patch, {
      name: demo.city,
      country_code: demo.country,
      currency: demo.currency,
      timezone: demo.timezone,
    });
  const upd = await db.rpc('update_branch', { p_branch_id: branch.id, p_patch: patch });
  if (upd.data?.code !== 'nothing_to_change') must('update_branch', upd);
  must(
    'replace_branch_hours',
    await db.rpc('replace_branch_hours', { p_branch_id: branch.id, p_intervals: demo.hours }),
  );

  const serviceIds = await syncServices(db, biz, branch.id, demo);
  await syncStaff(db, biz, branch.id, demo, serviceIds);

  const logoPath = demo.logo ? await uploadLogo(db, biz, demo.logo, note) : null;
  const heroFrom = heroSource(demo);
  const heroPath = heroFrom ? await uploadHero(db, biz, heroFrom, note) : null;
  await buildWebsite(db, biz, demo, logoPath, heroPath);
  await enableChat(db, biz, demo);

  const { data: bookable } = await db.rpc('branch_is_bookable', { p_branch_id: branch.id });
  if (bookable?.bookable !== true)
    note(`booking page is not bookable: ${(bookable?.reasons ?? []).join(', ')}`);
  await db.auth.signOut();
  return {
    businessId: biz,
    branchId: branch.id,
    expiresAt,
    ownerEmail: owner.email,
    updated: Boolean(existing),
    warnings,
  };
}
