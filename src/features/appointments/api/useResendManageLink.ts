import { useMutation } from '@tanstack/react-query';

import { getSupabase } from '@/lib/supabase';

export type ManageLinkResult = { manageUrl: string | null; expiresAt: string };

export class ManageLinkError extends Error {
  code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
    this.name = 'ManageLinkError';
  }
}

async function readCode(error: unknown): Promise<string> {
  const context = (error as { context?: Response }).context;
  if (!context) return 'unknown';
  try {
    const parsed = (await context.clone().json()) as { code?: string };
    return parsed.code ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Issues a NEW guest manage link for one appointment via the `resend_manage_link` Edge
 * Function (KG-02). The server checks `appointments.edit`, revokes the previous link (so
 * the one in the confirmation email stops working) and writes an audit row. It is a write,
 * so a mutation: call it once and reuse the result, never on every render.
 */
export function useResendManageLink() {
  return useMutation<ManageLinkResult, ManageLinkError, string>({
    mutationFn: async (appointmentId) => {
      const response = await getSupabase().functions.invoke('resend_manage_link', {
        body: { appointment_id: appointmentId },
      });
      if (response.error) throw new ManageLinkError(await readCode(response.error));
      const result = response.data as {
        ok?: boolean;
        code?: string;
        data?: { manage_url?: string | null; expires_at?: string };
      } | null;
      if (!result || result.ok !== true || !result.data) {
        throw new ManageLinkError(result?.code ?? 'unknown');
      }
      return {
        manageUrl: result.data.manage_url ?? null,
        expiresAt: result.data.expires_at ?? '',
      };
    },
  });
}
