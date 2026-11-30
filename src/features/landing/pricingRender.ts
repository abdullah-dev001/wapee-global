/**
 * HTML for the pricing section (plan cards, add-on rows, compare table), built in the browser
 * from `get_public_pricing()`. Inlined by the build script with the other landing scripts.
 */
import type en from './i18n/en.json';
import {
  addonAvailability,
  addonOffered,
  compareRows,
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
  strings: PricingStrings;
};

const CHECK_ICON =
  '<svg class="icon-check" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 6 9 17l-5-5"/></svg>';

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

function flatNote(plan: PublicPlan, s: PricingStrings): string {
  const notes: Record<string, string> = s.flatNote;
  const note = notes[plan.key];
  if (!note || plan.staffCap === null) return '';
  return `<p class="plan-flat">${t(note, { count: plan.staffCap })}</p>`;
}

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
  const amount = price.text;
  const yearly = money(plan.annualMinor, plan.currency, display, cfg).text;
  const billed =
    period === 'monthly'
      ? t(s.billedMonthly)
      : t(plan.perBranch ? s.billedYearlyPerBranch : s.billedYearly, { amount: yearly });
  const { inheritsFrom, features } = planHighlights(data.plans, index);
  const extras = data.addons
    .filter((a) => a.key in s.feature && addonOffered(a, plan))
    .map(
      (a) =>
        `<li class="addon-line">${t(s.addonFeature, { feature: interpolate(s.feature[a.key as DisplayFeature]) })}</li>`,
    );
  const checks = [
    `<li>${CHECK_ICON}<span>${staffLine(plan, s)}</span></li>`,
    `<li>${CHECK_ICON}<span>${locationLine(plan, s)}</span></li>`,
    inheritsFrom ? `<li class="inherit">${t(s.everythingIn, { plan: inheritsFrom })}</li>` : '',
    ...features.map((k) => `<li>${CHECK_ICON}<span>${featureLabel(k, s)}</span></li>`),
    ...extras,
  ].join('');
  const id = `plan-${escapeHtml(plan.key)}`;
  return `<article class="plan${popular ? ' plan-popular' : ''}" aria-labelledby="${id}">
  ${popular ? `<p class="plan-badge">${t(s.popular)}</p>` : ''}
  <h3 id="${id}" class="plan-name">${escapeHtml(plan.name)}</h3>
  <p class="plan-for">${forLine(plan, s)}</p>
  <p class="plan-price"><span class="plan-amount">${escapeHtml(amount)}</span> <span class="plan-unit">${t(plan.perBranch ? s.perBranchMonth : s.perMonth)}</span>${approxTag(price.approx)}</p>
  <p class="plan-billed">${billed}</p>
  ${flatNote(plan, s)}
  <a class="btn ${popular ? 'btn-primary' : 'btn-outline'} btn-block auth-out" href="${escapeHtml(planChoiceHref(cfg.signupPath, plan.key, period))}">${t(s.cta)}</a>
  <a class="btn ${popular ? 'btn-primary' : 'btn-outline'} btn-block auth-in" href="${escapeHtml(planChoiceHref(cfg.billingPath, plan.key, period))}">${t(s.ctaSignedIn)}</a>
  <ul class="checks">${checks}</ul>
</article>`;
}

export function addonsRows(
  data: PublicPricing,
  period: Period,
  display: DisplayCurrency,
  cfg: LandingConfig,
): string {
  const s = cfg.strings.addons;
  const descriptions: Record<string, string> = s.items;
  return data.addons
    .map((a) => {
      const { onlyOn, includedIn } = addonAvailability(a, data.plans);
      let where = onlyOn ? t(s.onlyOn, { plans: onlyOn.join(', ') }) : t(s.allPlans);
      if (includedIn.length > 0) where += `; ${t(s.includedIn, { plans: includedIn.join(', ') })}`;
      const m = money(
        period === 'monthly' ? a.monthlyMinor : a.annualMinor,
        a.currency,
        display,
        cfg,
      );
      const price =
        t(period === 'monthly' ? s.perMonth : s.perYear, { amount: m.text }) + approxTag(m.approx);
      return `<tr>
  <th scope="row" data-label="${t(s.name)}">${escapeHtml(a.name)}</th>
  <td data-label="${t(s.description)}">${descriptions[a.key] ? t(descriptions[a.key] ?? '') : ''}</td>
  <td data-label="${t(s.price)}" class="nowrap">${price}</td>
  <td data-label="${t(s.availability)}">${where}</td>
</tr>`;
    })
    .join('');
}

export function compareTable(data: PublicPricing, cfg: LandingConfig): string {
  const s = cfg.strings;
  const c = s.compare;
  const cell = (v: 'yes' | 'no' | 'addon'): string =>
    v === 'yes'
      ? `<td class="cell-yes">${CHECK_ICON}<span class="sr-only">${t(c.included)}</span></td>`
      : v === 'addon'
        ? `<td class="cell-addon">${t(c.addon)}</td>`
        : `<td class="cell-no"><span aria-hidden="true">–</span><span class="sr-only">${t(c.notIncluded)}</span></td>`;
  const head = data.plans.map((p) => `<th scope="col">${escapeHtml(p.name)}</th>`).join('');
  const staff = data.plans
    .map((p) => `<td>${p.staffCap === null ? t(c.unlimited) : String(p.staffCap)}</td>`)
    .join('');
  const locations = data.plans
    .map((p) => `<td>${p.maxBranches === null ? t(c.unlimited) : String(p.maxBranches)}</td>`)
    .join('');
  const rows = compareRows(data.plans, data.addons)
    .map((r) => {
      const label = r.label ? escapeHtml(r.label) : featureLabel(r.key as DisplayFeature, s);
      return `<tr><th scope="row">${label}</th>${r.cells.map(cell).join('')}</tr>`;
    })
    .join('');
  return `<table class="compare-table">
  <caption class="sr-only">${t(c.caption)}</caption>
  <thead><tr><th scope="col">${t(c.feature)}</th>${head}</tr></thead>
  <tbody>
    <tr><th scope="row">${t(c.staff)}</th>${staff}</tr>
    <tr><th scope="row">${t(c.locations)}</th>${locations}</tr>
    ${rows}
  </tbody>
</table>`;
}
