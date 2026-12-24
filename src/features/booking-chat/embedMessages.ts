/**
 * postMessage between the embed page and `public/chat.js` on the business's website.
 * PURE. The only messages: `ready` and `close` out, `open` and `startBooking` in.
 */
import { brand } from '@/config/brand';

export type EmbedOutbound = 'ready' | 'close';
export type EmbedInbound = 'open' | 'startBooking';

export const embedMessage = (type: EmbedOutbound) => ({ [brand.slug]: type });

const originOf = (value: string | null | undefined): string | null => {
  try {
    const { origin } = new URL(value ?? '');
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
};

/** The website's origin: chat.js passes `?host=`; the referrer is the fallback. */
export function hostOrigin(param: unknown, referrer: string): string | null {
  return originOf(typeof param === 'string' ? param : null) ?? originOf(referrer);
}

/** The message, only when it comes from the framing window AND from its origin. */
export function readHostMessage(
  event: { data: unknown; origin: string; source: unknown },
  parent: unknown,
  host: string | null,
): EmbedInbound | null {
  if (!host || event.source !== parent || event.origin !== host) return null;
  if (!event.data || typeof event.data !== 'object') return null;
  const type = (event.data as Record<string, unknown>)[brand.slug];
  return type === 'open' || type === 'startBooking' ? type : null;
}
