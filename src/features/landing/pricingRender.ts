/**
 * HTML for the pricing section (plan cards, add-on rows, compare table), built in the browser
 * from `get_public_pricing()`. Inlined by the build script with the other landing scripts.
 */
import type en from './i18n/en.json';
import {
  escapeHtml,
  formatAmount,
  interpolate,
  perMonthMinor,
  planChoiceHref,
  planHighlights,
  POPULAR_PLAN,
  type DisplayFeature,
  type Period,
  type PublicPlan,
  type PublicPricing,
} from './pricingModel.ts';
import { displayAmount, type DisplayCurrency } from './displayCurrency.ts';

type PricingStrings = (typeof en)['pricing'];

/** Written by the build script into `<script type="application/json" id="landing-config">`. */
export type LandingConfig = {
  rpcUrl: string;
  apiKey: string;
  locale: string;
  signupPath: string;
  /** Where a signed-in visitor's plan button goes (the app's Billing screen). */
  billingPath: string;
  jsonLd: Record<string, unknown>;
  /** Holiday discount on monthly plans; absent when no offer runs. */
  offer?: { code: string; percentOff: number; months: number; endsAt: string };
  strings: PricingStrings;
};

const CHECK_ICON =
  '<svg class="n-ck" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 6 9 17l-5-5"/></svg>';

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
export function t(template: string, vars?: Record<string, string | number>): string {
  return escapeHtml(interpolate(template, vars));
}

function staffLine(plan: PublicPlan, s: PricingStrings): string {
  if (plan.staffCap === null) return t(s.staff.unlimited);
  if (plan.staffCap === 1) return t(s.staff.one);
  return t(s.staff.upTo, { count: plan.staffCap });
}

function locationLine(plan: PublicPlan, s: PricingStrings): string {
  if (plan.perBranch) return t(s.locations.perBranch);
  if (plan.maxBranches === 1) return t(s.locations.one);
  if (plan.maxBranches === null) return t(s.locations.perBranch);
  return t(s.locations.upTo, { count: plan.maxBranches });
}

function forLine(plan: PublicPlan, s: PricingStrings): string {
  const lines: Record<string, string> = s.for;
  return lines[plan.key] ? t(lines[plan.key] ?? '') : '';
}

function featureLabel(key: DisplayFeature, s: PricingStrings): string {
  return t(s.feature[key]);
}

/** A price in the display currency, plus the original ("≈ <USD price>") when it was converted. */
function money(
  amountMinor: number,
  currency: string,
  display: DisplayCurrency,
  cfg: LandingConfig,
): { text: string; approx: string } {
  const shown = displayAmount(amountMinor, currency, display);
  return {
    text: formatAmount(shown.amountMinor, shown.currency, cfg.locale),
    approx: shown.converted
      ? t(cfg.strings.approx, { amount: formatAmount(amountMinor, currency, cfg.locale) })
      : '',
  };
}

function approxTag(approx: string): string {
  return approx ? ` <span class="price-approx">${approx}</span>` : '';
}

const PLAN_LINES = 4;

export function planCard(
  data: PublicPricing,
  index: number,
  period: Period,
  display: DisplayCurrency,
  cfg: LandingConfig,
): string {
  const s = cfg.strings;
  const plan = data.plans[index];
  if (!plan) return '';
  const popular = plan.key === POPULAR_PLAN;
  const price = money(perMonthMinor(plan, period), plan.currency, display, cfg);
  const offer =
    cfg.offer && period === 'monthly' && Date.now() < Date.parse(cfg.offer.endsAt) ? cfg.offer : null;
  const unit = plan.perBranch ? s.unitMonthBranch : s.unitMonth;
  let big = escapeHtml(price.text);
  let old = '';
  let below = `<p class="n-plan-per">${t(unit)}${approxTag(price.approx)}</p><p class="n-plan-billed">${
    period === 'monthly'
      ? t(s.billedMonthly)
      : t(plan.perBranch ? s.billedYearlyPerBranch : s.billedYearly, {
          amount: money(plan.annualMinor, plan.currency, display, cfg).text,
        })
  }</p>`;
  if (offer) {
    const disc = money(
      Math.round((plan.monthlyMinor * (100 - offer.percentOff)) / 100),
      plan.currency,
      display,
      cfg,
    );
    big = escapeHtml(disc.text);
    old = `<s class="n-plan-old">${escapeHtml(price.text)}</s>`;
    below = `<p class="n-plan-per">${t(s.offerThen, { unit: interpolate(unit), months: offer.months, normal: price.text })}${approxTag(disc.approx)}</p><p class="n-plan-code">${t(s.offerCode, { code: offer.code })}</p>`;
  }
  const { features } = planHighlights(data.plans, index);
  const lines = [staffLine(plan, s), locationLine(plan, s), ...features.map((k) => featureLabel(k, s))]
    .slice(0, PLAN_LINES)
    .map((l) => `<li>${CHECK_ICON}<span>${l}</span></li>`)
    .join('');
  const id = `plan-${escapeHtml(plan.key)}`;
  const btn = popular ? 'n-btn-lime' : 'n-btn';
  return `<article class="n-plan${popular ? ' n-plan-dark' : ''}" aria-labelledby="${id}">
  <h3 id="${id}" class="n-plan-name">${escapeHtml(plan.name)}</h3>
  ${offer ? `<span class="n-plan-badge">${t(s.offerBadge, { percent: offer.percentOff })}</span>` : ''}
  <p class="n-plan-for">${forLine(plan, s)}</p>
  <p class="n-plan-price"><span class="n-plan-amount">${big}</span>${old}</p>
  ${below}
  <ul class="n-plan-list">${lines}</ul>
  <a class="${btn} n-plan-cta auth-out" href="${escapeHtml(planChoiceHref(cfg.signupPath, plan.key, period))}">${t(s.cta)}</a>
  <a class="${btn} n-plan-cta auth-in" href="${escapeHtml(planChoiceHref(cfg.billingPath, plan.key, period))}">${t(s.ctaSignedIn)}</a>
</article>`;
}
