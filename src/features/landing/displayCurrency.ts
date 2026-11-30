/**
 * Display-only currency for the landing page. Pure, NO imports: the build script inlines this
 * file (types stripped) into the page's browser script, and vitest imports it directly.
 *
 * Billing is ALWAYS in the plan's own currency (USD, charged by Polar). AED is a reference
 * amount shown to UAE visitors; nothing here touches checkout or the stored prices.
 */

export type DisplayCurrency = 'USD' | 'AED';

export const DISPLAY_CURRENCIES: readonly DisplayCurrency[] = ['USD', 'AED'];

/**
 * AED per US dollar. The UAE dirham is pegged to the US dollar at this fixed rate (Central Bank of
 * the UAE, since 1997), so a constant is exact enough for a reference price.
 */
export const AED_PER_USD = 3.6725;

/** Time zones whose visitors see AED first. */
export const AED_TIME_ZONES: readonly string[] = ['Asia/Dubai'];

/** localStorage key for the visitor's own choice (no product name: see config/brand.ts). */
export const CURRENCY_STORAGE_KEY = 'landing.displayCurrency';

type ReadStore = { getItem(key: string): string | null };
type WriteStore = { setItem(key: string, value: string): void };

function asCurrency(v: unknown): DisplayCurrency | null {
  return v === 'USD' || v === 'AED' ? v : null;
}

/**
 * A USD amount (minor units) as whole AED (minor units, 2 digits). Rounded to the nearest whole
 * dirham. Integer maths (rate x 10 000) so no float drift.
 */
export function usdMinorToAedMinor(usdMinor: number): number {
  const rate = Math.round(AED_PER_USD * 10_000);
  return Math.round((usdMinor * rate) / 1_000_000) * 100;
}

/**
 * The amount to show for `display`. Only a USD price is converted; any other source currency is
 * shown as it is (there is no rate for it).
 */
export function displayAmount(
  amountMinor: number,
  sourceCurrency: string,
  display: DisplayCurrency,
): { amountMinor: number; currency: string; converted: boolean } {
  if (display === 'AED' && sourceCurrency === 'USD')
    return { amountMinor: usdMinorToAedMinor(amountMinor), currency: 'AED', converted: true };
  return { amountMinor, currency: sourceCurrency, converted: false };
}

/** AED for a UAE time zone, USD for everyone else. */
export function currencyForTimeZone(timeZone: string | null | undefined): DisplayCurrency {
  return timeZone && AED_TIME_ZONES.includes(timeZone) ? 'AED' : 'USD';
}

/** The browser's IANA time zone, or null when Intl cannot say. */
export function browserTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** The saved choice, or null (nothing saved, bad value, or storage blocked / throwing). */
export function readStoredCurrency(store: ReadStore | null): DisplayCurrency | null {
  try {
    return store ? asCurrency(store.getItem(CURRENCY_STORAGE_KEY)) : null;
  } catch {
    return null;
  }
}

/** Saves the choice; a full, blocked or throwing storage is ignored (the page still works). */
export function storeCurrency(store: WriteStore | null, currency: DisplayCurrency): void {
  try {
    store?.setItem(CURRENCY_STORAGE_KEY, currency);
  } catch {
    // Private mode / quota / blocked storage: the choice just is not remembered.
  }
}

/** The visitor's own choice wins; otherwise the time zone decides. */
export function initialCurrency(
  store: ReadStore | null,
  timeZone: string | null | undefined,
): DisplayCurrency {
  return readStoredCurrency(store) ?? currencyForTimeZone(timeZone);
}

/** `window.localStorage`, or null when even reading the property throws (blocked cookies). */
export function safeLocalStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}
