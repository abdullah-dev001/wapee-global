import { afterEach, describe, expect, it } from 'vitest';

import { loadNodeFs } from '@/test/nodeFs';

import { holiday } from './holiday';
import en from './i18n/en.json';
import { parsePublicPricing } from './pricingModel';
import { planCard, type LandingConfig } from './pricingRender';
import { type PageContext } from './render/context';
import { renderLanding } from './render/page';

const ctx: PageContext = {
  s: en,
  brandName: 'Brandname',
  supportEmail: 'help@example.com',
  siteUrl: 'https://example.com',
  year: 2030,
  paths: {
    login: '/login',
    signup: '/signup',
    terms: '/terms',
    privacy: '/privacy',
    refund: '/refund',
    dashboard: '/today',
    billing: '/settings/billing',
  },
};
const assets = {
  scriptSrc: '/assets/landing/landing.abc.js',
  fontCss: '',
  preloadFont: null,
  rpcUrl: 'https://ref.supabase.co/rest/v1/rpc/get_public_pricing',
  apiKey: 'publishable-key',
  sessionStorageKey: 'sb-ref-auth-token',
  authScript: 'function readStoredSession(){return null}function readSignedIn(){return null}',
};
const original = { ...holiday };
afterEach(() => Object.assign(holiday, original));

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('holiday offer code', () => {
  it('is configured: on, with the code customers type at checkout', () => {
    expect(holiday.on).toBe(true);
    expect(holiday.code).toBe('XMAS30');
  });

  it('shows the code in the offer bar, pricing line, Christmas FAQ and final scene', () => {
    const html = renderLanding(ctx, assets);
    const bar = html.match(/<a class="n-offer"[\s\S]*?<\/a>/)?.[0] ?? '';
    expect(text(bar)).toContain('Use code XMAS30 at checkout.');
    const sub = html.match(/<p class="n-lead n-pricing-sub">[\s\S]*?<\/p>/)?.[0] ?? '';
    expect(text(sub)).toContain('with code XMAS30');
    const faq = html.match(/<details class="n-qa n-xmas">[\s\S]*?<\/details>/)?.[0] ?? '';
    expect(text(faq)).toContain('Enter the code XMAS30 when you pay.');
    const scene = html.match(/<section class="n-xmas n-cta-x"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(text(scene)).toContain('Use code XMAS30.');
    expect(html).toContain('"code":"XMAS30"');
    // The FAQ schema carries the same Christmas answer.
    expect(html).toMatch(/id="ld-faq" data-xmas="1"/);
    expect(html).toContain('Enter the code XMAS30 when you pay.');
  });

  it('every place the code appears is a holiday-only part the client removes after endsAt', () => {
    const html = renderLanding(ctx, assets);
    // Outside the offer bar, the config and the schema, the code only sits inside .n-xmas parts.
    const body = html
      .replace(/<script[\s\S]*?<\/script>/g, '')
      .replace(/<a class="n-offer"[\s\S]*?<\/a>/, '')
      .replace(/<span class="n-xmas">[\s\S]*?<\/span>/g, '')
      .replace(/<details class="n-qa n-xmas">[\s\S]*?<\/details>/g, '')
      .replace(/<section class="n-xmas n-cta-x"[\s\S]*?<\/section>/g, '');
    expect(body).not.toContain('XMAS30');
  });

  it('is gone from the page when the offer is off', () => {
    holiday.on = false;
    const html = renderLanding(ctx, assets);
    expect(html).not.toContain('XMAS30');
    expect(html).not.toContain('n-xmas');
    expect(html).not.toContain('data-xmas');
    expect(html).not.toMatch(/Christmas/i);
  });

  it('the browser script removes the holiday parts and the Christmas schema entry', async () => {
    const nodeFs = await loadNodeFs();
    const src = nodeFs.readFileSync(
      nodeFs.join(nodeFs.root, 'src/features/landing/landingClient.ts'),
      'utf8',
    );
    expect(src).toContain("document.querySelectorAll('.n-xmas').forEach((el) => el.remove())");
    expect(src).toContain("byId('offer-bar')?.remove()");
    expect(src).toContain('mainEntity?.shift()');
  });
});

describe('plan cards under the offer', () => {
  const pricing = parsePublicPricing({
    plans: [
      {
        key: 'team',
        name: 'Team',
        staff_cap: 5,
        max_branches: 1,
        priced_per_branch: false,
        features: {},
        price_monthly_minor: 4000,
        price_annual_minor: 40000,
        currency: 'USD',
      },
    ],
    addons: [],
  });
  if (!pricing) throw new Error('fixture');
  const cfg = (endsAt: string): LandingConfig => ({
    rpcUrl: '',
    apiKey: '',
    locale: 'en',
    signupPath: '/signup',
    billingPath: '/settings/billing',
    jsonLd: {},
    offer: { code: 'XMAS30', percentOff: 30, months: 3, endsAt },
    strings: en.pricing,
  });
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const past = new Date(Date.now() - 86_400_000).toISOString();

  it('monthly: discounted price, the old price and "With code XMAS30" under it', () => {
    const html = planCard(pricing, 0, 'monthly', 'USD', cfg(future));
    expect(text(html)).toContain('$28');
    expect(html).toContain('<s class="n-plan-old">$40</s>');
    expect(html).toContain('<p class="n-plan-code">With code XMAS30</p>');
  });

  it('yearly and after endsAt: no discount and no code', () => {
    expect(planCard(pricing, 0, 'yearly', 'USD', cfg(future))).not.toContain('XMAS30');
    const after = planCard(pricing, 0, 'monthly', 'USD', cfg(past));
    expect(after).not.toContain('XMAS30');
    expect(after).not.toContain('n-plan-old');
  });

  it('plan links keep ?plan=&interval= and the signed-in variant goes to billing', () => {
    const html = planCard(pricing, 0, 'monthly', 'USD', cfg(future));
    expect(html).toContain('href="/signup?plan=team&amp;interval=month"');
    expect(html).toContain('auth-in" href="/settings/billing?plan=team&amp;interval=month"');
  });
});
