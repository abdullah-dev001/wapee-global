/** Static content sections of the landing page (everything except pricing). */
import { attr, tx, type PageContext } from './context.ts';
import { newHero } from './heroSection.ts';
import { newFeatures, newWho } from './bentoSections.ts';
import { faqItems } from './faqItems.ts';
import { newCta } from './ctaSection.ts';

export const hero = newHero;

export const who = newWho;

export const features = newFeatures;

export function faq(ctx: PageContext): string {
  const q = ctx.s.faq;
  const items = faqItems(ctx)
    .map(
      (item) =>
        `<details class="n-qa${item.xmas ? ' n-xmas' : ''}"><summary>${tx(ctx, item.q)}<span class="n-plus" aria-hidden="true">+</span></summary><p>${tx(ctx, item.a)}</p></details>`,
    )
    .join('');
  const mail = attr(ctx.supportEmail);
  return `<section id="faq" class="n-faq" aria-labelledby="faq-title">
<div class="n-faq-row">
<div><h2 id="faq-title" class="n-h2">${tx(ctx, q.title)}</h2><p class="n-faq-more">${tx(ctx, q.more)}<br><a href="mailto:${mail}">${mail}</a></p></div>
<div>${items}</div>
</div>
</section>`;
}

export const ctaBand = newCta;
