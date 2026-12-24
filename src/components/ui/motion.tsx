/**
 * The animated parts of the UI primitives (native, Reanimated). Web has its own file
 * (motion.web.tsx) so Reanimated stays out of the web bundle: keep both in step.
 */
import { useEffect } from 'react';
import { type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeOutUp,
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { theme } from '@/lib/theme';

/** Rotates once every `theme.duration.spinner`, forever. */
export function SpinView({ style }: { style: StyleProp<ViewStyle> }) {
  const rotation = useSharedValue(0);

  useEffect(() => {
    rotation.value = withRepeat(
      withTiming(360, { duration: theme.duration.spinner, easing: Easing.linear }),
      -1,
      false,
    );
    return () => cancelAnimation(rotation);
  }, [rotation]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  return <Animated.View style={[style, animatedStyle]} />;
}

/** Pulses its opacity (1 → skeletonLow → 1), forever. */
export function PulseView({ style, ...props }: ViewProps) {
  const opacity = useSharedValue(1);

  useEffect(() => {
    const half = theme.duration.skeletonPulse / 2;
    opacity.value = withRepeat(
      withSequence(
        withTiming(theme.opacity.skeletonLow, {
          duration: half,
          easing: Easing.inOut(Easing.ease),
        }),
        withTiming(1, { duration: half, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(opacity);
  }, [opacity]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return <Animated.View {...props} style={[style, animatedStyle]} />;
}

/** The track and thumb of a switch, animated between off and on. */
export function SwitchTrack({
  value,
  travel,
  trackStyle,
  thumbStyle,
}: {
  value: boolean;
  travel: number;
  trackStyle: StyleProp<ViewStyle>;
  thumbStyle: StyleProp<ViewStyle>;
}) {
  const progress = useDerivedValue(() =>
    withTiming(value ? 1 : 0, { duration: theme.duration.base }),
  );

  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [theme.colors.border, theme.colors.primary],
    ),
  }));

  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.value * travel }],
  }));

  return (
    <Animated.View style={[trackStyle, track]}>
      <Animated.View style={[thumbStyle, thumb]} />
    </Animated.View>
  );
}

/** A toast row: fades in from below, fades out upwards. */
export function ToastMotion(props: ViewProps) {
  return (
    <Animated.View
      {...props}
      entering={FadeInDown.duration(theme.duration.base)}
      exiting={FadeOutUp.duration(theme.duration.fast)}
    />
  );
}
