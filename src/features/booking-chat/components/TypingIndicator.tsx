import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { theme } from '@/lib/theme';

/** Three dots while an answer is on its way; still when reduced motion is on. */
export function TypingIndicator() {
  const { t } = useTranslation();
  const [opacity] = useState(() => new Animated.Value(1));

  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    const useNativeDriver = Platform.OS !== 'web';
    AccessibilityInfo.isReduceMotionEnabled().then(
      (reduced) => {
        if (cancelled || reduced) return;
        const to = (toValue: number) =>
          Animated.timing(opacity, {
            toValue,
            duration: theme.duration.spinner,
            useNativeDriver,
          });
        loop = Animated.loop(Animated.sequence([to(0.3), to(1)]));
        loop.start();
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [opacity]);

  return (
    <View
      style={styles.bubble}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('bookingChat.ai.typing')}
    >
      {[0, 1, 2].map((dot) => (
        <Animated.View key={dot} style={[styles.dot, { opacity }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    gap: theme.spacing[6],
    paddingHorizontal: theme.spacing[14],
    paddingVertical: theme.spacing[14],
    backgroundColor: theme.colors.surface,
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.lg,
  },
  dot: {
    width: theme.spacing[8],
    height: theme.spacing[8],
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.textMuted,
  },
});
