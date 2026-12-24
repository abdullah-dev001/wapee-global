/** Web version of motion.tsx: the Web Animations API and CSS transitions, no Reanimated. */
import { useLayoutEffect, useRef } from 'react';
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { theme } from '@/lib/theme';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Runs `frames` on the view's DOM node while it is mounted. */
function useLoop(frames: Keyframe[], duration: number) {
  const ref = useRef<View>(null);
  useLayoutEffect(() => {
    const node = ref.current as unknown as HTMLElement | null;
    if (!node || reducedMotion()) return;
    const animation = node.animate(frames, { duration, iterations: Infinity });
    return () => animation.cancel();
  }, [frames, duration]);
  return ref;
}

const spin: Keyframe[] = [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }];
const pulse: Keyframe[] = [
  { opacity: 1, easing: 'ease-in-out' },
  { opacity: theme.opacity.skeletonLow, easing: 'ease-in-out' },
  { opacity: 1 },
];

export function SpinView({ style }: { style: StyleProp<ViewStyle> }) {
  return <View ref={useLoop(spin, theme.duration.spinner)} style={style} />;
}

export function PulseView(props: ViewProps) {
  return <View {...props} ref={useLoop(pulse, theme.duration.skeletonPulse)} />;
}

/** CSS transition props: react-native-web passes them through, React Native's types lack them. */
const transition = (property: string) =>
  ({
    transitionProperty: property,
    transitionDuration: `${theme.duration.base}ms`,
  }) as unknown as ViewStyle;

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
  return (
    <View
      style={[
        trackStyle,
        transition('background-color'),
        { backgroundColor: value ? theme.colors.primary : theme.colors.border },
      ]}
    >
      <View
        style={[
          thumbStyle,
          transition('transform'),
          { transform: [{ translateX: value ? travel : 0 }] },
        ]}
      />
    </View>
  );
}

const SHIFT = 'translateY(25px)';

export function ToastMotion(props: ViewProps) {
  const ref = useRef<View>(null);
  useLayoutEffect(() => {
    const node = ref.current as unknown as HTMLElement | null;
    if (!node || reducedMotion()) return;
    node.animate([{ opacity: 0, transform: SHIFT }, {}], theme.duration.base);
    return () => {
      // React removes the node right after this: fade out a copy left in its place.
      const parent = node.parentElement;
      if (!parent) return;
      const ghost = node.cloneNode(true) as HTMLElement;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.pointerEvents = 'none';
      parent.insertBefore(ghost, node);
      ghost.animate([{}, { opacity: 0, transform: 'translateY(-25px)' }], {
        duration: theme.duration.fast,
        fill: 'forwards',
      }).onfinish = () => ghost.remove();
    };
  }, []);
  return <View {...props} ref={ref} />;
}
