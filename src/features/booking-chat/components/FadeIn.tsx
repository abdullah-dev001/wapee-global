import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Platform, type ViewStyle } from 'react-native';

import { theme } from '@/lib/theme';

/** A short fade for new conversation items; instant when reduced motion is on. */
export function FadeIn({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let cancelled = false;
    const show = (reduced: boolean) => {
      if (cancelled) return;
      if (reduced) opacity.setValue(1);
      else
        Animated.timing(opacity, {
          toValue: 1,
          duration: theme.duration.base,
          useNativeDriver: Platform.OS !== 'web',
        }).start();
    };
    AccessibilityInfo.isReduceMotionEnabled().then(show, () => show(true));
    return () => {
      cancelled = true;
    };
  }, [opacity]);

  return <Animated.View style={[style, { opacity }]}>{children}</Animated.View>;
}
