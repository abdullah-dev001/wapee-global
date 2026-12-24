/**
 * Demo input file (demos/<slug>.json): validation, defaults and slug generation. PURE (no I/O),
 * unit-tested in demoFile.test.mjs. `validateDemoFile(raw)` returns { ok, errors, demo } where
 * `demo` is the normalised plan the create command executes.
 */

export const CATEGORIES = ['ladies_salon', 'barbershop', 'spa', 'nail_lash', 'clinic'];

/** extract(dow) numbering used by every hours table: 0 = Sunday. */
export const DAYS = [
  ['sun', 0],
  ['mon', 1],
  ['tue', 2],
  ['wed', 3],
  ['thu', 4],
  ['fri', 5],
  ['sat', 6],
];
const DAY_ALIASES = {
  sunday: 'sun',
  monday: 'mon',
  tuesday: 'tue',
  wednesday: 'wed',
  thursday: 'thu',
  friday: 'fri',
  saturday: 'sat',
};

/** Per category: the onboarding industry key, the generic staff title and the "about" noun. */
export const CATEGORY_INFO = {
  ladies_salon: { industry: 'salon', staffTitle: 'Stylist', noun: 'ladies salon' },
  barbershop: { industry: 'salon', staffTitle: 'Barber', noun: 'barbershop' },
  spa: { industry: 'spa', staffTitle: 'Therapist', noun: 'spa' },
  nail_lash: { industry: 'salon', staffTitle: 'Technician', noun: 'nail and lash studio' },
  clinic: { industry: 'clinic', staffTitle: 'Practitioner', noun: 'clinic' },
};

const KNOWN_KEYS = new Set([
  'name',
  'slug',
  'category',
  'city',
  'country',
  'timezone',
  'currency',
  'vat_rate',
  'address',
  'google_maps_url',
  'phone',
  'whatsapp',
  'instagram',
  'logo',
  'brand_color',
  'hours',
  'services',
  'staff',
  'about',
  'hero_image',
  'tagline',
  'highlights',
  'chat_greeting',
  'chat_faqs',
]);

/**
 * Demo slugs are capped at 47 characters: the demo owner's email is
 * `wapeeglobal+demo-<slug>@gmail.com` and an email's local part allows 64.
 */
export const MAX_DEMO_SLUG = 47;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,45}[a-z0-9])$/;

/** "Test Fade Barbers Demo!" -> "test-fade-barbers-demo". Accents dropped, max 47 chars. */
export function slugify(name) {
  return String(name ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_DEMO_SLUG)
    .replace(/-+$/g, '');
}

/** "10:00" -> 600; "24:00" -> 1440; anything else -> null. */
export function parseTime(value) {
  if (typeof value !== 'string') return null;
  const m = /^([01]?\d|2[0-4]):([0-5]\d)$/.exec(value.trim());
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  return minutes <= 1440 ? minutes : null;
}

/** How many decimals a currency allows (AED 2, JPY 0, KWD 3). Null for an unknown code. */
export function currencyDigits(currency) {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
      .maximumFractionDigits;
  } catch {
    return null;
  }
}

function isTimezone(tz) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const str = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
/** Absent, null or an empty string: an optional field left blank. */
const blank = (v) => v === undefined || v === null || v === '';

/** Phone / WhatsApp -> "+<digits>" (E.164 shape) or null. A local "05..." number gets no guess. */
export function toE164(value) {
  const s = str(value);
  if (!s) return null;
  const cleaned = s.replace(/[\s().-]/g, '').replace(/^00/, '+');
  return /^\+[1-9]\d{6,14}$/.test(cleaned) ? cleaned : null;
}

/** "@handle", "handle" or an instagram URL -> "https://www.instagram.com/handle". */
export function instagramUrl(value) {
  const s = str(value);
  if (!s) return null;
  const m = /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:\?.*)?$/.exec(s);
  const handle = m ? m[1] : s.replace(/^@/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(handle) ? `https://www.instagram.com/${handle}` : null;
}

