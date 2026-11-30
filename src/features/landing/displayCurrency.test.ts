import { describe, expect, it } from 'vitest';

import {
  AED_PER_USD,
  CURRENCY_STORAGE_KEY,
  currencyForTimeZone,
  displayAmount,
  initialCurrency,
  readStoredCurrency,
  storeCurrency,
  usdMinorToAedMinor,
} from './displayCurrency';
import en from './i18n/en.json';
import { parsePublicPricing, perMonthMinor } from './pricingModel';
import { addonsRows, planCard, type LandingConfig } from './pricingRender';

const usd = (major: number) => major * 100;
const aed = (minor: number) => minor / 100;

/** Launch prices (USD, yearly = 10x) -> expected whole AED. */
const PLANS: [key: string, monthly: number, aedMonthly: number, aedYearly: number][] = [
  ['solo', 15, 55, 551],
  ['team', 39, 143, 1432],
  ['business', 79, 290, 2901],
];
const ADDONS: [key: string, monthly: number, aedMonthly: number, aedYearly: number][] = [
  ['packages', 9, 33, 331],
  ['inventory', 9, 33, 331],
  ['files_photos', 9, 33, 331],
  ['forms_consent', 12, 44, 441],
  ['client_portal', 12, 44, 441],
  ['custom_roles', 10, 37, 367],
];

describe('USD -> AED conversion (display only)', () => {
  it('uses the pegged rate', () => {
    expect(AED_PER_USD).toBe(3.6725);
  });

  it.each([...PLANS, ...ADDONS])(
    '%s: $%i -> AED %i / month, AED %i / year',
    (_key, monthly, aedMonthly, aedYearly) => {
      expect(aed(usdMinorToAedMinor(usd(monthly)))).toBe(aedMonthly);
      expect(aed(usdMinorToAedMinor(usd(monthly * 10)))).toBe(aedYearly);
    },
  );

  it('yearly per-month headline converts the per-month USD amount', () => {
    // $150 / 12 = $12.50 -> 45.9 -> 46; $390 / 12 = $32.50 -> 119.36 -> 119; $790 / 12 -> 242.
    const perMonth = (annual: number) =>
      aed(
        usdMinorToAedMinor(perMonthMinor({ monthlyMinor: 0, annualMinor: usd(annual) }, 'yearly')),
      );
    expect([150, 390, 790].map(perMonth)).toEqual([46, 119, 242]);
  });

  it('rounds to the nearest whole dirham, half up, and always lands on whole AED', () => {
    expect(usdMinorToAedMinor(0)).toBe(0);
    expect(usdMinorToAedMinor(1)).toBe(0); // 0.036725
    expect(usdMinorToAedMinor(usd(2))).toBe(700); // 7.345 -> 7
    expect(usdMinorToAedMinor(usd(10))).toBe(3700); // 36.725 -> 37
    for (let m = 0; m < 20000; m += 37) expect(usdMinorToAedMinor(m) % 100).toBe(0);
  });

  it('only converts USD, and only in AED mode', () => {
    expect(displayAmount(3900, 'USD', 'USD')).toEqual({
      amountMinor: 3900,
      currency: 'USD',
      converted: false,
    });
    expect(displayAmount(3900, 'USD', 'AED')).toEqual({
      amountMinor: 14300,
      currency: 'AED',
      converted: true,
    });
    expect(displayAmount(3900, 'EUR', 'AED')).toEqual({
      amountMinor: 3900,
      currency: 'EUR',
      converted: false,
    });
  });
});

