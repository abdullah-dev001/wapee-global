import type { LucideIcon } from 'lucide-react-native';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import { I18nManager, Pressable, StyleSheet, View } from 'react-native';

import { Text, useInteractionState } from '@/components/ui';
import { focusRing, theme } from '@/lib/theme';

export type ChatOptionProps = {
  label: string;
  accent: string;
  icon?: LucideIcon;
  onPress: () => void;
};

/** A tappable choice card in the conversation. */
export function ChatOption({ label, accent, icon: Icon, onPress }: ChatOptionProps) {
  const { handlers, showHover, showFocusRing, state } = useInteractionState();
  return (
    <Pressable
      {...handlers}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.card,
        showHover || state.pressed ? { borderColor: accent } : null,
        state.pressed ? styles.pressed : null,
        showFocusRing ? focusRing() : null,
      ]}
    >
      {Icon ? (
        <Icon size={theme.iconSize.md} strokeWidth={theme.iconStroke} color={accent} />
      ) : null}
      <Text variant="body" style={styles.label}>
        {label}
      </Text>
      <View style={I18nManager.isRTL ? styles.flip : null}>
        <ChevronRight
          size={theme.iconSize.sm}
          strokeWidth={theme.iconStroke}
          color={theme.colors.textMuted}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[10],
    minHeight: theme.layout.minTouchTarget,
    paddingHorizontal: theme.spacing[14],
    paddingVertical: theme.spacing[10],
    backgroundColor: theme.colors.surface,
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.lg,
  },
  pressed: { backgroundColor: theme.colors.surfaceHover },
  label: { flex: 1 },
  flip: { transform: [{ scaleX: -1 }] },
});
