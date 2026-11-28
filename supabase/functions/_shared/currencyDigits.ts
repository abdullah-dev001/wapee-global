/**
 * ISO 4217 minor units for every currency that does NOT use 2 (everything else uses 2).
 * Same table as src/lib/money (the app); src/lib/money/money.test.ts checks they match.
 *
 * Not read from Intl: its maximumFractionDigits is CLDR's display rule, which says 0 for
 * PKR, IDR, HUF, COP, ... although ISO 4217 (and our stored minor units) use 2 (B-003).
 */
export const ISO_4217_MINOR_UNITS: Readonly<Record<string, number>> = {
  BIF: 0, CLP: 0, DJF: 0, GNF: 0, ISK: 0, JPY: 0, KMF: 0, KRW: 0, PYG: 0, RWF: 0,
  UGX: 0, UYI: 0, VND: 0, VUV: 0, XAF: 0, XOF: 0, XPF: 0,
  BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3,
  CLF: 4, UYW: 4,
};

export function currencyExponent(currency: string): number {
  return ISO_4217_MINOR_UNITS[currency.toUpperCase()] ?? 2;
}

/** Whole amounts keep the usual look ("Rs 1,250"); a fraction shows every ISO digit ("Rs 25.50"). */
export function displayFractionDigits(minor: number, currency: string): number {
  const exponent = currencyExponent(currency);
  if (exponent > 0 && minor % 10 ** exponent !== 0) return exponent;
  try {
    const cldr = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
      .maximumFractionDigits ?? exponent;
    return Math.min(cldr, exponent);
  } catch {
    return exponent;
  }
}
