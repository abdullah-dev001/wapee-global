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
import { addonsRows, compareTable, planCard, type LandingConfig } from './pricingRender.ts';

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

function setupPricing(cfg: LandingConfig): void {
  const plansEl = byId('plans');
  const addonsEl = byId('addons-body');
  const compareEl = byId('compare');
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

  const render = () => {
    renderCurrencyChrome();
    if (!data || !plansEl) return;
    plansEl.innerHTML = data.plans
      .map((_, i) => planCard(data as PublicPricing, i, period, display, cfg))
      .join('');
    if (addonsEl) addonsEl.innerHTML = addonsRows(data, period, display, cfg);
    for (const b of toggles) b.setAttribute('aria-pressed', String(b.dataset.period === period));
  };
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
      if (compareEl) compareEl.innerHTML = compareTable(data, cfg);
      updateJsonLd(data, cfg);
      document.querySelector('.loading-label')?.remove();
      document.body.classList.remove('pricing-loading');
    } catch {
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
  if (cfg) setupPricing(cfg);
  else document.body.classList.add('pricing-failed');
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}
