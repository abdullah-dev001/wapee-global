/** The FAQ questions, in page order. The page and its JSON-LD both read this list. */
import { holiday } from '../holiday.ts';
import { interpolate } from '../pricingModel.ts';
import type { PageContext } from './context.ts';

export type FaqItem = { q: string; a: string; xmas?: true };

export function faqItems(ctx: PageContext): FaqItem[] {
  const list = Object.values(ctx.s.faq.items);
  if (!holiday.on) return list;
  const date = new Date(holiday.endsAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const h = ctx.s.faq.holiday;
  const vars = { date, months: holiday.months, percent: holiday.percentOff, code: holiday.code };
  return [{ q: h.q, a: interpolate(h.a, vars), xmas: true }, ...list];
}
