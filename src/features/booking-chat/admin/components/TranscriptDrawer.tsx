import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Drawer, ErrorState, Skeleton, Text } from '@/components/ui';
import { ChatBubble } from '@/features/booking-chat/components/ChatBubble';
import { theme } from '@/lib/theme';

import { useChatTranscript } from '../api/useChatSessions';

const customer = { accent: theme.colors.primary, onAccent: theme.colors.surface };

/** One whole conversation, read only. */
export function TranscriptDrawer({
  businessId,
  sessionId,
  subtitle,
  onClose,
}: {
  businessId: string | null;
  sessionId: string | null;
  subtitle?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const turns = useChatTranscript(businessId, sessionId);

  return (
    <Drawer
      open={Boolean(sessionId)}
      onClose={onClose}
      title={t('bookingChatAdmin.chats.conversation')}
      subtitle={subtitle}
    >
      <Text variant="helper" color="textSecondary">
        {t('bookingChatAdmin.chats.hidden')}
      </Text>
      {turns.isPending ? (
        <>
          <Skeleton height={44} width="70%" />
          <Skeleton height={44} width="70%" />
        </>
      ) : turns.isError ? (
        <ErrorState
          title={t('bookingChatAdmin.chats.loadError')}
          onRetry={() => void turns.refetch()}
          retryLabel={t('actions.retry')}
        />
      ) : turns.data.length === 0 ? (
        <Text variant="body" color="textSecondary">
          {t('bookingChatAdmin.chats.noMessage')}
        </Text>
      ) : (
        turns.data.map((turn) => (
          <View
            key={turn.id}
            accessible
            accessibilityLabel={t(`bookingChatAdmin.chats.${turn.role}`, { text: turn.body })}
          >
            <ChatBubble text={turn.body} site={turn.role === 'customer' ? customer : undefined} />
          </View>
        ))
      )}
    </Drawer>
  );
}
