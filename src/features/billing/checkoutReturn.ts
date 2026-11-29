/**
 * Coming back from a Polar checkout (pure; storage lives in `checkoutReturnStore.ts`).
 *
 * Polar sends the owner back to `/settings/billing?checkout=done&checkout_id=…` and adds a
 * `customer_session_token` (a short-lived Polar customer-portal login) on its own. That must
 * not stay in the address bar, history, screenshots or request logs, so the root layout strips
 * all three at app start and only remembers "came back from checkout".
 *
 * The plan itself is switched on by Polar's webhook, usually seconds later. Before leaving for
 * checkout the screen remembers what was bought; after return it refetches until that shows up
 * (`purchaseApplied`), or gives up after `CHECKOUT_WAIT_MS` and says it can take a little longer.
 */

export const CHECKOUT_RETURN_PARAMS = [
  'checkout',
  'checkout_id',
  'customer_session_token',
] as const;

/** How often the billing state is refetched while waiting for the webhook. */
export const CHECKOUT_POLL_MS = 3_000;
/** How long the screen waits before saying "taking longer than usual". */
export const CHECKOUT_WAIT_MS = 90_000;
/** A remembered return / purchase older than this is ignored. */
export const CHECKOUT_MEMORY_TTL_MS = 2 * 60 * 60_000;

export type CheckoutPurchase = { kind: 'plan' | 'addon'; key: string; startedAt: number };

/** The parts of the billing state the check needs (structural, no import from plans). */
export type BillingStateLike = {
  billingSource: 'manual' | 'polar';
  plan: { key: string } | null;
  addons: { key: string }[];
};

/**
 * `search` ("?a=1&checkout=done…") without the checkout-return params, or null when it has
 * none (nothing to rewrite). `returned` = it was a completed checkout.
 */
export function stripCheckoutParams(search: string): { search: string; returned: boolean } | null {
  const params = new URLSearchParams(search);
  if (!CHECKOUT_RETURN_PARAMS.some((p) => params.has(p))) return null;
  const returned = params.get('checkout') === 'done' || params.has('checkout_id');
  for (const p of CHECKOUT_RETURN_PARAMS) params.delete(p);
  const rest = params.toString();
  return { search: rest ? `?${rest}` : '', returned };
}

const KEY_RE = /^[a-z][a-z0-9_]{0,31}$/;

/** A stored purchase, or null when missing, malformed or too old. */
export function parsePurchase(raw: string | null, now: number): CheckoutPurchase | null {
  if (!raw) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (o.kind !== 'plan' && o.kind !== 'addon') return null;
  if (typeof o.key !== 'string' || !KEY_RE.test(o.key)) return null;
  if (typeof o.startedAt !== 'number' || !Number.isFinite(o.startedAt)) return null;
  if (now - o.startedAt > CHECKOUT_MEMORY_TTL_MS || o.startedAt > now + 60_000) return null;
  return { kind: o.kind, key: o.key, startedAt: o.startedAt };
}

/** A stored "returned at" time, or null when missing, malformed or too old. */
export function parseReturnedAt(raw: string | null, now: number): number | null {
  const at = raw === null ? NaN : Number(raw);
  if (!Number.isFinite(at) || now - at > CHECKOUT_MEMORY_TTL_MS || at > now + 60_000) return null;
  return at;
}

/**
 * Has the bought thing reached the billing state? Without a remembered purchase (another tab,
 * storage blocked) any Polar plan counts.
 */
export function purchaseApplied(purchase: CheckoutPurchase | null, b: BillingStateLike): boolean {
  if (b.billingSource !== 'polar' || !b.plan) return false;
  if (!purchase) return true;
  if (purchase.kind === 'plan') return b.plan.key === purchase.key;
  return b.addons.some((a) => a.key === purchase.key);
}

export type CheckoutWait = 'none' | 'waiting' | 'slow';

/** What the screen shows for a return `returnedAt` (null = no return) at `now`. */
export function checkoutWait(
  returnedAt: number | null,
  applied: boolean,
  now: number,
): CheckoutWait {
  if (returnedAt === null || applied) return 'none';
  return now - returnedAt >= CHECKOUT_WAIT_MS ? 'slow' : 'waiting';
}