function httpsUrl(value) {
  const s = str(value);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Neutral 1–2 sentence description when the file has no "about". */
export function defaultAbout(name, category, city) {
  const noun = CATEGORY_INFO[category]?.noun ?? 'studio';
  const article = /^[aeiou]/.test(noun) ? 'an' : 'a';
  return `${name} is ${article} ${noun} in ${city}. Choose your service and book your next appointment online in a few taps.`;
}

export function defaultChatGreeting(name) {
  return `Hi! Welcome to ${name}. Book an appointment or ask about our hours and location.`.slice(
    0,
    300,
  );
}

/** Answers that only point at what the page and the chat already show: no facts of their own. */
export const DEFAULT_CHAT_FAQS = [
  {
    q: 'How do I book?',
    a: 'Tap "Book an appointment" in this chat, then pick a service, a day and a time.',
  },
  {
    q: 'What services do you offer?',
    a: 'Tap "Book an appointment" to see the services you can book online.',
  },
  { q: 'When are you open?', a: 'Tap "Opening hours" in this chat to see them.' },
  { q: 'Where are you?', a: 'Tap "Location" in this chat for the address.' },
];

/**
 * Validates and normalises a parsed demo JSON file. Every problem is collected (not just the
 * first), with a path a person can find in the file.
 */
export function validateDemoFile(raw) {
  const errors = [];
  const err = (path, msg) => errors.push(`${path}: ${msg}`);

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, errors: ['file: must be a JSON object'], demo: null };
  }
  for (const key of Object.keys(raw)) {
    if (!KNOWN_KEYS.has(key) && !key.startsWith('_')) err(key, 'unknown field (typo?)');
  }

  const name = str(raw.name);
  if (!name) err('name', 'required');
  else if (name.length < 2 || name.length > 120) err('name', 'must be 2–120 characters');

  let slug = str(raw.slug);
  if (slug) {
    if (!SLUG_RE.test(slug))
      err('slug', `use 3–${MAX_DEMO_SLUG} lower-case letters, digits and dashes (not at the ends)`);
  } else if (name) {
    slug = slugify(name);
    if (!SLUG_RE.test(slug))
      err('slug', `could not make one from the name ("${slug}"); set "slug"`);
  }

  const category = str(raw.category);
  if (!category) err('category', `required (${CATEGORIES.join(' | ')})`);
  else if (!CATEGORIES.includes(category))
    err('category', `must be one of ${CATEGORIES.join(' | ')}`);

  const city = str(raw.city);
  if (!city) err('city', 'required');
  else if (city.length > 80) err('city', 'max 80 characters');

  const country = (str(raw.country) ?? 'AE').toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) err('country', 'two-letter ISO code, e.g. AE');

  const timezone = str(raw.timezone) ?? 'Asia/Dubai';
  if (!isTimezone(timezone)) err('timezone', `unknown time zone "${timezone}"`);

  const currency = (str(raw.currency) ?? 'AED').toUpperCase();
  const digits = /^[A-Z]{3}$/.test(currency) ? currencyDigits(currency) : null;
  if (digits === null) err('currency', `unknown currency "${currency}"`);

  const vat = raw.vat_rate ?? 5;
  let taxRateBp = 0;
  if (typeof vat !== 'number' || !Number.isFinite(vat) || vat < 0 || vat > 100) {
    err('vat_rate', 'a number from 0 to 100 (percent)');
  } else if (Math.round(vat * 100) !== Number((vat * 100).toFixed(6))) {
    err('vat_rate', 'at most 2 decimals');
  } else {
    taxRateBp = Math.round(vat * 100);
  }

  const address = str(raw.address);
  if (address && address.length > 300) err('address', 'max 300 characters');

  const mapsUrl = blank(raw.google_maps_url) ? null : httpsUrl(raw.google_maps_url);
  if (raw.google_maps_url && !mapsUrl) err('google_maps_url', 'must be an https:// link');

  const phone = blank(raw.phone) ? null : toE164(raw.phone);
  if (raw.phone && !phone) err('phone', 'international format, e.g. +971 4 123 4567');

  const whatsapp = blank(raw.whatsapp) ? null : toE164(raw.whatsapp);
  if (raw.whatsapp && !whatsapp) err('whatsapp', 'international format, e.g. +971 50 123 4567');

  const instagram = blank(raw.instagram) ? null : instagramUrl(raw.instagram);
  if (raw.instagram && !instagram) err('instagram', 'a handle like @name or an instagram.com link');

  const logo = str(raw.logo);
  const brandColor = str(raw.brand_color);
  if (brandColor && !/^#[0-9a-fA-F]{6}$/.test(brandColor)) err('brand_color', 'hex like #1A2B3C');

  // Hours: every weekday must be given, either { open, close } or "closed".
  const hours = [];
  const rawHours = raw.hours;
  if (typeof rawHours !== 'object' || rawHours === null || Array.isArray(rawHours)) {
    err(
      'hours',
      'required: { "mon": { "open": "10:00", "close": "22:00" }, ..., "fri": "closed" }',
    );
  } else {
    const seen = new Map();
    for (const [key, value] of Object.entries(rawHours)) {
      const k = DAY_ALIASES[key.toLowerCase()] ?? key.toLowerCase();
      if (!DAYS.some(([d]) => d === k)) {
        err(`hours.${key}`, 'unknown day (use mon, tue, wed, thu, fri, sat, sun)');
        continue;
      }
      if (seen.has(k)) err(`hours.${key}`, 'day given twice');
      seen.set(k, value);
    }
    for (const [day, dow] of DAYS) {
      if (!seen.has(day)) {
        err(`hours.${day}`, 'missing (give hours or "closed")');
        continue;
      }
      const v = seen.get(day);
      if (typeof v === 'string' && v.trim().toLowerCase() === 'closed') continue;
      if (typeof v !== 'object' || v === null) {
        err(`hours.${day}`, 'must be { "open": "HH:MM", "close": "HH:MM" } or "closed"');
        continue;
      }
      const open = parseTime(v.open);
      const close = parseTime(v.close);
      if (open === null) err(`hours.${day}.open`, 'time like "10:00"');
      if (close === null) err(`hours.${day}.close`, 'time like "22:00" (max "24:00")');
      if (open !== null && close !== null) {
        if (close <= open)
          err(`hours.${day}`, 'close must be after open (overnight hours are not supported)');
        else if (close - open < 15) err(`hours.${day}`, 'open for at least 15 minutes');
        else hours.push({ day_of_week: dow, start_minute: open, end_minute: close });
      }
    }
    if (errors.every((e) => !e.startsWith('hours')) && hours.length === 0) {
      err('hours', 'at least one day must be open');
    }
  }

  // Services.
  const services = [];
  if (!Array.isArray(raw.services) || raw.services.length === 0) {
    err('services', 'at least one service is required');
  } else if (raw.services.length > 100) {
    err('services', 'at most 100 services');
  } else {
    const names = new Set();
    raw.services.forEach((s, i) => {
      const p = `services[${i}]`;
      if (typeof s !== 'object' || s === null) {
        err(p, 'must be { "name", "duration_min", "price" }');
        return;
      }
      const sName = str(s.name);
      if (!sName) err(`${p}.name`, 'required');
      else if (sName.length > 120) err(`${p}.name`, 'max 120 characters');
      else if (names.has(sName.toLowerCase())) err(`${p}.name`, `"${sName}" is listed twice`);
      else names.add(sName.toLowerCase());
      const cat = blank(s.category) ? null : str(s.category);
      if (cat && cat.length > 80) err(`${p}.category`, 'max 80 characters');
      const dur = s.duration_min;
      if (!Number.isInteger(dur) || dur < 5 || dur > 600)
        err(`${p}.duration_min`, 'whole minutes, 5–600');
      const price = s.price;
      let priceMinor = null;
      if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) {
        err(`${p}.price`, 'a number ≥ 0, e.g. 45 or 45.5');
      } else if (digits !== null) {
        const scaled = price * 10 ** digits;
        if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
          err(`${p}.price`, `${currency} allows at most ${digits} decimals`);
        } else if (Math.round(scaled) > 1e12) {
          err(`${p}.price`, 'too large');
        } else {
          priceMinor = Math.round(scaled);
        }
      }
      if (sName && Number.isInteger(dur) && priceMinor !== null) {
        services.push({ name: sName, category: cat, duration_min: dur, price_minor: priceMinor });
      }
    });
  }

  // Staff (optional): empty -> two generic people working the location's hours.
  let staff = [];
  if (!blank(raw.staff) && !Array.isArray(raw.staff)) {
    err('staff', 'must be a list like [{ "name": "Ali" }]');
  } else if (Array.isArray(raw.staff) && raw.staff.length > 0) {
    const seen = new Set();
    raw.staff.forEach((m, i) => {
      const n = str(m?.name);
      if (!n) err(`staff[${i}].name`, 'required');
      else if (n.length > 80) err(`staff[${i}].name`, 'max 80 characters');
      else if (seen.has(n.toLowerCase())) err(`staff[${i}].name`, `"${n}" is listed twice`);
      else {
        seen.add(n.toLowerCase());
        staff.push({ name: n });
      }
    });
    if (raw.staff.length > 30) err('staff', 'at most 30 people');
  }
  if (staff.length === 0 && category && CATEGORY_INFO[category]) {
    const title = CATEGORY_INFO[category].staffTitle;
    staff = [{ name: `${title} 1` }, { name: `${title} 2` }];
  }

  const aboutRaw = str(raw.about);
  if (aboutRaw && aboutRaw.length > 4000) err('about', 'max 4000 characters');

  const heroImage = str(raw.hero_image);
  if (!blank(raw.hero_image) && !heroImage) err('hero_image', 'an image URL or a local file path');

  const tagline = str(raw.tagline);
  if (tagline && tagline.length > 300) err('tagline', 'max 300 characters');

  const highlights = [];
  if (!blank(raw.highlights) && !Array.isArray(raw.highlights)) {
    err('highlights', 'a list of 3–4 short texts, e.g. ["Walk-ins welcome", "Free parking"]');
  } else if (Array.isArray(raw.highlights)) {
    if (raw.highlights.length > 4) err('highlights', 'at most 4');
    raw.highlights.forEach((h, i) => {
      const t = str(h);
      if (!t) err(`highlights[${i}]`, 'a short text');
      else if (t.length > 80) err(`highlights[${i}]`, 'max 80 characters');
      else highlights.push(t);
    });
  }

  const chatGreeting = str(raw.chat_greeting);
  if (chatGreeting && chatGreeting.length > 300) err('chat_greeting', 'max 300 characters');

  const chatFaqs = [];
  if (!blank(raw.chat_faqs) && !Array.isArray(raw.chat_faqs)) {
    err('chat_faqs', 'a list like [{ "q": "Is there parking?", "a": "Yes, free." }]');
  } else if (Array.isArray(raw.chat_faqs)) {
    if (raw.chat_faqs.length > 30) err('chat_faqs', 'at most 30');
    raw.chat_faqs.forEach((f, i) => {
      const q = str(f?.q);
      const a = str(f?.a);
      if (!q || q.length > 200) err(`chat_faqs[${i}].q`, 'a question, max 200 characters');
      if (!a || a.length > 1000) err(`chat_faqs[${i}].a`, 'an answer, max 1000 characters');
      if (q && a) chatFaqs.push({ q, a });
    });
  }

  if (errors.length > 0) return { ok: false, errors, demo: null };

  return {
    ok: true,
    errors: [],
    demo: {
      name,
      slug,
      category,
      industry: CATEGORY_INFO[category].industry,
      city,
      country,
      timezone,
      currency,
      taxRateBp,
      address,
      mapsUrl,
      phone,
      whatsapp,
      instagram,
      logo,
      brandColor: brandColor ? brandColor.toLowerCase() : null,
      hours,
      services,
      staff,
      about: aboutRaw ?? defaultAbout(name, category, city),
      heroImage,
      tagline,
      highlights,
      chatGreeting: chatGreeting ?? defaultChatGreeting(name),
      chatFaqs: chatFaqs.length > 0 ? chatFaqs : DEFAULT_CHAT_FAQS,
    },
  };
}

/** The demo owner's sign-in email (a +tag of the founder's Gmail, never a real person). */
export function demoOwnerEmail(slug) {
  return `wapeeglobal+demo-${slug}@gmail.com`;
}
