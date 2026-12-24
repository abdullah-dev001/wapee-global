import * as Clipboard from 'expo-clipboard';
import Check from 'lucide-react-native/icons/check';
import Copy from 'lucide-react-native/icons/copy';
import Inbox from 'lucide-react-native/icons/inbox';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import Phone from 'lucide-react-native/icons/phone';
import RotateCcw from 'lucide-react-native/icons/rotate-ccw';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Linking, StyleSheet, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  SegmentedControl,
  Text,
  useToast,
} from '@/components/ui';
import { formatDateTime, type UtcIso } from '@/lib/time';
import { theme } from '@/lib/theme';

import { useChatMessages, useSetMessageStatus } from '../api/useChatMessages';
import { whatsappUrl, type ChatMessage, type MessageFilter } from '../logic';
import { ListSkeleton, listStyles, LoadMore } from './ListStates';

export function MessagesTab({ businessId, zone }: { businessId: string | null; zone: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [filter, setFilter] = useState<MessageFilter>('new');
  const list = useChatMessages(businessId, filter);
  const setStatus = useSetMessageStatus(businessId);
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);

  const toggle = (item: ChatMessage) =>
    setStatus.mutate(
      { id: item.id, status: item.status === 'new' ? 'done' : 'new' },
      {
        onError: () =>
          toast.show({ message: t('bookingChatAdmin.messages.statusError'), tone: 'error' }),
      },
    );

  return (
    <View style={styles.tab}>
      <SegmentedControl<MessageFilter>
        options={(['new', 'done', 'all'] as const).map((value) => ({
          value,
          label: t(`bookingChatAdmin.messages.filter.${value}`),
        }))}
        value={filter}
        onChange={setFilter}
      />
      {list.isPending ? (
        <ListSkeleton />
      ) : list.isError && !list.data ? (
        <ErrorState
          title={t('bookingChatAdmin.messages.loadError')}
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
            <MessageCard item={item} zone={zone} onToggle={() => toggle(item)} />
          )}
          // A page can empty out after "Mark as done" while older rows remain.
          ListEmptyComponent={
            list.hasNextPage ? null : (
              <EmptyState
                icon={Inbox}
                title={t(`bookingChatAdmin.messages.empty.${filter}`)}
                description={t('bookingChatAdmin.messages.emptyHint')}
              />
            )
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
    </View>
  );
}

function MessageCard({
  item,
  zone,
  onToggle,
}: {
  item: ChatMessage;
  zone: string;
  onToggle: () => void;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const isNew = item.status === 'new';
  const open = (url: string) =>
    void Linking.openURL(url).catch(() =>
      toast.show({ message: t('bookingChatAdmin.messages.openError'), tone: 'error' }),
    );
  const copy = () =>
    void Clipboard.setStringAsync(item.phone).then(
      () => toast.show({ message: t('bookingChatAdmin.messages.copied'), tone: 'success' }),
      () => toast.show({ message: t('bookingChatAdmin.messages.openError'), tone: 'error' }),
    );
  const named = (action: string) =>
    t('bookingChatAdmin.messages.actionFor', { action, name: item.name });

  return (
    <Card>
      <View style={styles.card}>
        <View style={styles.top}>
          <View style={styles.who}>
            <Text variant="bodyStrong">{item.name}</Text>
            <Text variant="helper" color="textSecondary">
              {item.phone}
            </Text>
            <Text variant="helper" color="textSecondary">
              {formatDateTime(item.createdAt as UtcIso, zone, i18n.language, 'medium')}
            </Text>
          </View>
          <Badge tone={isNew ? 'primary' : 'neutral'} dot>
            {t(`bookingChatAdmin.messages.filter.${item.status}`)}
          </Badge>
        </View>
        <Text variant="body" selectable>
          {item.message}
        </Text>
        <View style={styles.actions}>
          <Button
            variant="secondary"
            startIcon={Phone}
            accessibilityLabel={named(t('bookingChatAdmin.messages.call'))}
            onPress={() => open(`tel:${item.phone}`)}
          >
            {t('bookingChatAdmin.messages.call')}
          </Button>
          <Button
            variant="secondary"
            startIcon={MessageCircle}
            accessibilityLabel={named(t('bookingChatAdmin.messages.whatsapp'))}
            onPress={() => open(whatsappUrl(item.phone))}
          >
            {t('bookingChatAdmin.messages.whatsapp')}
          </Button>
          <Button
            variant="ghost"
            startIcon={Copy}
            accessibilityLabel={named(t('bookingChatAdmin.messages.copy'))}
            onPress={copy}
          >
            {t('bookingChatAdmin.messages.copy')}
          </Button>
          <Button
            variant="ghost"
            startIcon={isNew ? Check : RotateCcw}
            accessibilityLabel={named(
              t(`bookingChatAdmin.messages.${isNew ? 'markDone' : 'markNew'}`),
            )}
            onPress={onToggle}
          >
            {t(`bookingChatAdmin.messages.${isNew ? 'markDone' : 'markNew'}`)}
          </Button>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  tab: { flex: 1, gap: theme.spacing[12] },
  card: { gap: theme.spacing[10] },
  top: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: theme.spacing[12],
  },
  who: { flex: 1, gap: theme.spacing[2] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing[8] },
});
