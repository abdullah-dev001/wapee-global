import { brand } from '@/config/brand';

import {
  parsePurchase,
  parseReturnedAt,
  stripCheckoutParams,
  type CheckoutPurchase,
} from './checkoutReturn';

/**
 * Browser side of the checkout return (see `checkoutReturn.ts`). sessionStorage: checkout
 * leaves and comes back in the SAME tab, and the memory should not outlive it. Every access is
 * guarded (private mode / blocked storage); losing it only loses the "updating…" note. No-op
 * on native (no checkout there).
 */
const RETURN_KEY = `${brand.slug}.checkoutReturnedAt`;
const PURCHASE_KEY = `${brand.slug}.checkoutPurchase`;

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/**
 * Remembers "came back from checkout" and removes `checkout`, `checkout_id` and
 * `customer_session_token` from the address (replaceState, no extra history entry). Called once
 * at MODULE LOAD of the root layout. Expo Router has already read the start address by then and
 * writes it back, so `useCheckoutReturn` also drops the params through `router.setParams`
 * (verified live 2026-11-29: replaceState alone left the token in the address bar).
 */
export function captureCheckoutReturn(): void {
  try {
    if (typeof window === 'undefined' || !window.location || !window.history) return;
    const stripped = stripCheckoutParams(window.location.search);
    if (!stripped) return;
    const { pathname, hash } = window.location;
    window.history.replaceState(window.history.state, '', `${pathname}${stripped.search}${hash}`);
    if (stripped.returned) storage()?.setItem(RETURN_KEY, String(Date.now()));
  } catch {
    // Ignore: worst case the address keeps the params (as before this existed).
  }
}

export function readCheckoutReturn(now: number = Date.now()): number | null {
  try {
    return parseReturnedAt(storage()?.getItem(RETURN_KEY) ?? null, now);
  } catch {
    return null;
  }
}

/** Remembered just before the owner is sent to Polar's checkout. */
export function saveCheckoutPurchase(p: Omit<CheckoutPurchase, 'startedAt'>): void {
  try {
    storage()?.setItem(PURCHASE_KEY, JSON.stringify({ ...p, startedAt: Date.now() }));
  } catch {
    // Ignore: any Polar plan then counts as "updated".
  }
}

export function readCheckoutPurchase(now: number = Date.now()): CheckoutPurchase | null {
  try {
    return parsePurchase(storage()?.getItem(PURCHASE_KEY) ?? null, now);
  } catch {
    return null;
  }
}

export function clearCheckoutReturn(): void {
  try {
    storage()?.removeItem(RETURN_KEY);
    storage()?.removeItem(PURCHASE_KEY);
  } catch {
    // Ignore: both expire on their own (CHECKOUT_MEMORY_TTL_MS).
  }
}
