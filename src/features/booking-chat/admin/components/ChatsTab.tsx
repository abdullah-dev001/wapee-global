import MessagesSquare from 'lucide-react-native/icons/messages-square';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, View } from 'react-native';

import { Card, EmptyState, ErrorState, Text } from '@/components/ui';
import { formatDateTime, type UtcIso } from '@/lib/time';
import { theme } from '@/lib/theme';

import { useChatSessions } from '../api/useChatSessions';
import { type ChatSession } from '../logic';
import { ListSkeleton, listStyles, LoadMore } from './ListStates';
import { TranscriptDrawer } from './TranscriptDrawer';

export function ChatsTab({ businessId, zone }: { businessId: string | null; zone: string }) {
  const { t, i18n } = useTranslation();
  const list = useChatSessions(businessId);
  const [open, setOpen] = useState<ChatSession | null>(null);
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const when = (session: ChatSession) =>
    formatDateTime(session.startedAt as UtcIso, zone, i18n.language, 'medium');

  return (
    <View style={styles.tab}>
      <Text variant="helper" color="textSecondary">
        {t('bookingChatAdmin.chats.hidden')}
      </Text>
      {list.isPending ? (
        <ListSkeleton />
      ) : list.isError && !list.data ? (
        <ErrorState
          title={t('bookingChatAdmin.chats.loadError')}
          onRetry={() => void list.refetch()}
          retryLabel={t('actions.retry')}
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={listStyles.list}
          refreshing={list.isRefetching && !list.isFetchingNextPage}
          onRefresh={() => void list.refetch()}
          renderItem={({ item }) => (
            <Card onPress={() => setOpen(item)}>
              <View style={styles.row}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {item.firstMessage ?? t('bookingChatAdmin.chats.noMessage')}
                </Text>
                <Text variant="helper" color="textSecondary">
                  {when(item)} · {t('bookingChatAdmin.chats.count', { count: item.messageCount })}
                </Text>
              </View>
            </Card>
          )}
          ListEmptyComponent={
            <EmptyState
              icon={MessagesSquare}
              title={t('bookingChatAdmin.chats.empty')}
              description={t('bookingChatAdmin.chats.emptyHint')}
            />
          }
          ListFooterComponent={
            list.hasNextPage ? (
              <LoadMore
                loading={list.isFetchingNextPage}
                onPress={() => void list.fetchNextPage()}
              />
            ) : null
          }
        />
      )}
      <TranscriptDrawer
        businessId={businessId}
        sessionId={open?.id ?? null}
        subtitle={open ? when(open) : undefined}
        onClose={() => setOpen(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tab: { flex: 1, gap: theme.spacing[12] },
  row: { gap: theme.spacing[4] },
});
