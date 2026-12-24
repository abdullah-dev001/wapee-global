import { Pressable, StyleSheet } from 'react-native';

import { Text, useInteractionState } from '@/components/ui';
import { focusRing, theme } from '@/lib/theme';

export function BackChip({ label, onPress }: { label: string; onPress: () => void }) {
  const { handlers, showHover, showFocusRing } = useInteractionState();
  return (
    <Pressable
      {...handlers}
      onPress={onPress}
      accessibilityRole="button"
      hitSlop={(theme.layout.minTouchTarget - theme.controlHeight.sm) / 2}
      style={[styles.chip, showHover ? styles.hover : null, showFocusRing ? focusRing() : null]}
    >
      <Text variant="buttonSm" color="textSecondary">
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'center',
    justifyContent: 'center',
    minHeight: theme.controlHeight.sm,
    paddingHorizontal: theme.spacing[14],
    backgroundColor: theme.colors.surface,
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.full,
  },
  hover: { backgroundColor: theme.colors.surfaceHover },
});
