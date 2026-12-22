/**
 * Browser script for the static landing page (/). The build script strips the types,
 * inlines `pricingModel.ts`, `displayCurrency.ts` and `pricingRender.ts` in place of the
 * imports and writes one classic script.
 * Keep it dependency-free: no React, no Supabase client (one GET to a public RPC).
 *
 * Prices are never in this file or the HTML: they come from `get_public_pricing()`.
 */
import {
  currencyDigits,
  escapeHtml,
  formatAmount,
  interpolate,
  parsePublicPricing,
  yearlyMonthsFree,
  type Period,
  type PublicPricing,
} from './pricingModel.ts';
import {
  browserTimeZone,
  displayAmount,
  initialCurrency,
  safeLocalStorage,
  storeCurrency,
  type DisplayCurrency,
} from './displayCurrency.ts';
import { planCard, type LandingConfig } from './pricingRender.ts';

const FETCH_TIMEOUT_MS = 10_000;
function byId<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function readConfig(): LandingConfig | null {
  try {
    const el = byId('landing-config');
    return el?.textContent ? (JSON.parse(el.textContent) as LandingConfig) : null;
  } catch {
    return null;
  }
}

async function fetchPricing(cfg: LandingConfig): Promise<PublicPricing> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    // GET (the function is STABLE): cacheable, no body, anon key only.
    const res = await fetch(cfg.rpcUrl, {
      headers: { apikey: cfg.apiKey, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`pricing ${res.status}`);
    const parsed = parsePublicPricing(await res.json());
    if (!parsed) throw new Error('pricing payload');
    return parsed;
  } finally {
    window.clearTimeout(timer);
  }
}

function updateJsonLd(data: PublicPricing, cfg: LandingConfig): void {
  const el = byId('ld-json');
  if (!el) return;
  const offers = data.plans.map((p) => ({
    '@type': 'Offer',
    name: p.name,
    price: (p.monthlyMinor / 10 ** currencyDigits(p.currency)).toFixed(currencyDigits(p.currency)),
    priceCurrency: p.currency,
    category: 'subscription',
  }));
  el.textContent = JSON.stringify({ ...cfg.jsonLd, offers });
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------
function setupMenu(): void {
  const button = byId<HTMLButtonElement>('menu-button');
  const nav = byId('site-nav');
  if (!button || !nav) return;
  const set = (open: boolean) => {
    button.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
  };
  button.addEventListener('click', () => set(button.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('a')) set(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('open')) {
      set(false);
      button.focus();
    }
  });
}

/** Set by setupPricing: draws the plan cards and team price again. */
let rerenderPricing: (() => void) | null = null;

/** The Christmas question is the first FAQ entry in the schema; remove it with the offer. */
function dropXmasFaqSchema(): void {
  const el = byId('ld-faq');
  if (!el || !el.dataset.xmas) return;
  try {
    const ld = JSON.parse(el.textContent ?? '{}') as { mainEntity?: unknown[] };
    ld.mainEntity?.shift();
    el.textContent = JSON.stringify(ld);
    delete el.dataset.xmas;
  } catch {
    // Malformed schema: leave it as it is.
  }
}

/** The offer is over: drop every holiday part and show the plain wording. */
function endOffer(): void {
  document.querySelectorAll('.n-xmas').forEach((el) => el.remove());
  document.querySelectorAll('.n-normal').forEach((el) => el.removeAttribute('hidden'));
  byId('offer-bar')?.remove();
  dropXmasFaqSchema();
  rerenderPricing?.();
}

function setupHero(): void {
  const board = byId('hero-board');
  const booking = byId('hero-new-booking');
  const booked = byId('hero-booked');
  if (!board || !booking || !booked) return;
  const buttons = Array.from(board.querySelectorAll<HTMLButtonElement>('[data-slot]'));
  const template = booked.dataset.template ?? '';
  for (const b of buttons) {
    b.addEventListener('click', () => {
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
      // 68 px per hour, the grid starts at 9:00.
      booking.style.transform = `translateY(${(Number(b.dataset.slot) - 9) * 68}px)`;
      booked.textContent = template.replace('{{time}}', b.dataset.label ?? '');
    });
  }
}

