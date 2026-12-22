/**
 * The pricing section SHELL: toggle, skeletons, error box and empty tables. It holds
 * no price at all; `landingClient.ts` fills it from `get_public_pricing()`.
 */
import { DISPLAY_CURRENCIES } from '../displayCurrency.ts';
import { holiday } from '../holiday.ts';
import { attr, tx, type PageContext } from './context.ts';

const SKELETON_PLANS = 3;

function planSkeleton(): string {
  return `<div class="n-plan n-plan-skel" aria-hidden="true">
  <div class="skeleton sk-title"></div><div class="skeleton sk-line"></div>
  <div class="skeleton sk-price"></div><div class="skeleton sk-btn"></div>
  <div class="skeleton sk-line"></div><div class="skeleton sk-line"></div><div class="skeleton sk-line"></div>
</div>`;
}

export function pricing(ctx: PageContext): string {
  const p = ctx.s.pricing;
  const email = `<a href="mailto:${attr(ctx.supportEmail)}">${attr(ctx.supportEmail)}</a>`;
  const plansSkeleton = Array.from({ length: SKELETON_PLANS }, planSkeleton).join('');
  const on = holiday.on;
  const normal = tx(ctx, p.subtitle);
  const sub = on
    ? `<span class="n-xmas">${tx(ctx, p.holidaySubtitle, { percent: holiday.percentOff, months: holiday.months, code: holiday.code })}</span><span class="n-normal" hidden>${normal}</span>`
    : `<span class="n-normal">${normal}</span>`;
  return `<section id="pricing" class="n-pricing" aria-labelledby="pricing-title">
<div class="n-pricing-in">
  <h2 id="pricing-title" class="n-h2 n-pricing-h">${tx(ctx, p.title)}</h2>
  <p class="n-lead n-pricing-sub">${sub}</p>
  <div class="n-toggle-row">
    <div class="n-seg" role="group" aria-label="${tx(ctx, p.billing)}">
      <button type="button" data-period="monthly" aria-pressed="true">${tx(ctx, p.monthly)}</button>
      <button type="button" data-period="yearly" aria-pressed="false">${tx(ctx, p.yearly)} <span class="save" id="yearly-save" hidden></span></button>
    </div>
    <div class="n-seg" role="group" aria-label="${tx(ctx, p.currency)}">
      ${DISPLAY_CURRENCIES.map(
        (c, i) =>
          `<button type="button" data-currency="${attr(c)}" aria-pressed="${i === 0}">${attr(c)}</button>`,
      ).join('')}
    </div>
  </div>
  <div id="pricing-error" class="pricing-error" role="alert" hidden>
    <p><strong>${tx(ctx, p.error)}</strong></p>
    <p>${tx(ctx, p.errorHelp, { email: '__EMAIL__' }).replace('__EMAIL__', email)}</p>
    <button class="btn btn-primary" id="pricing-retry" type="button">${tx(ctx, p.retry)}</button>
  </div>
  <noscript><div class="pricing-error"><p>${tx(ctx, p.errorHelp, { email: '__EMAIL__' }).replace('__EMAIL__', email)}</p></div></noscript>
  <div id="pricing-region" aria-live="polite" aria-busy="true">
    <p class="sr-only loading-label">${tx(ctx, p.loading)}</p>
    <div class="n-plans" id="plans">${plansSkeleton}</div>
  </div>
  <p class="currency-note" id="currency-note" hidden></p>
  <p class="fineprint" id="pricing-fineprint">${tx(ctx, p.fineprint)}</p>
</div>
</section>`;
}
