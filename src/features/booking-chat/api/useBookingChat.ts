import { useMutation, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { callPublicFunction } from '@/features/booking-public/api/client';
import { createQueryKeys, staleTimes } from '@/lib/query';

import { type BookingChatConfig } from '../types';
import { mapChatConfig, type RawChatConfig } from './mapChatConfig';

export const bookingChatKeys = createQueryKeys('booking-chat');

/** `booking_chat` config for a slug. `{ enabled: false }` = show nothing. */
export function useBookingChatConfig(
  slug: string | undefined,
): UseQueryResult<BookingChatConfig, Error> {
  return useQuery({
    queryKey: bookingChatKeys.detail({ businessId: slug ?? 'none' }, slug ?? 'none'),
    enabled: Boolean(slug),
    staleTime: staleTimes.static,
    retry: false, // an optional extra: never worth a second call
    queryFn: async () =>
      mapChatConfig(
        await callPublicFunction<RawChatConfig>('booking_chat', { action: 'config', slug }),
      ),
  });
}

export type LeaveMessageInput = {
  name: string;
  phone: string;
  message: string;
  /** Honeypot: always empty for a person. */
  companyWebsite: string;
};

export function useLeaveChatMessage(slug: string) {
  return useMutation({
    mutationFn: ({ name, phone, message, companyWebsite }: LeaveMessageInput) =>
      callPublicFunction<Record<string, never>>('booking_chat', {
        action: 'leave_message',
        slug,
        name,
        phone,
        message,
        company_website: companyWebsite,
      }),
  });
}