function setupOffer(): void {
  const bar = byId('offer-bar');
  const pill = byId('offer-countdown');
  if (!bar || !pill) return endOffer();
  const ends = Date.parse(bar.dataset.ends ?? '');
  let t: Record<string, string | undefined> = {};
  try {
    t = JSON.parse(bar.dataset.strings ?? '{}') as Record<string, string | undefined>;
  } catch {
    // no strings: the bar is removed below
  }
  const endsIn = t.endsIn;
  if (!Number.isFinite(ends) || !endsIn) return endOffer();
  const unit = (n: number, one?: string, other?: string) =>
    ((n === 1 ? one : other) ?? '').replace('{{n}}', String(n));
  const tick = () => {
    const mins = Math.floor((ends - Date.now()) / 60000);
    if (mins < 0) return endOffer();
    const days = Math.floor(mins / 1440);
    const hours = Math.floor((mins % 1440) / 60);
    const time =
      days > 0
        ? `${unit(days, t.dayOne, t.dayOther)} ${unit(hours, t.hourOne, t.hourOther)}`
        : `${unit(hours, t.hourOne, t.hourOther)} ${unit(mins % 60, t.minuteOne, t.minuteOther)}`;
    pill.textContent = endsIn.replace('{{time}}', time);
    pill.hidden = false;
    window.setTimeout(tick, 60000);
  };
  tick();
}

/** Pause the CTA scene's animation while it is off screen. */
function setupScene(): void {
  const scene = document.querySelector<HTMLElement>('[data-anim]');
  if (!scene || typeof IntersectionObserver === 'undefined') return;
  new IntersectionObserver((entries) => {
    for (const e of entries) scene.classList.toggle('n-off', !e.isIntersecting);
  }).observe(scene);
}

function setupRoles(): void {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-role]'));
  for (const b of buttons) {
    b.addEventListener('click', () => {
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
    });
  }
}

function setupSteps(): void {
  const steps = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-step]'));
  const panels = Array.from(document.querySelectorAll<HTMLElement>('[data-step-panel]'));
  for (const b of steps) {
    b.addEventListener('click', () => {
      for (const o of steps) o.setAttribute('aria-expanded', String(o === b));
      for (const pnl of panels) pnl.hidden = pnl.dataset.stepPanel !== b.dataset.step;
    });
  }
}

const ADDON_ICONS: Record<string, string> = {
  packages: '<path d="m12 3 9 4.5-9 4.5-9-4.5zM3 12l9 4.5 9-4.5M3 16.5 12 21l9-4.5"/>',
  inventory: '<path d="M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/>',
  files_photos: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.7"/><path d="m4 18 5-4.5 3.5 3 3-2.5 4.5 4"/>',
  forms_consent: '<path d="M6 2.5h8l4.5 4.5v14.5H6z"/><path d="m9 14.5 2 2 4-4"/>',
  client_portal: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  custom_roles: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3.5"/>',
};
const ADDON_TONES = [
  { bg: '#e3f3ef', fg: '#0b7a75' },
  { bg: '#f2f9d6', fg: '#6b8a00' },
  { bg: '#e5eef8', fg: '#2b5f8a' },
];

