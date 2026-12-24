import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSession } from '@/features/auth';
import { createQueryKeys, staleTimes } from '@/lib/query';
import { getSupabase } from '@/lib/supabase';

import { useSettingsDraft } from '../draftStore';
import { parseFaqs, saveErrorCode, utcMonthStart, type SaveErrorCode } from '../logic';
import { emptyChatSettings, type ChatSettingsValues } from '../settingsForm.schema';

export const chatSettingsKeys = createQueryKeys('booking-chat-settings');
export const chatUsageKeys = createQueryKeys('booking-chat-usage');

export class SaveChatSettingsError extends Error {
  constructor(readonly code: SaveErrorCode) {
    super(code);
  }
}

/** One row per business, or none yet: then the defaults, with the chat off. */
export function useChatSettings(businessId: string | null) {
  const { isAuthenticated } = useSession();
  return useQuery({
    queryKey: chatSettingsKeys.detail({ businessId: businessId ?? 'none' }, 'settings'),
    enabled: isAuthenticated && Boolean(businessId),
    staleTime: staleTimes.static,
    queryFn: async (): Promise<ChatSettingsValues> => {
      const { data, error } = await getSupabase()
        .from('booking_chat_settings')
        .select('enabled, greeting, handover_phone, faqs, email_messages')
        .eq('business_id', businessId ?? '')
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return emptyChatSettings;
      return {
        enabled: data.enabled,
        emailMessages: data.email_messages,
        greeting: data.greeting ?? '',
        phone: data.handover_phone ?? '',
        faqs: parseFaqs(data.faqs),
      };
    },
  });
}

export function useSaveChatSettings(businessId: string | null) {
  const queryClient = useQueryClient();
  return useMutation<ChatSettingsValues, Error, ChatSettingsValues>({
    mutationFn: async (values) => {
      const { data, error } = await getSupabase().rpc('save_booking_chat_settings', {
        p_business_id: businessId ?? '',
        p_enabled: values.enabled,
        p_greeting: values.greeting,
        p_handover_phone: values.phone,
        p_faqs: values.faqs,
        p_email_messages: values.emailMessages,
      });
      if (error) throw new SaveChatSettingsError('unknown');
      const result = data as { ok?: boolean; code?: string } | null;
      if (!result?.ok) throw new SaveChatSettingsError(saveErrorCode(result?.code));
      return values;
    },
    onSuccess: (values) => {
      // Here, not in the form: this also runs when the screen was left while saving.
      useSettingsDraft.getState().clear();
      const scope = { businessId: businessId ?? 'none' };
      queryClient.setQueryData(chatSettingsKeys.detail(scope, 'settings'), values);
    },
  });
}

/** Chats started since the start of the UTC month, the window the server limits. */
export function useChatUsage(businessId: string | null) {
  const { isAuthenticated } = useSession();
  const since = utcMonthStart(new Date());
  return useQuery({
    queryKey: chatUsageKeys.detail({ businessId: businessId ?? 'none' }, since),
    enabled: isAuthenticated && Boolean(businessId),
    staleTime: staleTimes.list,
    queryFn: async () => {
      const { count, error } = await getSupabase()
        .from('booking_chat_sessions')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', businessId ?? '')
        .gte('started_at', since);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });
}
