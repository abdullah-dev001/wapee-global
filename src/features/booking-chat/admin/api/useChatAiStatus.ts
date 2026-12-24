import { useQuery } from '@tanstack/react-query';

import { callPublicFunction } from '@/features/booking-public/api/client';
import { createQueryKeys, staleTimes } from '@/lib/query';

const chatAiKeys = createQueryKeys('booking-chat-ai');

/**
 * Are typed questions answered at all? A yes / no from the server (the provider and its key stay
 * there). False while loading or on error: nothing about the assistant shows until it is known.
 */
export function useChatAiStatus(): boolean {
  const query = useQuery({
    queryKey: chatAiKeys.detail({ businessId: 'public' }, 'status'),
    staleTime: staleTimes.static,
    queryFn: async () => {
      const data = await callPublicFunction<{ ai?: boolean }>('booking_chat', {
        action: 'ai_status',
      });
      return data.ai === true;
    },
  });
  return query.data === true;
}
