import { useInfiniteQuery, useQuery, type InfiniteData } from '@tanstack/react-query';

import { useSession } from '@/features/auth';
import { createQueryKeys, staleTimes } from '@/lib/query';
import { getSupabase } from '@/lib/supabase';

import {
  mapSession,
  olderThan,
  PAGE_SIZE,
  toPage,
  type ChatSession,
  type Cursor,
  type Page,
} from '../logic';

export const chatSessionKeys = createQueryKeys('booking-chat-sessions');

/** A session stops at 20 customer messages, so this is every turn. */
const MAX_TURNS = 100;

type Pages = InfiniteData<Page<ChatSession>, Cursor | null>;

export function useChatSessions(businessId: string | null) {
  const { isAuthenticated } = useSession();
  return useInfiniteQuery<Page<ChatSession>, Error, Pages, readonly unknown[], Cursor | null>({
    queryKey: chatSessionKeys.list({ businessId: businessId ?? 'none', pageSize: PAGE_SIZE }),
    enabled: isAuthenticated && Boolean(businessId),
    staleTime: staleTimes.liveShort,
    initialPageParam: null,
    getNextPageParam: (last) => last.nextCursor,
    queryFn: async ({ pageParam }) => {
      let query = getSupabase()
        .from('booking_chat_sessions')
        .select('id, started_at, first:booking_chat_turns(body), turns:booking_chat_turns(count)')
        .eq('business_id', businessId ?? '')
        .eq('first.role', 'customer')
        .order('created_at', { referencedTable: 'first', ascending: true })
        .limit(1, { referencedTable: 'first' })
        .order('started_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(PAGE_SIZE);
      if (pageParam) query = query.or(olderThan('started_at', pageParam));
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return toPage(data ?? [], mapSession, (row) => row.started_at);
    },
  });
}

export type ChatTurn = { id: string; role: 'customer' | 'bot'; body: string };

export function useChatTranscript(businessId: string | null, sessionId: string | null) {
  const { isAuthenticated } = useSession();
  return useQuery({
    queryKey: chatSessionKeys.detail({ businessId: businessId ?? 'none' }, sessionId ?? 'none'),
    enabled: isAuthenticated && Boolean(businessId && sessionId),
    staleTime: staleTimes.liveShort,
    queryFn: async (): Promise<ChatTurn[]> => {
      const { data, error } = await getSupabase()
        .from('booking_chat_turns')
        .select('id, role, body')
        .eq('business_id', businessId ?? '')
        .eq('session_id', sessionId ?? '')
        .order('created_at', { ascending: true })
        .limit(MAX_TURNS);
      if (error) throw new Error(error.message);
      return (data ?? []).map((turn) => ({
        id: turn.id,
        role: turn.role === 'bot' ? 'bot' : 'customer',
        body: turn.body,
      }));
    },
  });
}