describe('which currency a visitor sees first', () => {
  const store = (value: string | null) => ({ getItem: () => value });
  const throwing = {
    getItem: (): string | null => {
      throw new Error('SecurityError');
    },
    setItem: (): void => {
      throw new Error('QuotaExceededError');
    },
  };

  it('Asia/Dubai -> AED, Asia/Karachi -> USD, unknown -> USD', () => {
    expect(currencyForTimeZone('Asia/Dubai')).toBe('AED');
    expect(currencyForTimeZone('Asia/Karachi')).toBe('USD');
    expect(currencyForTimeZone('Europe/London')).toBe('USD');
    expect(currencyForTimeZone(null)).toBe('USD');
    expect(currencyForTimeZone(undefined)).toBe('USD');
  });

  it('a stored choice overrides the time zone', () => {
    expect(initialCurrency(store('USD'), 'Asia/Dubai')).toBe('USD');
    expect(initialCurrency(store('AED'), 'Asia/Karachi')).toBe('AED');
  });

  it('ignores a bad stored value and falls back to the time zone', () => {
    expect(initialCurrency(store('aed'), 'Asia/Karachi')).toBe('USD');
    expect(initialCurrency(store('EUR'), 'Asia/Dubai')).toBe('AED');
    expect(initialCurrency(store(null), 'Asia/Dubai')).toBe('AED');
    expect(initialCurrency(null, 'Asia/Dubai')).toBe('AED');
  });

  it('a throwing localStorage does not break anything', () => {
    expect(readStoredCurrency(throwing)).toBeNull();
    expect(initialCurrency(throwing, 'Asia/Dubai')).toBe('AED');
    expect(initialCurrency(throwing, 'Asia/Karachi')).toBe('USD');
    expect(() => storeCurrency(throwing, 'AED')).not.toThrow();
    expect(() => storeCurrency(null, 'AED')).not.toThrow();
  });

  it('saves the choice under its key', () => {
    const saved: Record<string, string> = {};
    storeCurrency({ setItem: (k, v) => (saved[k] = v) }, 'AED');
    expect(saved).toEqual({ [CURRENCY_STORAGE_KEY]: 'AED' });
  });
});

describe('rendered prices', () => {
  const pricing = parsePublicPricing({
    plans: PLANS.map(([key, monthly], i) => ({
      key,
      name: key,
      staff_cap: [1, 5, null][i],
      max_branches: [1, 1, null][i],
      priced_per_branch: key === 'business',
      features: {},
      price_monthly_minor: usd(monthly),
      price_annual_minor: usd(monthly * 10),
      currency: 'USD',
    })),
    addons: ADDONS.map(([key, monthly]) => ({
      key,
      name: key,
      available_plans: null,
      price_monthly_minor: usd(monthly),
      price_annual_minor: usd(monthly * 10),
      currency: 'USD',
    })),
  });
  if (!pricing) throw new Error('fixture');
  const cfg: LandingConfig = {
    rpcUrl: '',
    apiKey: '',
    locale: 'en',
    signupPath: '/signup',
    billingPath: '/settings/billing',
    jsonLd: {},
    strings: en.pricing,
  };
  const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const team = (display: 'USD' | 'AED', period: 'monthly' | 'yearly' = 'monthly') =>
    plain(planCard(pricing, 1, period, display, cfg));

  it('AED mode: big AED amount with the USD price next to it', () => {
    expect(team('AED')).toMatch(/AED\s143 \/ month ≈ \$39 /);
    expect(team('AED', 'yearly')).toMatch(
      /AED\s119 \/ month ≈ \$32\.50 .*Billed AED\s1,432 per year/,
    );
  });

  it('USD mode: no AED and no approximation', () => {
    expect(team('USD')).toMatch(/\$39 \/ month/);
    expect(team('USD')).not.toMatch(/AED|≈/);
  });

  it('the Team plan carries the flat-price line in both modes; the others do not', () => {
    const line = 'One flat price for up to 5 staff — no per-staff fees, no commission.';
    expect(team('USD')).toContain(line);
    expect(team('AED')).toContain(line);
    expect(plain(planCard(pricing, 0, 'monthly', 'AED', cfg))).not.toContain('flat price');
    expect(plain(planCard(pricing, 2, 'monthly', 'AED', cfg))).not.toContain('flat price');
  });

  it('add-ons follow the currency', () => {
    const rows = plain(addonsRows(pricing, 'monthly', 'AED', cfg));
    expect(rows).toMatch(/AED\s44 \/ month ≈ \$12 /);
    expect(plain(addonsRows(pricing, 'yearly', 'AED', cfg))).toMatch(/AED\s331 \/ year ≈ \$90 /);
    expect(plain(addonsRows(pricing, 'monthly', 'USD', cfg))).not.toMatch(/AED/);
  });
});
