import MessageCircle from 'lucide-react-native/icons/message-circle';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import {
  AccentProvider,
  MinInputFontProvider,
  useInteractionState,
  useOverlayDismiss,
} from '@/components/ui';
import { resolveWebsiteTheme } from '@/features/website/websiteTheme';
import { focusRing, shadow, theme, useBreakpoint } from '@/lib/theme';

import { useBookingChatConfig } from '../api/useBookingChat';
import { chatReducer, initialChatState, showBackToMenu } from '../chatState';
import { type EnabledChatConfig } from '../types';
import { BookingSteps } from './booking/BookingSteps';
import { ChatComposer } from './ChatComposer';
import { ChatErrorBoundary } from './ChatErrorBoundary';
import { ChatItemView } from './ChatItemView';
import { ChatPanel } from './ChatPanel';
import { BackChip } from './BackChip';
import { FadeIn } from './FadeIn';
import { TypingIndicator } from './TypingIndicator';
import { useChatAi } from './useChatAi';

const LAUNCHER_SIZE = 56;
/** iOS Safari zooms the page when a focused input's text is smaller than this. */
const MOBILE_WEB_INPUT_FONT = theme.font.size.xl;

/** The chat bubble on a business's public pages. Nothing at all unless the server says enabled. */
export function BookingChat({ slug }: { slug: string }) {
  const config = useBookingChatConfig(slug);
  if (!config.data?.enabled) return null;
  return (
    <ChatErrorBoundary>
      <Chat key={slug} slug={slug} config={config.data} />
    </ChatErrorBoundary>
  );
}

export type ChatEmbed = {
  /** Null outside a frame: there is nothing to close into. */
  onClose: (() => void) | null;
  /** Each increase (above 0) starts a booking. */
  bookingSignal: number;
  /** Each increase moves focus into the panel. */
  focusSignal: number;
};

type ChatProps = {
  slug: string;
  config: EnabledChatConfig;
  /** Set on `/<slug>/embed`: the panel fills the page, always open, no launcher. */
  embed?: ChatEmbed;
};

export function Chat({ slug, config, embed }: ChatProps) {
  const { t } = useTranslation();
  const { isMobile } = useBreakpoint();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  const { handlers, showHover, showFocusRing } = useInteractionState();
  const site = resolveWebsiteTheme({ brandColor: config.brandColor });

  const closeOwn = useCallback(() => setOpen(false), []);
  const close = embed ? embed.onClose : closeOwn;
  const shown = embed ? true : open;
  // The floating panel leaves the page scrollable; the full-screen one does not.
  useOverlayDismiss(shown && close !== null, () => close?.(), {
    lockScroll: isMobile && !embed,
  });

  const [anchor, setAnchor] = useState<{ y: number } | null>(null);
  const onAnchor = useCallback((y: number) => setAnchor({ y }), []);
  const onBook = () => dispatch({ type: 'startBooking', label: t('bookingChat.book') });
  const onContact = () => dispatch({ type: 'bookingContact', label: t('bookingChat.contact') });
  const submitting = useRef(false);
  const onSubmitting = useCallback((value: boolean) => {
    submitting.current = value;
  }, []);
  const bookingSignal = embed?.bookingSignal ?? 0;
  useEffect(() => {
    // Ignored by the reducer while a booking is already open.
    if (bookingSignal > 0) dispatch({ type: 'startBooking', label: t('bookingChat.book') });
  }, [bookingSignal, t]);
  const ai = useChatAi({ slug, config, state, dispatch, submitting });
  // The confirmation and typed messages are anchored once; nothing later moves the view.
  const anchoredItem = useRef(0);
  const followEnd = !state.booking && state.items.at(-1)?.kind !== 'bookingDone';

  return (
    <View style={styles.layer}>
      {shown ? null : (
        <Pressable
          {...handlers}
          onPress={() => {
            setOpened(true);
            setOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={t('bookingChat.open')}
          style={[
            styles.launcher,
            shadow('lg'),
            {
              backgroundColor: showHover ? site.accentHover : site.accent,
              bottom: insets.bottom + theme.spacing[16],
              end: insets.right + theme.spacing[16],
            },
            showFocusRing ? focusRing() : null,
          ]}
        >
          <MessageCircle
            size={theme.iconSize.xl}
            strokeWidth={theme.iconStroke}
            color={site.onAccent}
          />
        </Pressable>
      )}
      {opened || embed ? (
        <MinInputFontProvider
          value={Platform.OS === 'web' && isMobile ? MOBILE_WEB_INPUT_FONT : null}
        >
          <ChatPanel
            visible={shown}
            fill={Boolean(embed)}
            focusSignal={embed?.focusSignal}
            title={config.businessName}
            site={site}
            itemCount={state.items.length + (ai.waiting ? 0.5 : 0)}
            anchor={anchor}
            followEnd={followEnd}
            onClose={close}
            footer={
              ai.enabled ? (
                <ChatComposer
                  value={ai.text}
                  onChange={ai.setText}
                  onSend={ai.send}
                  waiting={ai.waiting}
                  site={site}
                />
              ) : null
            }
          >
            {state.items.map((item) => (
              <FadeIn
                key={item.id}
                onLayout={
                  item.kind === 'bookingDone' || (item.typed && item.kind === 'text')
                    ? (e) => {
                        // Ids only grow: an older item resizing must not pull the view back.
                        if (anchoredItem.current >= item.id) return;
                        anchoredItem.current = item.id;
                        onAnchor(e.nativeEvent.layout.y);
                      }
                    : undefined
                }
              >
                <ChatItemView
                  item={item}
                  slug={slug}
                  config={config}
                  site={site}
                  dispatch={dispatch}
                  onBook={onBook}
                />
              </FadeIn>
            ))}
            {ai.waiting ? <TypingIndicator /> : null}
            {state.booking ? (
              <AccentProvider value={site}>
                <BookingSteps
                  slug={slug}
                  booking={state.booking}
                  accent={site.accentText}
                  dispatch={dispatch}
                  onContact={onContact}
                  onAnchor={onAnchor}
                  onSubmitting={onSubmitting}
                />
              </AccentProvider>
            ) : showBackToMenu(state) ? (
              <BackChip label={t('bookingChat.back')} onPress={() => dispatch({ type: 'menu' })} />
            ) : null}
          </ChatPanel>
        </MinInputFontProvider>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Covers the page only to position its children; touches go through to the page.
  layer: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, pointerEvents: 'box-none' },
  launcher: {
    position: 'absolute',
    width: LAUNCHER_SIZE,
    height: LAUNCHER_SIZE,
    borderRadius: theme.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: theme.zIndex.overlay,
  },
});
