/**
 * Demo businesses (sales demos made by `npm run demo:create`).
 *
 * The public endpoints ask `get_demo_public(slug)` once per call:
 *   - null           -> a normal business, nothing changes;
 *   - expired: false -> the page works and shows the demo banner (`demo` block in the response);
 *   - expired: true  -> `demo_expired` (with the business name, for the WhatsApp text).
 * A demo slug is public marketing on purpose, so naming it reveals nothing private.
 */
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';

export type DemoInfo = { businessName: string; expiresAt: string; expired: boolean };

export async function loadDemo(db: SupabaseClient, slug: string): Promise<DemoInfo | null> {
  const { data, error } = await db.rpc('get_demo_public', { p_slug: slug });
  if (error) throw error;
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  return {
    businessName: typeof d.business_name === 'string' ? d.business_name : '',
    expiresAt: typeof d.expires_at === 'string' ? d.expires_at : '',
    expired: d.expired === true,
  };
}

/** The `demo` block a public page receives (null for a normal business). */
export function publicDemo(
  demo: DemoInfo | null,
): { business_name: string; expires_at: string } | null {
  return demo && !demo.expired
    ? { business_name: demo.businessName, expires_at: demo.expiresAt }
    : null;
}
