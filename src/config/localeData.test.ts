import { describe, expect, it } from 'vitest';

import { countries } from './countries';
import { allCountries } from './localeData.generated';

/** B-002 regression: the country lists (onboarding, locations, phone codes) hold ISO 3166-1 countries only. */
describe('allCountries', () => {
  it('holds exactly the 249 ISO 3166-1 alpha-2 countries', () => {
    expect(allCountries).toHaveLength(249);
    expect(new Set(allCountries.map((c) => c.code)).size).toBe(249);
    for (const c of allCountries) expect(c.code).toMatch(/^[A-Z]{2}$/);
  });

  it('shows every country name once (one "United Kingdom", code GB)', () => {
    const names = allCountries.map((c) => c.name);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    expect(allCountries.filter((c) => c.name === 'United Kingdom')).toEqual([
      { code: 'GB', name: 'United Kingdom' },
    ]);
  });

  it('has no reserved, withdrawn or test codes', () => {
    const codes = new Set(allCountries.map((c) => c.code));
    for (const bad of [
      'UK',
      'EU',
      'EZ',
      'UN',
      'AC',
      'IC',
      'SU',
      'YU',
      'ZR',
      'DD',
      'XA',
      'XB',
      'XK',
      'QO',
      'ZZ',
    ]) {
      expect(codes.has(bad)).toBe(false);
    }
  });

  it('contains every country that has a currency/timezone preset', () => {
    const codes = new Set(allCountries.map((c) => c.code));
    expect(countries.filter((c) => !codes.has(c.code)).map((c) => c.code)).toEqual([]);
  });
});
