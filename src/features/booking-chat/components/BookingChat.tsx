import { usePathname, useRouter } from 'expo-router';
import { MessageCircle } from 'lucide-react-native';
import { useCallback, useReducer, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useInteractionState, useOverlayDismiss } from '@/components/ui';
import { resolveWebsiteTheme } from '@/features/website/websiteTheme';
import { focusRing, shadow, theme } from '@/lib/theme';

import { useBookingChatConfig } from '../api/useBookingChat';
import { chatReducer, initialChatState, showBackToMenu } from '../chatState';
import { type EnabledChatConfig } from '../types';
import { ChatErrorBoundary } from './ChatErrorBoundary';
import { ChatItemView } from './ChatItemView';
import { ChatPanel } from './ChatPanel';
import { BackChip } from './BackChip';
import { FadeIn } from './FadeIn';

const LAUNCHER_SIZE = 56;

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

function Chat({ slug, config }: { slug: string; config: EnabledChatConfig }) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  const { handlers, showHover, showFocusRing } = useInteractionState();
  const site = resolveWebsiteTheme({ brandColor: config.brandColor });

  const close = useCallback(() => setOpen(false), []);
  useOverlayDismiss(open, close);

  const onBook = () => {
    close();
    if (!pathname.endsWith('/book')) router.push(`/${slug}/book`);
  };

  return (
    <View style={styles.layer}>
      {open ? null : (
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
      {opened ? (
        <ChatPanel
          visible={open}
          title={config.businessName}
          site={site}
          itemCount={state.items.length}
          onClose={close}
        >
          {state.items.map((item) => (
            <FadeIn key={item.id}>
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
          {showBackToMenu(state) ? <BackChip onPress={() => dispatch({ type: 'menu' })} /> : null}
        </ChatPanel>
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
