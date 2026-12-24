import ExternalLink from 'lucide-react-native/icons/external-link';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, EmptyState, ErrorState, Spinner, useOverlayDismiss } from '@/components/ui';
import { brand } from '@/config/brand';
import { theme } from '@/lib/theme';

import { useBookingChatConfig } from '../api/useBookingChat';
import { embedMessage, hostOrigin, readHostMessage } from '../embedMessages';
import { Chat } from './BookingChat';
import { ChatErrorBoundary } from './ChatErrorBoundary';

const isFramed = () =>
  Platform.OS === 'web' && typeof window !== 'undefined' && window.parent !== window;

export type EmbeddedChatProps = {
  slug: string;
  startBooking: boolean;
  /** The framing website's origin, as chat.js names it. */
  hostParam: string | undefined;
};

/** `/<slug>/embed`: only the chat, filling the frame on a business's own website. */
export function EmbeddedChat({ slug, startBooking, hostParam }: EmbeddedChatProps) {
  const { t } = useTranslation();
  const config = useBookingChatConfig(slug);
  const [framed] = useState(isFramed);
  const [host] = useState(() => (isFramed() ? hostOrigin(hostParam, document.referrer) : null));
  /** Each increase asks the chat to start a booking / take focus. */
  const [bookingSignal, setBookingSignal] = useState(startBooking ? 1 : 0);
  const [focusSignal, setFocusSignal] = useState(0);

  const close = useCallback(() => {
    if (host) window.parent.postMessage(embedMessage('close'), host);
  }, [host]);

  useEffect(() => {
    if (!host) return;
    const onMessage = (event: MessageEvent) => {
      const message = readHostMessage(event, window.parent, host);
      if (message === 'startBooking') setBookingSignal((n) => n + 1);
      if (message === 'open') setFocusSignal((n) => n + 1);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [host]);

  // `ready` once there is something to show, whatever it is.
  const settled = !config.isPending;
  useEffect(() => {
    if (settled && host) window.parent.postMessage(embedMessage('ready'), host);
  }, [settled, host]);

  const enabled = config.data?.enabled === true;
  // Escape for the states without a chat panel (the panel registers its own).
  useOverlayDismiss(framed && !enabled, close, { lockScroll: false });

  if (config.data?.enabled) {
    return (
      <ChatErrorBoundary>
        <Chat
          key={slug}
          slug={slug}
          config={config.data}
          embed={{ onClose: framed ? close : null, bookingSignal, focusSignal }}
        />
      </ChatErrorBoundary>
    );
  }

  const openBookingPage = () =>
    void Linking.openURL(`${brand.urls.site}/${slug}/book`).catch(() => undefined);

  return (
    <View style={styles.center}>
      {config.isPending ? (
        <Spinner size={24} />
      ) : config.isError ? (
        <ErrorState
          title={t('bookingChat.embed.error')}
          onRetry={() => void config.refetch()}
          retryLabel={t('actions.retry')}
        />
      ) : (
        <EmptyState icon={MessageCircle} title={t('bookingChat.embed.off')} />
      )}
      {config.isPending ? null : (
        <Button variant="ghost" startIcon={ExternalLink} onPress={openBookingPage}>
          {t('bookingChat.embed.openBooking')}
        </Button>
      )}
      {framed && !config.isPending ? (
        <Button variant="ghost" onPress={close}>
          {t('bookingChat.close')}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing[12],
    padding: theme.spacing[24],
  },
});
