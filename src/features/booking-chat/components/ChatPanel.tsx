import X from 'lucide-react-native/icons/x';
import { useEffect, useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { KeyboardAvoidingView, KeyboardAwareScrollView } from '@/lib/keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Text, useInteractionState } from '@/components/ui';
import { type ResolvedWebsiteTheme } from '@/features/website/websiteTheme';
import { focusRing, shadow, theme, useBreakpoint } from '@/lib/theme';

const PANEL_WIDTH = 380;
const PANEL_HEIGHT = 600;
/** Room left above an anchored step, so the last answer stays in sight. */
const ANCHOR_PEEK = 56;

export type ChatPanelProps = {
  /** Hidden, not unmounted, when closed: the conversation and a half-typed form stay. */
  visible: boolean;
  title: string;
  site: ResolvedWebsiteTheme;
  /** Changes when something new is added; the list then scrolls to the end. */
  itemCount: number;
  /**
   * Set instead of following the end: scrolls so this point is near the top (a tall booking
   * step must show its question first, not its last button).
   */
  anchor: { y: number } | null;
  followEnd: boolean;
  /** Null = no close button. */
  onClose: (() => void) | null;
  /** Fills the page instead of floating (the embed page). */
  fill?: boolean;
  /** Each increase moves focus into the panel. */
  focusSignal?: number;
  /** The text box, under the list and above the keyboard. Null = none. */
  footer: ReactNode;
  children: ReactNode;
};

export function ChatPanel({
  visible,
  title,
  site,
  itemCount,
  anchor,
  followEnd,
  onClose,
  fill = false,
  focusSignal = 0,
  footer,
  children,
}: ChatPanelProps) {
  const { t } = useTranslation();
  const { isMobile } = useBreakpoint();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const scrollRef = useRef<React.ComponentRef<typeof KeyboardAwareScrollView>>(null);
  const scrolledFor = useRef(0);
  const { handlers, showHover, showFocusRing } = useInteractionState();

  // The panel, not a control in it: after a click or a tap no ring shows and no phone keyboard
  // opens. A keyboard user's first Tab then reaches the close button, with its ring.
  const panelRef = useRef<View>(null);
  useEffect(() => {
    if (focusSignal > 0) panelRef.current?.focus();
  }, [focusSignal]);

  useEffect(() => {
    if (!anchor || followEnd) return;
    // Next frame: the content has its new height by then.
    const frameId = requestAnimationFrame(() =>
      scrollRef.current?.scrollTo({ y: Math.max(0, anchor.y - ANCHOR_PEEK), animated: true }),
    );
    return () => cancelAnimationFrame(frameId);
  }, [anchor, followEnd]);

  const margin = theme.spacing[16];
  const frame =
    isMobile || fill
      ? styles.full
      : [
          styles.floating,
          shadow('lg'),
          {
            bottom: insets.bottom + margin,
            end: insets.right + margin,
            height: Math.min(PANEL_HEIGHT, height - insets.top - insets.bottom - margin * 2),
          },
        ];

  return (
    <View
      ref={panelRef}
      tabIndex={fill ? -1 : undefined}
      style={[styles.panel, frame, visible ? null : styles.hidden]}
      accessibilityViewIsModal={isMobile && visible}
      accessibilityLabel={title}
    >
      <View
        style={[
          styles.header,
          {
            backgroundColor: site.accent,
            paddingTop: theme.spacing[12] + (isMobile ? insets.top : 0),
          },
        ]}
      >
        <View style={styles.titles}>
          <Text variant="cardTitle" numberOfLines={1} style={{ color: site.onAccent }}>
            {title}
          </Text>
          <Text variant="helper" style={{ color: site.onAccent }}>
            {t('bookingChat.subtitle')}
          </Text>
        </View>
        {onClose ? (
          <Pressable
            {...handlers}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('bookingChat.close')}
            style={[
              styles.close,
              showHover ? { backgroundColor: site.accentHover } : null,
              showFocusRing ? focusRing() : null,
            ]}
          >
            <X size={theme.iconSize.lg} strokeWidth={theme.iconStroke} color={site.onAccent} />
          </Pressable>
        ) : null}
      </View>

      <KeyboardAvoidingView
        style={styles.list}
        behavior="padding"
        enabled={Boolean(footer)}
        // The text box already pads the bottom inset.
        keyboardVerticalOffset={isMobile ? -insets.bottom : 0}
      >
        <KeyboardAwareScrollView
          ref={scrollRef}
          style={styles.list}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: theme.spacing[16] + (isMobile && !footer ? insets.bottom : 0) },
          ]}
          keyboardShouldPersistTaps="handled"
          bottomOffset={theme.spacing[16]}
          onContentSizeChange={() => {
            // Only for new items: a validation message must not move the form.
            if (!followEnd || scrolledFor.current === itemCount) return;
            scrolledFor.current = itemCount;
            scrollRef.current?.scrollToEnd({ animated: true });
          }}
        >
          {children}
        </KeyboardAwareScrollView>
        {footer}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    // Focused only by script (above), never by Tab: no outline around the whole chat.
    outlineWidth: 0,
    position: 'absolute',
    backgroundColor: theme.colors.background,
    overflow: 'hidden',
    zIndex: theme.zIndex.overlay,
  },
  full: { top: 0, bottom: 0, start: 0, end: 0 },
  floating: {
    width: PANEL_WIDTH,
    borderRadius: theme.radius.xl,
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.colors.border,
  },
  hidden: { display: 'none' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[12],
    paddingHorizontal: theme.spacing[16],
    paddingBottom: theme.spacing[12],
  },
  titles: { flex: 1 },
  close: {
    width: theme.layout.minTouchTarget,
    height: theme.layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.full,
  },
  list: { flex: 1 },
  content: { padding: theme.spacing[16], gap: theme.spacing[10] },
});
