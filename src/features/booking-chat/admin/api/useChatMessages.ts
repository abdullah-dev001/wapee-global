import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';

import { useSession } from '@/features/auth';
import { createQueryKeys, staleTimes } from '@/lib/query';
import { getSupabase } from '@/lib/supabase';

import {
  applyStatus,
  mapMessage,
  olderThan,
  PAGE_SIZE,
  toPage,
  type ChatMessage,
  type Cursor,
  type MessageFilter,
  type MessageStatus,
  type Page,
} from '../logic';

export const chatMessageKeys = createQueryKeys('booking-chat-messages');

type Pages = InfiniteData<Page<ChatMessage>, Cursor | null>;

const listKey = (businessId: string, filter: MessageFilter) =>
  chatMessageKeys.list({ businessId, filters: { status: filter }, pageSize: PAGE_SIZE });
const countKey = (businessId: string) => chatMessageKeys.detail({ businessId }, 'new-count');

/** For the badge on the settings hub and the Messages tab. */
export function useNewMessageCount(businessId: string | null) {
  const { isAuthenticated } = useSession();
  return useQuery({
    queryKey: countKey(businessId ?? 'none'),
    enabled: isAuthenticated && Boolean(businessId),
    staleTime: staleTimes.liveShort,
    queryFn: async () => {
      const { count, error } = await getSupabase()
        .from('booking_chat_messages')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', businessId ?? '')
        .eq('status', 'new');
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });
}

export function useChatMessages(businessId: string | null, filter: MessageFilter) {
  const { isAuthenticated } = useSession();
  return useInfiniteQuery<Page<ChatMessage>, Error, Pages, readonly unknown[], Cursor | null>({
    queryKey: listKey(businessId ?? 'none', filter),
    enabled: isAuthenticated && Boolean(businessId),
    staleTime: staleTimes.liveShort,
    initialPageParam: null,
    getNextPageParam: (last) => last.nextCursor,
    queryFn: async ({ pageParam }) => {
      let query = getSupabase()
        .from('booking_chat_messages')
        .select('id, name, phone, message, status, created_at')
        .eq('business_id', businessId ?? '')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(PAGE_SIZE);
      if (filter !== 'all') query = query.eq('status', filter);
      if (pageParam) query = query.or(olderThan('created_at', pageParam));
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return toPage(data ?? [], mapMessage, (row) => row.created_at);
    },
  });
}

/** Optimistic in every filtered list and the badge; put back if the server refuses. */
export function useSetMessageStatus(businessId: string | null) {
  const queryClient = useQueryClient();
  const scope = { businessId: businessId ?? 'none' };
  const lists = chatMessageKeys.lists(scope);
  const count = countKey(scope.businessId);

  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: MessageStatus }) => {
      const { data, error } = await getSupabase().rpc('set_booking_chat_message_status', {
        p_id: id,
        p_status: status,
      });
      if (error) throw new Error(error.message);
      const result = data as { ok?: boolean; code?: string } | null;
      if (!result?.ok) throw new Error(result?.code ?? 'unknown');
    },
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: chatMessageKeys.scope(scope) });
      const before = queryClient.getQueriesData<Pages>({ queryKey: lists });
      const beforeCount = queryClient.getQueryData<number>(count);
      for (const filter of ['new', 'done', 'all'] as const) {
        queryClient.setQueryData<Pages>(listKey(scope.businessId, filter), (old) =>
          old ? { ...old, pages: applyStatus(old.pages, id, status, filter) } : old,
        );
      }
      if (beforeCount !== undefined) {
        queryClient.setQueryData(count, Math.max(0, beforeCount + (status === 'new' ? 1 : -1)));
      }
      return { before, beforeCount };
    },
    onError: (_error, _vars, context) => {
      for (const [key, data] of context?.before ?? []) queryClient.setQueryData(key, data);
      if (context?.beforeCount !== undefined) {
        queryClient.setQueryData(count, context.beforeCount);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: chatMessageKeys.scope(scope) }),
  });
}