function setupPricing(cfg: LandingConfig): void {
  const plansEl = byId('plans');
  const errorEl = byId('pricing-error');
  const region = byId('pricing-region');
  const toggles = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-period]'));
  const saveEl = byId('yearly-save');
  const currencyToggles = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-currency]'),
  );
  const noteEl = byId('currency-note');
  const fineprintEl = byId('pricing-fineprint');
  const storage = safeLocalStorage();
  let period: Period = 'monthly';
  // Decided before the prices arrive, so the first prices drawn are already in this currency.
  let display: DisplayCurrency = initialCurrency(storage, browserTimeZone());
  let data: PublicPricing | null = null;

  const renderCurrencyChrome = () => {
    for (const b of currencyToggles)
      b.setAttribute('aria-pressed', String(b.dataset.currency === display));
    // Billing currency = the plans' own (USD today). A note only when something was converted.
    const billing = data?.plans[0]?.currency ?? null;
    const converted = billing !== null && displayAmount(0, billing, display).converted;
    if (noteEl) {
      noteEl.textContent = converted
        ? interpolate(cfg.strings.currencyNote, { billing: billing ?? '', display })
        : '';
      noteEl.hidden = !converted;
    }
    if (fineprintEl)
      fineprintEl.textContent = converted ? cfg.strings.fineprintConverted : cfg.strings.fineprint;
  };

  /** The team price in the number card; the holiday price while the offer runs. */
  const renderTeamPrice = (failed = false) => {
    const card = byId('team-card');
    const now = byId('team-now');
    const was = byId('team-was');
    if (!card || !now || !was) return;
    const team = data?.plans.find((p) => p.key === 'team');
    if (!team) {
      if (failed) {
        now.classList.remove('n-skel');
        now.textContent = now.dataset.fail ?? '';
      }
      return;
    }
    const pct = Number(card.dataset.pct);
    const endsAt = Date.parse(card.dataset.ends ?? '');
    const offer = pct > 0 && Number.isFinite(endsAt) && Date.now() < endsAt;
    const fmt = (minor: number) => {
      const shown = displayAmount(minor, team.currency, display);
      return formatAmount(shown.amountMinor, shown.currency, cfg.locale);
    };
    now.classList.remove('n-skel');
    now.textContent = fmt(offer ? Math.round((team.monthlyMinor * (100 - pct)) / 100) : team.monthlyMinor);
    was.textContent = offer ? fmt(team.monthlyMinor) : '';
    was.hidden = !offer;
  };

  const renderAddonGrid = () => {
    const grid = byId('n-addons-grid');
    if (!grid || !data) return;
    const s = cfg.strings.addons;
    const items: Record<string, string | undefined> = s.items;
    grid.innerHTML = data.addons
      .map((a, i) => {
        const tone = ADDON_TONES[i % ADDON_TONES.length];
        const shown = displayAmount(a.monthlyMinor, a.currency, display);
        const price = interpolate(s.perMonth, {
          amount: formatAmount(shown.amountMinor, shown.currency, cfg.locale),
        });
        const path = ADDON_ICONS[a.key] ?? ADDON_ICONS.packages;
        return `<div class="n-addon"><span class="n-addon-ic" style="background:${tone?.bg}"><svg viewBox="0 0 24 24" width="27" height="27" fill="none" stroke="${tone?.fg}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg></span><div><h3>${escapeHtml(a.name)}</h3><p>${escapeHtml(items[a.key] ?? '')}</p><span class="n-addon-price">${escapeHtml(price)}</span></div></div>`;
      })
      .join('');
    grid.setAttribute('aria-busy', 'false');
  };

  const render = () => {
    renderCurrencyChrome();
    renderTeamPrice();
    renderAddonGrid();
    if (!data || !plansEl) return;
    plansEl.innerHTML = data.plans
      .map((_, i) => planCard(data as PublicPricing, i, period, display, cfg))
      .join('');
    for (const b of toggles) b.setAttribute('aria-pressed', String(b.dataset.period === period));
  };
  rerenderPricing = render;
  renderCurrencyChrome();

  const load = async () => {
    region?.setAttribute('aria-busy', 'true');
    errorEl?.setAttribute('hidden', '');
    document.body.classList.remove('pricing-failed');
    document.body.classList.add('pricing-loading');
    try {
      data = await fetchPricing(cfg);
      const free = yearlyMonthsFree(data.plans);
      if (saveEl) {
        saveEl.textContent = free ? interpolate(cfg.strings.yearlySave, { count: free }) : '';
        saveEl.hidden = !free;
      }
      render();
      updateJsonLd(data, cfg);
      document.querySelector('.loading-label')?.remove();
      document.body.classList.remove('pricing-loading');
    } catch {
      renderTeamPrice(true);
      const grid = byId('n-addons-grid');
      if (grid) {
        grid.innerHTML = `<p class="n-addons-err">${escapeHtml(cfg.strings.error)}</p>`;
        grid.setAttribute('aria-busy', 'false');
      }
      document.body.classList.remove('pricing-loading');
      document.body.classList.add('pricing-failed');
      errorEl?.removeAttribute('hidden');
    } finally {
      region?.setAttribute('aria-busy', 'false');
    }
  };

  for (const b of toggles) {
    b.addEventListener('click', () => {
      const next = b.dataset.period === 'yearly' ? 'yearly' : 'monthly';
      if (next === period) return;
      period = next;
      render();
    });
  }
  for (const b of currencyToggles) {
    b.addEventListener('click', () => {
      const next: DisplayCurrency = b.dataset.currency === 'AED' ? 'AED' : 'USD';
      if (next === display) return;
      display = next;
      storeCurrency(storage, next);
      render();
    });
  }
  byId('pricing-retry')?.addEventListener('click', () => void load());
  void load();
}

function boot(): void {
  const cfg = readConfig();
  setupMenu();
  setupOffer();
  setupHero();
  setupRoles();
  setupScene();
  setupSteps();
  if (cfg) setupPricing(cfg);
  else document.body.classList.add('pricing-failed');
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}
