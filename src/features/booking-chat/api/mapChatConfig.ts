import { type BookingChatConfig } from '../types';

export type RawChatConfig = {
  enabled?: boolean;
  ai?: boolean;
  business_name?: string;
  brand_color?: string | null;
  greeting?: string | null;
  faqs?: { q: string; a: string }[] | null;
  handover_phone?: string | null;
  locations?:
    | {
        name: string;
        address: string | null;
        phone: string | null;
        timezone: string;
        hours?: { day_of_week: number; start_minute: number; end_minute: number }[] | null;
      }[]
    | null;
};

export function mapChatConfig(raw: RawChatConfig): BookingChatConfig {
  if (raw.enabled !== true) return { enabled: false };
  return {
    enabled: true,
    ai: raw.ai === true,
    businessName: raw.business_name ?? '',
    brandColor: raw.brand_color ?? null,
    greeting: raw.greeting ?? null,
    faqs: raw.faqs ?? [],
    handoverPhone: raw.handover_phone ?? null,
    locations: (raw.locations ?? []).map((l) => ({
      name: l.name,
      address: l.address,
      phone: l.phone,
      timezone: l.timezone,
      hours: (l.hours ?? []).map((h) => ({
        dayOfWeek: h.day_of_week,
        startMinute: h.start_minute,
        endMinute: h.end_minute,
      })),
    })),
  };
}
