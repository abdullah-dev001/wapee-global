/**
 * Pure helpers for sales-demo pages (tested in demoLogic.test.ts).
 */
import { DEMO_WHATSAPP_NUMBER } from '@/config/demo';
import { whatsappSendUrl } from '@/features/appointments/whatsapp';

import { type PublicDemo } from './types';

/** The `demo` block of a public response -> view model; anything malformed is "not a demo". */
export function mapDemo(raw: unknown): PublicDemo | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.business_name !== 'string' || r.business_name.length === 0) return null;
  return {
    businessName: r.business_name,
    expiresAt: typeof r.expires_at === 'string' ? r.expires_at : '',
  };
}

/** wa.me link to the founder with the prefilled text (already translated by the caller). */
export function demoWhatsAppUrl(text: string): string {
  return whatsappSendUrl(DEMO_WHATSAPP_NUMBER, text);
}
